#!/usr/bin/env python3
"""Validate a city-pack manifest.yaml (schema v0, format layer).

Usage: python3 tools/validate_pack.py <manifest.yaml> [...]
Exit 0 = valid (warnings allowed), 1 = errors.
Errors print as: <file>: <field.path>: <problem> — <how to fix>
"""
import re
import sys

POI_KINDS = {"checkin", "quest-target", "landmark", "station", "food"}
SOURCE_TYPES = {"official-3d", "osm-extrude", "procedural"}
REDISTRIBUTION = {"allowed", "attribution-only", "not-verified"}
COMPLETIONS = {"arrive", "event-card", "proximity"}
TOP_FIELDS = {
    "schemaVersion", "id", "name", "version", "description", "source",
    "assetsLicence", "origin", "bounds", "spawn", "assets", "pois",
    "questSchemaVersion", "quests", "signs", "environment", "liveData",
}
KEBAB = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")


def load_yaml(path):
    text = open(path, encoding="utf-8").read()
    try:
        import yaml
        return yaml.safe_load(text)
    except ImportError:
        return _mini_yaml(text)


def _scalar(s):
    s = s.strip()
    if s in ("null", "~", ""):
        return None
    if s.startswith("[") and s.endswith("]"):
        inner = s[1:-1].strip()
        return [_scalar(p) for p in inner.split(",")] if inner else []
    if s.startswith("{") and s.endswith("}"):
        out = {}
        for part in s[1:-1].split(","):
            k, _, v = part.partition(":")
            out[k.strip()] = _scalar(v)
        return out
    if len(s) >= 2 and s[0] == s[-1] and s[0] in "\"'":
        return s[1:-1]
    try:
        return int(s)
    except ValueError:
        pass
    try:
        return float(s)
    except ValueError:
        return s


def _mini_yaml(text):
    """Fallback parser for the manifest subset (maps, lists, scalars,
    flow lists/maps). Used only when PyYAML is unavailable."""
    lines = []
    for raw in text.splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        lines.append((indent, raw.strip()))

    def parse(i, indent):
        if i >= len(lines):
            return None, i
        if lines[i][1].startswith("- "):
            out = []
            while i < len(lines) and lines[i][0] == indent and lines[i][1].startswith("- "):
                first = lines[i][1][2:]
                if ":" in first and not first.startswith(("[", "{", '"')):
                    # inline first key of a mapping item
                    lines[i] = (indent + 2, first)
                    item, i = parse(i, indent + 2)
                    out.append(item)
                else:
                    out.append(_scalar(first))
                    i += 1
            return out, i
        out = {}
        while i < len(lines) and lines[i][0] == indent and not lines[i][1].startswith("- "):
            key, _, rest = lines[i][1].partition(":")
            key, rest = key.strip(), rest.strip()
            i += 1
            if rest:
                out[key] = _scalar(rest)
            elif i < len(lines) and lines[i][0] > indent:
                out[key], i = parse(i, lines[i][0])
            else:
                out[key] = None
        return out, i

    data, _ = parse(0, lines[0][0] if lines else 0)
    return data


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
        if not (isinstance(v, list) and len(v) == n
                and all(isinstance(x, (int, float)) for x in v)):
            self.err(field, f"must be a list of {n} numbers", f"write {field}: [x, z]" if n == 2 else f"write {field} as {n} numbers")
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
        if not isinstance(v, (int, float)) or not (0 <= v < 360):
            self.err(field, "heading must be null or 0<=deg<360",
                     "calibrate it or set null (provisional), never guess")


def validate(path):
    c = Checker(path)
    try:
        data = load_yaml(path)
    except Exception as e:  # parse failure is a validation error
        c.err("$", f"YAML does not parse ({e})", "fix the YAML syntax")
        return c
    if not isinstance(data, dict):
        c.err("$", "top level must be a mapping", "start with schemaVersion: 0")
        return c

    for key in data:
        if key not in TOP_FIELDS:
            c.warn(key, "unknown top-level field",
                   "remove it or extend the schema (warning only in v0)")

    if data.get("schemaVersion") != 0:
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
        r = poi.get("radiusM", 25)
        if not isinstance(r, (int, float)) or not (0 <= r <= 100):
            c.err(f"{f}.radiusM", "must be 0-100 metres", "set a sane proximity radius")

    quest_ids = set()
    for i, q in enumerate(data.get("quests") or []):
        f = f"quests[{i}]"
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
        elif target not in poi_ids:
            c.err(f"{f}.targetPoi", f"references unknown POI {target!r}",
                  "add the POI or fix the id")
        r = c.req(q, "radiusM", f"{f}.radiusM")
        if r is not None and (not isinstance(r, (int, float)) or not (0 <= r <= 100)):
            c.err(f"{f}.radiusM", "must be 0-100 metres", "set the arrival radius")
        c.req(q, "prompt", f"{f}.prompt")
        comp = q.get("completion", "arrive")
        if comp not in COMPLETIONS:
            c.err(f"{f}.completion", f"must be one of {sorted(COMPLETIONS)}",
                  "pick how the step completes")

    for i, s in enumerate(data.get("signs") or []):
        f = f"signs[{i}]"
        c.req(s, "title", f"{f}.title")
        c.in_bounds(c.pair(c.req(s, "raw", f"{f}.raw"), f"{f}.raw"),
                    f"{f}.raw", bounds)
        yaw = c.req(s, "yawDeg", f"{f}.yawDeg")
        if yaw is not None and (not isinstance(yaw, (int, float)) or not (0 <= yaw < 360)):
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
    for path in argv[1:]:
        c = validate(path)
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
