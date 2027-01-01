#!/usr/bin/env python3
"""Validate a city-pack manifest.yaml (schema v0, format layer).

Usage: python3 tools/validate_pack.py <manifest.yaml> [quest.yaml]
Pass manifest + quest together for targetPoi cross-checks.
Exit 0 = valid (warnings allowed), 1 = errors.
Errors print as: <file>: <field.path>: <problem> — <how to fix>

Zero-dependency by design: the same strict YAML-subset parser runs
locally and in CI, so a manifest cannot pass on one machine and fail
(or silently parse differently) on another. Supported subset: block
maps/lists, flow lists/maps, plain/single-/double-quoted scalars,
inline comments, true/false/null, decimal ints/floats. Anything else
(block scalars, anchors/aliases, tags, tabs, document markers,
multi-line plain scalars, duplicate keys, yes/no/on/off booleans)
is rejected loudly with a line number instead of being guessed at;
quote the value or rewrite it in the subset.
"""
import json
import math
import re
import sys

POI_KINDS = {"checkin", "quest-target", "landmark", "station", "food"}
SOURCE_TYPES = {"official-3d", "osm-extrude", "procedural"}
REDISTRIBUTION = {"allowed", "attribution-only", "not-verified"}
COMPLETIONS = {"arrive", "event-card", "proximity"}
TOP_FIELDS = {
    "schemaVersion", "id", "name", "version", "description", "source",
    "assetsLicence", "origin", "bounds", "spawn", "assets", "pois",
    "questSchemaVersion", "quests", "quest", "signs", "environment", "liveData",
    "provenance", "materialCodes",
}
# Provenance answers "where did this data come from", strongest first.
# It is orthogonal to any source-grading ("how thoroughly was it checked").
PROVENANCE_LEVELS = ["measured", "mapped", "estimated", "generated"]
PROVENANCE_RANK = {level: i for i, level in enumerate(PROVENANCE_LEVELS)}
SEMVER = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+$")
COMMIT = re.compile(r"^[0-9a-f]{40}$")
KEBAB = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
INT_RE = re.compile(r"^[-+]?[0-9]+$")
FLOAT_RE = re.compile(
    r"^[-+]?([0-9]+\.[0-9]*|\.[0-9]+)([eE][-+]?[0-9]+)?$"
    r"|^[-+]?[0-9]+[eE][-+]?[0-9]+$")
BLOCK_SCALAR_RE = re.compile(r"^[|>][+-]?[0-9]*$")


class ManifestParseError(ValueError):
    """YAML outside the supported subset; message carries the line."""


def _err(lineno, problem):
    return ManifestParseError(f"line {lineno}: {problem}")


def load_yaml(path):
    text = open(path, encoding="utf-8").read()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    return _mini_yaml(text)


def _scan(s):
    """Yield (index, char, in_quote) tracking quote context.

    A quote only opens quoting at a scalar boundary (start, or after
    whitespace / [ { , :), so an apostrophe inside a plain word such
    as O'Brien does not toggle quote state.
    """
    quote = None
    i = 0
    while i < len(s):
        ch = s[i]
        if quote == '"':
            yield i, ch, True
            if ch == "\\":
                if i + 1 < len(s):
                    yield i + 1, s[i + 1], True
                    i += 1
            elif ch == '"':
                quote = None
        elif quote == "'":
            yield i, ch, True
            if ch == "'":
                if i + 1 < len(s) and s[i + 1] == "'":
                    yield i + 1, s[i + 1], True
                    i += 1
                else:
                    quote = None
        elif ch in "\"'" and (i == 0 or s[i - 1] in " \t[{,:"):
            quote = ch
            yield i, ch, True
        else:
            yield i, ch, False
        i += 1


def _strip_comment(s, lineno):
    for i, ch, in_quote in _scan(s):
        if ch == "#" and not in_quote and (i == 0 or s[i - 1] in " \t"):
            return s[:i].rstrip()
    return s.rstrip()


def _split_flow(inner, lineno):
    """Split flow-collection body on top-level commas, quote-aware."""
    parts, depth, start = [], 0, 0
    for i, ch, in_quote in _scan(inner):
        if in_quote:
            continue
        if ch in "[{":
            depth += 1
        elif ch in "]}":
            depth -= 1
            if depth < 0:
                raise _err(lineno, f"unbalanced flow collection: {inner!r}")
        elif ch == "," and depth == 0:
            parts.append(inner[start:i])
            start = i + 1
    if depth != 0:
        raise _err(lineno, f"unbalanced flow collection: {inner!r}")
    parts.append(inner[start:])
    parts = [p.strip() for p in parts]
    if parts and parts[-1] == "":
        parts.pop()  # one trailing comma is fine
    if any(p == "" for p in parts):
        raise _err(lineno, f"empty item in flow collection: {inner!r}")
    return parts


def _split_key(s):
    """Split 'key: rest' at the first top-level ': ' (or trailing ':').

    Returns (key, rest) or None when the line is not a mapping entry.
    Colons inside quotes/flow collections or not followed by a space
    (URLs, zh-Hant, a:b) do not split.
    """
    depth = 0
    for i, ch, in_quote in _scan(s):
        if in_quote:
            continue
        if ch in "[{":
            depth += 1
        elif ch in "]}":
            depth -= 1
        elif ch == ":" and depth == 0 and (i + 1 == len(s) or s[i + 1] == " "):
            return s[:i].strip(), s[i + 1:].strip()
    return None


def _scalar(s, lineno=0):
    s = s.strip()
    if s in ("null", "Null", "NULL", "~", ""):
        return None
    if s in ("true", "True", "TRUE"):
        return True
    if s in ("false", "False", "FALSE"):
        return False
    if BLOCK_SCALAR_RE.match(s):
        raise _err(lineno, "block scalars (| and >) are not in the "
                           "manifest subset; use a quoted one-line string")
    if s[0] in "&*!":
        raise _err(lineno, f"anchors, aliases and tags are not in the "
                           f"manifest subset: {s!r}; write the value out")
    if s[0] in "?@`" or s in ("-",) or s.startswith("- "):
        raise _err(lineno, f"unsupported plain scalar {s!r}; quote it")
    if s.startswith("[") or s.startswith("{"):
        closer = "]" if s.startswith("[") else "}"
        if not s.endswith(closer):
            raise _err(lineno, f"unbalanced flow collection: {s!r}")
        inner = s[1:-1].strip()
        if not inner:
            return [] if closer == "]" else {}
        parts = _split_flow(inner, lineno)
        if closer == "]":
            return [_scalar(p, lineno) for p in parts]
        out = {}
        for part in parts:
            kv = _split_key(part)
            if kv is None:
                raise _err(lineno, f"flow mapping entry needs 'key: value': {part!r}")
            key = _key(kv[0], lineno)
            if key in out:
                raise _err(lineno, f"duplicate key {key!r}")
            out[key] = _scalar(kv[1], lineno)
        return out
    if s.startswith('"'):
        try:
            value = json.loads(s)
        except json.JSONDecodeError:
            raise _err(lineno, f"invalid or unterminated double-quoted "
                               f"string: {s!r}")
        if not isinstance(value, str):
            raise _err(lineno, f"invalid double-quoted string: {s!r}")
        return value
    if s.startswith("'"):
        if len(s) < 2 or not s.endswith("'"):
            raise _err(lineno, f"unterminated single-quoted string: {s!r}")
        inner = s[1:-1]
        if "'" in inner.replace("''", ""):
            raise _err(lineno, f"single quote inside single-quoted "
                               f"string must be doubled: {s!r}")
        return inner.replace("''", "'")
    if ": " in s or s.endswith(":"):
        raise _err(lineno, f"plain scalar contains ': ': {s!r}; quote it")
    if INT_RE.match(s):
        return int(s)
    if FLOAT_RE.match(s):
        return float(s)
    # Everything else is a plain string, including yes/no/on/off and
    # nan/inf spellings; numeric fields reject non-numbers downstream.
    return s


def _key(raw, lineno):
    if not raw:
        raise _err(lineno, "empty mapping key")
    if raw.startswith(("[", "{")):
        raise _err(lineno, f"flow collections cannot be mapping keys: {raw!r}")
    key = _scalar(raw, lineno)
    if not isinstance(key, str) or not key:
        raise _err(lineno, f"mapping key must be a non-empty string: {raw!r}")
    return key


def _mini_yaml(text):
    """Strict parser for the manifest subset (see module docstring).

    This is the only YAML parser, locally and in CI alike.
    """
    lines = []
    for lineno, raw in enumerate(text.splitlines(), 1):
        stripped = raw.lstrip(" ")
        indent = len(raw) - len(stripped)
        if stripped.startswith("\t"):
            raise _err(lineno, "tab indentation is not supported; use spaces")
        content = _strip_comment(stripped, lineno).strip()
        if not content:
            continue
        if any(ch == "\t" and not q for _, ch, q in _scan(content)):
            raise _err(lineno, "tabs are not supported outside quoted strings")
        if content in ("---", "...") or content.startswith("--- "):
            raise _err(lineno, "document markers (--- / ...) are not "
                               "in the manifest subset")
        lines.append((indent, content, lineno))

    def parse(i, indent):
        if i >= len(lines):
            return None, i
        if lines[i][1] == "-" or lines[i][1].startswith("- "):
            out = []
            while (i < len(lines) and lines[i][0] == indent
                   and (lines[i][1] == "-" or lines[i][1].startswith("- "))):
                _, content, lineno = lines[i]
                first = content[1:].strip()
                if not first:
                    i += 1
                    if i < len(lines) and lines[i][0] > indent:
                        item, i = parse(i, lines[i][0])
                    else:
                        item = None
                    out.append(item)
                elif first == "-" or first.startswith("- "):
                    lines[i] = (indent + 2, first, lineno)
                    item, i = parse(i, indent + 2)
                    out.append(item)
                elif (not first.startswith(("[", "{", '"', "'"))
                      and _split_key(first) is not None):
                    # inline first key of a mapping item
                    lines[i] = (indent + 2, first, lineno)
                    item, i = parse(i, indent + 2)
                    out.append(item)
                else:
                    out.append(_scalar(first, lineno))
                    i += 1
                    if i < len(lines) and lines[i][0] > indent:
                        raise _err(lines[i][2], "unexpected indentation; "
                                                "multi-line plain scalars "
                                                "are not supported")
            return out, i
        out = {}
        while (i < len(lines) and lines[i][0] == indent
               and lines[i][1] != "-" and not lines[i][1].startswith("- ")):
            _, content, lineno = lines[i]
            kv = _split_key(content)
            if kv is None:
                raise _err(lineno, f"expected 'key: value', got: {content!r}")
            key = _key(kv[0], lineno)
            if key in out:
                raise _err(lineno, f"duplicate key {key!r}")
            rest = kv[1]
            i += 1
            if rest:
                out[key] = _scalar(rest, lineno)
                if i < len(lines) and lines[i][0] > indent:
                    raise _err(lines[i][2], "unexpected indentation; "
                                            "multi-line plain scalars "
                                            "are not supported")
            elif i < len(lines) and lines[i][0] > indent:
                out[key], i = parse(i, lines[i][0])
            else:
                out[key] = None
        return out, i

    if not lines:
        return None
    data, i = parse(0, lines[0][0])
    if i != len(lines):
        raise _err(lines[i][2], f"unexpected indentation or content: "
                                f"{lines[i][1]!r}")
    return data


def _is_number(v):
    """Finite int/float; bool is not a number here, nan/inf neither."""
    return (isinstance(v, (int, float)) and not isinstance(v, bool)
            and math.isfinite(v))


class Checker:
    def __init__(self, path):
        self.path = path
        self.errors = []
        self.warnings = []

    def err(self, field, problem, fix):
        self.errors.append(f"{self.path}: {field}: {problem} — {fix}")

    def warn(self, field, problem, fix):
        self.warnings.append(f"{self.path}: {field}: {problem} — {fix}")

    def req(self, obj, key, field):
        if not isinstance(obj, dict) or obj.get(key) is None:
            self.err(field, "missing required field", f"add {field}")
            return None
        return obj[key]

    def pair(self, v, field, n=2):
        if v is None:
            return None
        if not (isinstance(v, list) and len(v) == n
                and all(_is_number(x) for x in v)):
            self.err(field, f"must be a list of {n} finite numbers",
                     f"write {field}: [x, z]" if n == 2 else f"write {field} as {n} numbers")
            return None
        return v

    def in_bounds(self, raw, field, bounds):
        if raw is None or bounds is None:
            return
        (minx, minz), (maxx, maxz) = bounds
        if not (minx <= raw[0] <= maxx and minz <= raw[1] <= maxz):
            self.err(field, f"coordinate {raw} outside bounds",
                     "move it inside bounds.minRaw/maxRaw or fix bounds")

    def heading(self, v, field):
        if v is None:
            return  # uncalibrated: null is the honest value
        if not _is_number(v) or not (0 <= v < 360):
            self.err(field, "heading must be null or 0<=deg<360",
                     "calibrate it or set null (provisional), never guess")

    def radius(self, v, field):
        if not _is_number(v) or not (0 <= v <= 100):
            self.err(field, "must be 0-100 metres",
                     "set a sane proximity radius")


def _check_quests(c, quests, poi_ids):
    """Quest steps (inline legacy or quest.yaml). poi_ids None =
    standalone quest file: targetPoi existence deferred to
    cross-file validation with the manifest."""
    quest_ids = set()
    for i, q in enumerate(quests or []):
        f = f"quests[{i}]"
        if not isinstance(q, dict):
            c.err(f, "must be a mapping", "write id/targetPoi/radiusM/prompt/completion")
            continue
        qid = c.req(q, "id", f"{f}.id")
        if qid is not None:
            if qid in quest_ids:
                c.err(f"{f}.id", f"duplicate quest id {qid!r}",
                      "quest ids are unique per pack")
            quest_ids.add(qid)
        target = q.get("targetPoi")
        if target is None:
            if not q.get("targetNote"):
                c.err(f"{f}.targetPoi", "null target needs targetNote",
                      "reference a POI id, or explain the engine-resolved target")
        elif poi_ids is not None and target not in poi_ids:
            c.err(f"{f}.targetPoi", f"references unknown POI {target!r}",
                  "add the POI or fix the id")
        r = c.req(q, "radiusM", f"{f}.radiusM")
        if r is not None:
            c.radius(r, f"{f}.radiusM")
        c.req(q, "prompt", f"{f}.prompt")
        comp = q.get("completion", "arrive")
        if comp not in COMPLETIONS:
            c.err(f"{f}.completion", f"must be one of {sorted(COMPLETIONS)}",
                  "pick how the step completes")
        # Guidance is optional by default (uyu 2026-12-22): omitted
        # skippable means true. Only a real boolean may override it;
        # "yes"/1/null are authoring mistakes, not spellings.
        if "skippable" in q and not isinstance(q["skippable"], bool):
            c.err(f"{f}.skippable", "must be a boolean (true/false)",
                  "omit it for the default (skippable); set false only "
                  "for a step that must not be skipped")
    return quest_ids


def _resolve_ref(data, ref):
    """True when a dotted ref (assets.collision.aabb) exists in data."""
    cur = data
    for part in ref.split("."):
        if not isinstance(cur, dict) or part not in cur:
            return False
        cur = cur[part]
    return True


def _weakest(levels):
    return max(levels, key=lambda level: PROVENANCE_RANK[level])


def _validate_provenance(c, data):
    """Optional provenance block; absent means unknown, never a default.

    Rules (schema-v1 prototype, local only):
    - level is required and never inferred by the validator;
    - evidence is required for every declared layer;
    - ref must point at a path that exists in this manifest;
    - when aspects are given, level must not be stronger than
      their weakest entry (downgrading is always allowed);
    - share is disclosure only (share-b) and does not constrain level;
    - a derived layer (derivedFrom) cannot be stronger than its
      weakest declared input layer, and derivation must be acyclic;
    - generated content must carry a disclosure string.
    """
    prov = data.get("provenance")
    if prov is None:
        return
    if not isinstance(prov, dict):
        c.err("provenance", "must be a mapping",
              "write provenance: { layers: [...] }")
        return
    for key in prov:
        if key not in ("levels", "layers", "disclosure"):
            c.err(f"provenance.{key}", "unknown provenance field",
                  "use levels, layers or disclosure")
    levels = prov.get("levels")
    if levels is not None and levels != PROVENANCE_LEVELS:
        c.err("provenance.levels",
              f"must be exactly {PROVENANCE_LEVELS} when declared",
              "the four levels are a closed enumeration; do not redefine")
    disclosure = prov.get("disclosure")
    if disclosure is not None and not (
            isinstance(disclosure, str) and disclosure.strip()):
        c.err("provenance.disclosure", "must be a non-empty string",
              "say plainly which content is generated")

    layers = prov.get("layers")
    if not (isinstance(layers, list) and layers):
        c.err("provenance.layers", "must be a non-empty list",
              "declare at least one layer, or drop provenance entirely")
        return

    declared = {}  # ref -> level, for derivedFrom checks
    pending_derived = []
    for i, layer in enumerate(layers):
        f = f"provenance.layers[{i}]"
        if not isinstance(layer, dict):
            c.err(f, "must be a mapping", "write ref, level and evidence")
            continue
        for key in layer:
            if key not in ("ref", "level", "aspects", "evidence",
                           "share", "derivedFrom", "disclosure"):
                c.err(f"{f}.{key}", "unknown layer field",
                      "use ref, level, aspects, evidence, share, "
                      "derivedFrom or disclosure")

        ref = c.req(layer, "ref", f"{f}.ref")
        if ref is not None:
            if not (isinstance(ref, str) and ref.strip()):
                c.err(f"{f}.ref", "must be a non-empty dotted path",
                      "point at a manifest path, e.g. assets.buildings")
                ref = None
            elif not _resolve_ref(data, ref):
                c.err(f"{f}.ref", f"references unknown path {ref!r}",
                      "add that path to the manifest or fix the ref")
            elif ref in declared:
                c.err(f"{f}.ref", f"duplicate provenance ref {ref!r}",
                      "declare each layer once")

        level = c.req(layer, "level", f"{f}.level")
        if level is not None and level not in PROVENANCE_RANK:
            c.err(f"{f}.level", f"must be one of {PROVENANCE_LEVELS}",
                  "pick how the data actually came to be")
            level = None

        evidence = c.req(layer, "evidence", f"{f}.evidence")
        if evidence is not None and not (
                isinstance(evidence, str) and evidence.strip()):
            c.err(f"{f}.evidence", "must be a non-empty string",
                  "name the source and how far it was checked")

        weakest_parts = []
        aspects = layer.get("aspects")
        if aspects is not None:
            if not (isinstance(aspects, dict) and aspects):
                c.err(f"{f}.aspects", "must be a non-empty mapping",
                      "write aspects: { geometry: mapped, ... }")
            else:
                for aspect, aspect_level in aspects.items():
                    if aspect_level not in PROVENANCE_RANK:
                        c.err(f"{f}.aspects.{aspect}",
                              f"must be one of {PROVENANCE_LEVELS}",
                              "pick how that aspect came to be")
                    else:
                        weakest_parts.append(aspect_level)

        share_levels = []
        share = layer.get("share")
        if share is not None:
            if not (isinstance(share, dict) and share):
                c.err(f"{f}.share", "must be a non-empty mapping",
                      "write share: { mapped: 0.7, estimated: 0.3 }")
            else:
                total = 0.0
                share_ok = True
                for share_level, fraction in share.items():
                    if share_level not in PROVENANCE_RANK:
                        c.err(f"{f}.share.{share_level}",
                              f"unknown level {share_level!r}",
                              f"use one of {PROVENANCE_LEVELS}")
                        share_ok = False
                    elif not _is_number(fraction) or not (0 < fraction <= 1):
                        c.err(f"{f}.share.{share_level}",
                              "must be a finite number in (0, 1]",
                              "give the fraction of the layer at this level")
                        share_ok = False
                    else:
                        total += fraction
                        # share-b (uyu 2026-12-22): share is disclosure
                        # only and does not constrain level; keep it out
                        # of weakest_parts. Generated share still needs
                        # disclosure via share_levels below.
                        share_levels.append(share_level)
                if share_ok and abs(total - 1.0) > 1e-6:
                    c.err(f"{f}.share", f"fractions sum to {total:g}, not 1",
                          "make the shares add up to 1")

        if level is not None and weakest_parts:
            weakest = _weakest(weakest_parts)
            if PROVENANCE_RANK[level] < PROVENANCE_RANK[weakest]:
                c.err(f"{f}.level",
                      f"level {level!r} is stronger than weakest part "
                      f"{weakest!r}",
                      "overall level cannot beat the weakest "
                      "aspect; upgrade only with new evidence")

        layer_disclosure = layer.get("disclosure")
        if layer_disclosure is not None and not (
                isinstance(layer_disclosure, str)
                and layer_disclosure.strip()):
            c.err(f"{f}.disclosure", "must be a non-empty string",
                  "say plainly what is generated")
        generated = (
            level == "generated"
            or "generated" in weakest_parts
            or "generated" in share_levels)
        if generated and not (disclosure or layer_disclosure):
            c.err(f"{f}.disclosure",
                  "generated content needs a disclosure",
                  "add provenance.disclosure or this layer's disclosure; "
                  "generated must never pass as surveyed")

        derived = layer.get("derivedFrom")
        if derived is not None:
            if not (isinstance(derived, list) and derived
                    and all(isinstance(x, str) and x.strip()
                            for x in derived)):
                c.err(f"{f}.derivedFrom",
                      "must be a non-empty list of layer refs",
                      "list the declared layers this one derives from")
            else:
                pending_derived.append((f, ref, level, derived))

        if ref is not None and level is not None and ref not in declared:
            declared[ref] = level

    for f, ref, level, derived in pending_derived:
        input_levels = []
        for source_ref in derived:
            if source_ref == ref:
                c.err(f"{f}.derivedFrom", "a layer cannot derive from itself",
                      "point at the input layer instead")
            elif source_ref not in declared:
                c.err(f"{f}.derivedFrom",
                      f"references undeclared layer {source_ref!r}",
                      "declare the input layer in provenance.layers first")
            else:
                input_levels.append(declared[source_ref])
        if level is not None and input_levels:
            weakest_input = _weakest(input_levels)
            if PROVENANCE_RANK[level] < PROVENANCE_RANK[weakest_input]:
                c.err(f"{f}.level",
                      f"derived level {level!r} is stronger than weakest "
                      f"input {weakest_input!r}",
                      "derivation cannot upgrade provenance; "
                      "re-measure or downgrade")

    # Derivation must be acyclic: A from B from A is a false declaration
    # even at equal levels, where the strength check above cannot see it.
    graph = {}
    field_of = {}
    for f, ref, _level, derived in pending_derived:
        if ref is not None and ref in declared:
            graph[ref] = [s for s in derived if s in declared and s != ref]
            field_of[ref] = f
    WHITE, GREY, BLACK = 0, 1, 2
    colour = {ref: WHITE for ref in graph}
    reported = set()

    def visit(node, stack):
        colour[node] = GREY
        stack.append(node)
        for nxt in graph.get(node, []):
            if nxt not in colour:
                continue
            if colour[nxt] == GREY:
                cycle = stack[stack.index(nxt):] + [nxt]
                key = frozenset(cycle)
                if key not in reported:
                    reported.add(key)
                    c.err(f"{field_of[node]}.derivedFrom",
                          "circular derivation: " + " -> ".join(cycle),
                          "break the cycle; a layer cannot derive, "
                          "directly or indirectly, from itself")
            elif colour[nxt] == WHITE:
                visit(nxt, stack)
        stack.pop()
        colour[node] = BLACK

    for node in graph:
        if colour[node] == WHITE:
            visit(node, [])


def _validate_material_codes(c, data):
    """Optional materialCodes block: which code list, at which version."""
    codes = data.get("materialCodes")
    if codes is None:
        return
    if not isinstance(codes, dict):
        c.err("materialCodes", "must be a mapping {table, version, commit}",
              "name the code list and pin its version")
        return
    for key in codes:
        if key not in ("table", "version", "commit"):
            c.err(f"materialCodes.{key}", "unknown materialCodes field",
                  "use table, version and commit; the codes themselves "
                  "stay in the table")
    for key, pattern, problem, fix in (
            ("table", KEBAB, "must be kebab-case", "name the code list, e.g. mapmoor"),
            ("version", SEMVER, "must be a quoted x.y.z version",
             'write version: "0.8.0"'),
            ("commit", COMMIT, "must be a full 40-digit commit hash",
             "copy it from git rev-parse HEAD in the table's repo")):
        value = c.req(codes, key, f"materialCodes.{key}")
        if value is not None and not (
                isinstance(value, str) and pattern.match(value)):
            c.err(f"materialCodes.{key}", problem, fix)


def validate(path, poi_ids=None):
    c = Checker(path)
    try:
        data = load_yaml(path)
    except Exception as e:  # parse failure is a validation error
        c.err("$", f"YAML does not parse ({e})", "fix the YAML syntax")
        return c
    if not isinstance(data, dict):
        c.err("$", "top level must be a mapping", "start with schemaVersion: 0")
        return c

    if "quests" in data and "source" not in data and "pois" not in data:
        # Standalone quest.yaml (ticket C): own schemaVersion.
        for key in data:
            if key not in ("schemaVersion", "quests"):
                c.warn(key, "unknown quest-file field",
                       "quest.yaml holds schemaVersion + quests only")
        sv = data.get("schemaVersion")
        if not (isinstance(sv, int) and not isinstance(sv, bool) and sv == 1):
            c.err("schemaVersion", "must be 1 for quest schema v1",
                  "set schemaVersion: 1 in quest.yaml")
        if not data.get("quests"):
            c.err("quests", "must be a non-empty list",
                  "declare at least one quest step")
        _check_quests(c, data.get("quests"), poi_ids)
        return c

    for key in data:
        if key not in TOP_FIELDS:
            c.warn(key, "unknown top-level field",
                   "remove it or extend the schema (warning only in v0)")

    sv = data.get("schemaVersion")
    if not (isinstance(sv, int) and not isinstance(sv, bool) and sv == 0):
        c.err("schemaVersion", "must be 0 for schema v0",
              "set schemaVersion: 0")
    pid = c.req(data, "id", "id")
    if pid is not None and not (isinstance(pid, str) and KEBAB.match(pid)):
        c.err("id", "must be kebab-case", "use lowercase letters, digits, hyphens")
    name = c.req(data, "name", "name")
    if name is not None and not (isinstance(name, dict) and name):
        c.err("name", "must be a non-empty language map",
              'write name: { zh-Hant: ..., en: ... }')
    c.req(data, "version", "version")

    src = c.req(data, "source", "source") or {}
    if src.get("type") not in SOURCE_TYPES:
        c.err("source.type", f"must be one of {sorted(SOURCE_TYPES)}",
              "pick the data tier that matches the source")
    c.req(src, "provider", "source.provider")
    # Data-layer licence is always explicit; assetsLicence default
    # (CC BY-SA 4.0) never covers it.
    c.req(src, "licence", "source.licence")
    c.req(src, "attribution", "source.attribution")
    if src.get("redistribution") not in REDISTRIBUTION:
        c.err("source.redistribution",
              f"must be one of {sorted(REDISTRIBUTION)}",
              "unverified redistribution must say not-verified")
    elif src["redistribution"] == "not-verified":
        c.warn("source.redistribution", "redistribution not verified",
               "resolve before any public claim opens")

    origin = c.req(data, "origin", "origin") or {}
    c.pair(c.req(origin, "raw", "origin.raw"), "origin.raw")
    c.pair(c.req(origin, "recenterPin", "origin.recenterPin"),
           "origin.recenterPin", n=3)
    geo = origin.get("geo") or {}
    if geo:
        c.heading(geo.get("rotationDeg"), "origin.geo.rotationDeg")
        for field, limit in (("lat", 90), ("lon", 180)):
            v = geo.get(field)
            if v is not None and (not _is_number(v) or not (-limit <= v <= limit)):
                c.err(f"origin.geo.{field}",
                      f"must be a finite number in [-{limit}, {limit}]",
                      "use decimal degrees")

    b = c.req(data, "bounds", "bounds") or {}
    min_raw = c.pair(c.req(b, "minRaw", "bounds.minRaw"), "bounds.minRaw")
    max_raw = c.pair(c.req(b, "maxRaw", "bounds.maxRaw"), "bounds.maxRaw")
    bounds = None
    if min_raw and max_raw:
        if min_raw[0] > max_raw[0] or min_raw[1] > max_raw[1]:
            c.err("bounds", "minRaw must be <= maxRaw on both axes",
                  "swap or correct the corner coordinates")
        else:
            bounds = (min_raw, max_raw)

    spawn = c.req(data, "spawn", "spawn") or {}
    c.in_bounds(c.pair(c.req(spawn, "raw", "spawn.raw"), "spawn.raw"),
                "spawn.raw", bounds)
    c.heading(spawn.get("headingDeg"), "spawn.headingDeg")

    assets = c.req(data, "assets", "assets") or {}
    c.req(assets, "baseUrl", "assets.baseUrl")
    for key in ("terrain", "buildings", "collision"):
        c.req(assets, key, f"assets.{key}")
    budget = assets.get("budget") or {}
    if isinstance(budget, dict) and budget.get("liteMB") is not None:
        if not _is_number(budget["liteMB"]) or budget["liteMB"] <= 0:
            c.err("assets.budget.liteMB", "must be a positive finite number",
                  "state the lite asset budget in MB")

    poi_ids = set()
    for i, poi in enumerate(data.get("pois") or []):
        f = f"pois[{i}]"
        pid2 = c.req(poi, "id", f"{f}.id")
        if pid2 is not None:
            if not (isinstance(pid2, str) and KEBAB.match(pid2)):
                c.err(f"{f}.id", "must be kebab-case",
                      "use lowercase letters, digits, hyphens")
            if pid2 in poi_ids:
                c.err(f"{f}.id", f"duplicate POI id {pid2!r}",
                      "ids are unique per pack; rename one (renaming a POI keeps its id)")
            poi_ids.add(pid2)
        c.req(poi, "name", f"{f}.name")
        c.in_bounds(c.pair(c.req(poi, "raw", f"{f}.raw"), f"{f}.raw"),
                    f"{f}.raw", bounds)
        kind = poi.get("kind")
        if kind is not None and kind not in POI_KINDS:
            c.err(f"{f}.kind", f"unknown kind {kind!r}",
                  f"use one of {sorted(POI_KINDS)}; new kinds need a schema change + schemaVersion bump")
        c.radius(poi.get("radiusM", 25), f"{f}.radiusM")

    _check_quests(c, data.get("quests"), poi_ids)
    quest_ptr = data.get("quest")
    if quest_ptr is not None:
        if not isinstance(quest_ptr, dict):
            c.err("quest", "must be a mapping {file, schemaVersion}",
                  "point at the quest file, e.g. quest: {file: quest.yaml, schemaVersion: 1}")
        else:
            c.req(quest_ptr, "file", "quest.file")
            qsv = quest_ptr.get("schemaVersion")
            if not (isinstance(qsv, int) and not isinstance(qsv, bool) and qsv == 1):
                c.err("quest.schemaVersion", "must be 1 for quest schema v1",
                      "set quest.schemaVersion: 1 (versions separately from the manifest)")

    for i, s in enumerate(data.get("signs") or []):
        f = f"signs[{i}]"
        c.req(s, "title", f"{f}.title")
        c.in_bounds(c.pair(c.req(s, "raw", f"{f}.raw"), f"{f}.raw"),
                    f"{f}.raw", bounds)
        yaw = c.req(s, "yawDeg", f"{f}.yawDeg")
        if yaw is not None and (not _is_number(yaw) or not (0 <= yaw < 360)):
            c.err(f"{f}.yawDeg", "must be 0<=deg<360",
                  "sign yaw: 0 faces south (+z), 90 east, 180 north")
        if s.get("poi") is not None and s["poi"] not in poi_ids:
            c.err(f"{f}.poi", f"references unknown POI {s['poi']!r}",
                  "add the POI or fix the id")

    for i, ld in enumerate(data.get("liveData") or []):
        for st in ld.get("stations") or []:
            if st not in poi_ids:
                c.err(f"liveData[{i}].stations",
                      f"references unknown POI {st!r}",
                      "add the POI or fix the id")
    _validate_provenance(c, data)
    _validate_material_codes(c, data)
    return c


def main(argv):
    if len(argv) < 2:
        print(__doc__)
        return 2
    failed = False
    poi_ids = None
    for path in argv[1:]:
        try:
            d = load_yaml(path)
        except Exception:
            continue
        if isinstance(d, dict) and isinstance(d.get("pois"), list):
            poi_ids = {p.get("id") for p in d["pois"] if isinstance(p, dict)}
    for path in argv[1:]:
        c = validate(path, poi_ids=poi_ids)
        for w in c.warnings:
            print("warning:", w)
        for e in c.errors:
            print("error:", e)
        if c.errors:
            failed = True
        else:
            print(f"{path}: OK ({len(c.warnings)} warning(s))")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
