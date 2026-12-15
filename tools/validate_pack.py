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
}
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
    return quest_ids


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
