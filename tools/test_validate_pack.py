#!/usr/bin/env python3
"""Mutation + parser tests for validate_pack.py: each error rule gets
a broken variant of tst/manifest.yaml that must be caught, and the
strict YAML-subset parser gets accept/reject cases so local and CI
parse identically with zero dependencies. Run from repo root:
python3 tools/test_validate_pack.py"""
import copy
import json
import math
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import validate_pack as vp

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                    "..", "tst", "manifest.yaml")


def check(data):
    with tempfile.NamedTemporaryFile(
            "w", suffix=".json", delete=False, encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
        path = f.name
    try:
        return vp.validate(path)
    finally:
        os.unlink(path)


def main():
    base = vp.load_yaml(BASE)
    cases = []

    def case(name, mutate, expect_field):
        data = copy.deepcopy(base)
        mutate(data)
        cases.append((name, data, expect_field))

    case("bad schemaVersion", lambda d: d.update(schemaVersion=1), "schemaVersion")
    case("missing id", lambda d: d.pop("id"), "id")
    case("non-kebab id", lambda d: d.update(id="TST City"), "id")
    case("missing source.licence", lambda d: d["source"].pop("licence"), "source.licence")
    case("missing attribution", lambda d: d["source"].pop("attribution"), "source.attribution")
    case("bad redistribution", lambda d: d["source"].update(redistribution="yes"), "source.redistribution")
    case("bad source.type", lambda d: d["source"].update(type="scraped"), "source.type")
    case("missing recenterPin", lambda d: d["origin"].pop("recenterPin"), "origin.recenterPin")
    case("bounds inverted", lambda d: d["bounds"].update(minRaw=[999, 999]), "bounds")
    case("spawn outside bounds", lambda d: d["spawn"].update(raw=[9999, 0]), "spawn.raw")
    case("heading out of range", lambda d: d["spawn"].update(headingDeg=720), "spawn.headingDeg")
    case("unknown poi kind", lambda d: d["pois"][0].update(kind="dungeon"), "pois[0].kind")
    case("duplicate poi id", lambda d: d["pois"][1].update(id=d["pois"][0]["id"]), "pois[1].id")
    case("poi outside bounds", lambda d: d["pois"][0].update(raw=[0, 9999]), "pois[0].raw")
    case("radius too big", lambda d: d["pois"][0].update(radiusM=500), "pois[0].radiusM")
    case("quest pointer bad version", lambda d: d["quest"].update(schemaVersion=2), "quest.schemaVersion")
    case("quest pointer missing file", lambda d: d["quest"].pop("file"), "quest.file")
    case("sign unknown poi", lambda d: d["signs"][1].update(poi="ghost"), "signs[1].poi")
    case("sign yaw out of range", lambda d: d["signs"][0].update(yawDeg=-90), "signs[0].yawDeg")
    case("liveData unknown station", lambda d: d["liveData"][0].update(stations=["ghost"]), "liveData[0].stations")
    case("materialCodes missing version", lambda d: d["materialCodes"].pop("version"), "materialCodes.version")
    case("materialCodes number version", lambda d: d["materialCodes"].update(version=0.8), "materialCodes.version")
    case("materialCodes short commit", lambda d: d["materialCodes"].update(commit="e0f2d92"), "materialCodes.commit")
    case("materialCodes unknown field", lambda d: d["materialCodes"].update(codes=["grass"]), "materialCodes.codes")
    case("materialCodes not a mapping", lambda d: d.update(materialCodes="mapmoor"), "materialCodes")
    # bool is an int subclass and json round-trips NaN/Infinity:
    # none of them may pass as a coordinate, heading or radius.
    case("bool schemaVersion", lambda d: d.update(schemaVersion=False), "schemaVersion")
    case("bool coordinate", lambda d: d["spawn"].update(raw=[True, 0]), "spawn.raw")
    case("nan origin", lambda d: d["origin"].update(raw=[math.nan, 0]), "origin.raw")
    case("inf bounds", lambda d: d["bounds"].update(maxRaw=[math.inf, 900]), "bounds.maxRaw")
    case("bool heading", lambda d: d["spawn"].update(headingDeg=True), "spawn.headingDeg")
    case("nan poi radius", lambda d: d["pois"][0].update(radiusM=math.nan), "pois[0].radiusM")
    case("inf sign yaw", lambda d: d["signs"][0].update(yawDeg=math.inf), "signs[0].yawDeg")
    case("bool geo lat", lambda d: d["origin"]["geo"].update(lat=True), "origin.geo.lat")

    failed = 0
    ok = check(base)
    if ok.errors:
        failed += 1
        print("FAIL base manifest should validate:", ok.errors)
    else:
        print("PASS base manifest validates")
    for name, data, field in cases:
        c = check(data)
        hit = any(field in e for e in c.errors)
        print(("PASS" if hit else "FAIL"), name,
              "" if hit else f"(errors: {c.errors})")
        failed += 0 if hit else 1
    # --- provenance (schema-v1 prototype) ---
    def with_provenance(d, layers, **extra):
        d["provenance"] = {"layers": layers, **extra}

    good_layers = [
        {"ref": "assets.buildings", "level": "measured",
         "evidence": "CSDI official model; per-file hash not re-checked"},
        {"ref": "assets.silhouette", "level": "generated",
         "evidence": "distant backdrop proxy, not surveyed geometry"},
        {"ref": "assets.collision.aabb", "level": "estimated",
         "evidence": "derived from buildings geometry bboxes",
         "derivedFrom": ["assets.buildings"]},
    ]
    data = copy.deepcopy(base)
    with_provenance(data, copy.deepcopy(good_layers),
                    disclosure="silhouette is generated backdrop")
    c = check(data)
    hit = not c.errors and not any("provenance" in w for w in c.warnings)
    print(("PASS" if hit else "FAIL"), "valid provenance, no warning",
          "" if hit else f"(errors: {c.errors}, warnings: {c.warnings})")
    failed += 0 if hit else 1

    def prov_case(name, layers, expect_field, **extra):
        data = copy.deepcopy(base)
        with_provenance(data, layers, **extra)
        c = check(data)
        hit = any(expect_field in e for e in c.errors)
        print(("PASS" if hit else "FAIL"), name,
              "" if hit else f"(errors: {c.errors})")
        return 0 if hit else 1

    failed += prov_case("provenance missing level",
        [{"ref": "assets.buildings", "evidence": "x"}],
        "provenance.layers[0].level")
    failed += prov_case("provenance missing evidence",
        [{"ref": "assets.buildings", "level": "measured"}],
        "provenance.layers[0].evidence")
    failed += prov_case("provenance unknown ref",
        [{"ref": "assets.nope", "level": "measured", "evidence": "x"}],
        "provenance.layers[0].ref")
    failed += prov_case("provenance bad level",
        [{"ref": "assets.buildings", "level": "scraped", "evidence": "x"}],
        "provenance.layers[0].level")
    failed += prov_case("provenance level stronger than weakest aspect",
        [{"ref": "assets.buildings", "level": "mapped", "evidence": "x",
          "aspects": {"geometry": "mapped", "facade": "generated"}}],
        "provenance.layers[0].level",
        disclosure="facade generated")
    failed += prov_case("provenance share does not sum to 1",
        [{"ref": "assets.buildings", "level": "estimated", "evidence": "x",
          "share": {"mapped": 0.7, "estimated": 0.2}}],
        "provenance.layers[0].share")
    failed += prov_case("provenance derived stronger than input",
        [{"ref": "assets.buildings", "level": "mapped", "evidence": "x"},
         {"ref": "assets.collision.aabb", "level": "measured",
          "evidence": "x", "derivedFrom": ["assets.buildings"]}],
        "provenance.layers[1].level")
    failed += prov_case("provenance generated without disclosure",
        [{"ref": "assets.silhouette", "level": "generated",
          "evidence": "x"}],
        "provenance.layers[0].disclosure")
    failed += prov_case("provenance duplicate ref",
        [{"ref": "assets.buildings", "level": "measured", "evidence": "x"},
         {"ref": "assets.buildings", "level": "measured", "evidence": "y"}],
        "provenance.layers[1].ref")
    data = copy.deepcopy(base)
    with_provenance(data, [{"ref": "assets.buildings", "level": "mapped",
        "evidence": "x", "aspects": {"geometry": "measured"}}])
    c = check(data)
    hit = not c.errors
    print(("PASS" if hit else "FAIL"), "provenance downgrade allowed",
          "" if hit else f"(errors: {c.errors})")
    failed += 0 if hit else 1
    # share-b lock: share discloses, it does not constrain level.
    data = copy.deepcopy(base)
    with_provenance(data, [{"ref": "assets.buildings", "level": "mapped",
        "evidence": "x", "share": {"mapped": 0.99, "generated": 0.01}}],
        disclosure="1% generated infill")
    c = check(data)
    hit = not c.errors
    print(("PASS" if hit else "FAIL"),
          "provenance share-b does not constrain level",
          "" if hit else f"(errors: {c.errors})")
    failed += 0 if hit else 1
    failed += prov_case("provenance generated share without disclosure",
        [{"ref": "assets.buildings", "level": "mapped", "evidence": "x",
          "share": {"mapped": 0.99, "generated": 0.01}}],
        "provenance.layers[0].disclosure")
    failed += prov_case("provenance circular derivation 2-cycle",
        [{"ref": "assets.buildings", "level": "mapped", "evidence": "x",
          "derivedFrom": ["assets.collision.aabb"]},
         {"ref": "assets.collision.aabb", "level": "mapped",
          "evidence": "x", "derivedFrom": ["assets.buildings"]}],
        ".derivedFrom")
    failed += prov_case("provenance circular derivation 3-cycle",
        [{"ref": "assets.buildings", "level": "mapped", "evidence": "x",
          "derivedFrom": ["assets.silhouette"]},
         {"ref": "assets.silhouette", "level": "mapped", "evidence": "x",
          "derivedFrom": ["assets.collision.aabb"]},
         {"ref": "assets.collision.aabb", "level": "mapped",
          "evidence": "x", "derivedFrom": ["assets.buildings"]}],
        ".derivedFrom")
    prov_total = 15

    # unknown top-level field: warning, not error
    data = copy.deepcopy(base)
    data["surprise"] = 1
    c = check(data)
    hit = not c.errors and any("surprise" in w for w in c.warnings)
    print(("PASS" if hit else "FAIL"), "unknown top-level field warns only")
    failed += 0 if hit else 1

    # --- quest.yaml (ticket C): own schemaVersion, cross-checked ---
    qbase = vp.load_yaml(os.path.join(os.path.dirname(BASE), "quest.yaml"))
    poi_ids = {p["id"] for p in base["pois"]}
    def qcheck(data):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
            path = f.name
        try:
            return vp.validate(path, poi_ids=poi_ids)
        finally:
            os.unlink(path)
    qcases = []
    def qcase(name, mutate, field):
        data = copy.deepcopy(qbase); mutate(data); qcases.append((name, data, field))
    qcase("quest bad schemaVersion", lambda d: d.update(schemaVersion=0), "schemaVersion")
    qcase("quest unknown target", lambda d: d["quests"][0].update(targetPoi="nowhere"), "quests[0].targetPoi")
    qcase("quest null target no note", lambda d: d["quests"][3].pop("targetNote"), "quests[3].targetPoi")
    qcase("duplicate quest id", lambda d: d["quests"][1].update(id=d["quests"][0]["id"]), "quests[1].id")
    qcase("bad completion", lambda d: d["quests"][0].update(completion="teleport"), "quests[0].completion")
    qcase("quest empty chain", lambda d: d.update(quests=[]), "quests")
    # skippable: boolean only. "yes" stays a string in the strict
    # parser and 1 is an int, not a bool — both must be rejected.
    qcase("skippable string yes", lambda d: d["quests"][0].update(skippable="yes"), "quests[0].skippable")
    qcase("skippable number", lambda d: d["quests"][0].update(skippable=1), "quests[0].skippable")
    # Guidance is optional by default: true, false and omitted all
    # validate (omitted means skippable, see manifest-schema.md).
    qok = []
    def qokcase(name, mutate):
        data = copy.deepcopy(qbase); mutate(data); qok.append((name, data))
    qokcase("skippable true validates", lambda d: d["quests"][0].update(skippable=True))
    qokcase("skippable false validates", lambda d: d["quests"][0].update(skippable=False))
    qokcase("skippable omitted validates (default true)",
            lambda d: [q.pop("skippable", None) for q in d["quests"]])
    okq = qcheck(qbase)
    if okq.errors:
        failed += 1; print("FAIL base quest.yaml should validate:", okq.errors)
    else:
        print("PASS base quest.yaml validates (cross-checked)")
    for name, data, field in qcases:
        c = qcheck(data)
        hit = any(field in e for e in c.errors)
        print(("PASS" if hit else "FAIL"), name, "" if hit else f"(errors: {c.errors})")
        failed += 0 if hit else 1
    for name, data in qok:
        c = qcheck(data)
        hit = not c.errors
        print(("PASS" if hit else "FAIL"), name, "" if hit else f"(errors: {c.errors})")
        failed += 0 if hit else 1

    # --- strict YAML-subset parser: same result locally and in CI ---
    def parse(text):
        with tempfile.NamedTemporaryFile(
                "w", suffix=".yaml", delete=False, encoding="utf-8") as f:
            f.write(text)
            path = f.name
        try:
            return vp.load_yaml(path)
        finally:
            os.unlink(path)

    parser_cases = [
        ("inline comment", "radiusM: 25 # metres\n", {"radiusM": 25}),
        ("hash inside quotes kept", 'title: "a # b"\n', {"title": "a # b"}),
        ("hash without space kept", "color: a#b\n", {"color": "a#b"}),
        ("flow map quoted comma", 'name: { en: "Hello, world" }\n',
         {"name": {"en": "Hello, world"}}),
        ("flow list quoted comma", 'tags: ["a,b", c]\n', {"tags": ["a,b", "c"]}),
        ("nested flow", "raw: [[1, 2], { en: x }]\n",
         {"raw": [[1, 2], {"en": "x"}]}),
        ("empty flow map and list", "a: {}\nb: []\n", {"a": {}, "b": []}),
        ("single quote escape", "name: 'it''s'\n", {"name": "it's"}),
        ("apostrophe in plain word", "name: O'Brien # boss\n",
         {"name": "O'Brien"}),
        ("bool and null spellings", "a: true\nb: False\nc: null\nd: ~\n",
         {"a": True, "b": False, "c": None, "d": None}),
        ("yes/no stay strings", "a: yes\nb: on\n", {"a": "yes", "b": "on"}),
        ("nan/inf stay strings", "a: nan\nb: .inf\n", {"a": "nan", "b": ".inf"}),
        ("numbers", "a: -3\nb: 2.5\nc: 1e3\nd: .5\n",
         {"a": -3, "b": 2.5, "c": 1000.0, "d": 0.5}),
        ("url colon kept", "url: https://example.com/x\n",
         {"url": "https://example.com/x"}),
        ("bare dash nested map", "pois:\n  -\n    id: a\n",
         {"pois": [{"id": "a"}]}),
    ]
    parser_rejects = [
        ("block scalar", "description: |\n  hello\n", "block scalars"),
        ("folded scalar", "description: >\n  hello\n", "block scalars"),
        ("anchor", "name: &a Town\n", "anchors"),
        ("alias", "name: *a\n", "anchors"),
        ("tag", "name: !!str Town\n", "anchors"),
        ("tab indentation", "a:\n\tb: 1\n", "tab"),
        ("duplicate key", "a: 1\na: 2\n", "duplicate key"),
        ("duplicate flow key", "a: { en: x, en: y }\n", "duplicate key"),
        ("unterminated quote", 'name: "Town\n', "unterminated"),
        ("unbalanced flow", "raw: [1, 2\n", "unbalanced"),
        ("empty flow item", "raw: [1,, 2]\n", "empty item"),
        ("document marker", "---\na: 1\n", "document markers"),
        ("no colon line", "just some words\n", "expected 'key: value'"),
        ("plain scalar colon space", "description: a: b\n", "quote it"),
        ("multi-line plain scalar", "description: hello\n  world\n",
         "unexpected indentation"),
        ("inconsistent indent", "a:\n    b: 1\n  c: 2\n",
         "unexpected indentation"),
    ]
    total = len(cases) + 2 + prov_total + len(qcases) + len(qok) + 1 + len(parser_cases) + len(parser_rejects)
    for name, text, expected in parser_cases:
        try:
            got = parse(text)
            hit = got == expected
            detail = "" if hit else f"(got {got!r}, want {expected!r})"
        except Exception as e:
            hit, detail = False, f"(raised {e})"
        print(("PASS" if hit else "FAIL"), "parser:", name, detail)
        failed += 0 if hit else 1
    for name, text, needle in parser_rejects:
        try:
            got = parse(text)
            hit, detail = False, f"(parsed as {got!r}, want rejection)"
        except Exception as e:
            hit = needle in str(e)
            detail = "" if hit else f"(raised {e}, want {needle!r})"
        print(("PASS" if hit else "FAIL"), "parser rejects:", name, detail)
        failed += 0 if hit else 1
    print(f"{total - failed}/{total} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
