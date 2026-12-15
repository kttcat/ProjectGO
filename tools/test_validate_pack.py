#!/usr/bin/env python3
"""Mutation tests for validate_pack.py: each error rule gets a broken
variant of tst/manifest.yaml that must be caught. Run from repo root:
python3 tools/test_validate_pack.py"""
import copy
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import validate_pack as vp

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                    "..", "tst", "manifest.yaml")


def check(data):
    with tempfile.NamedTemporaryFile("w", suffix=".yaml", delete=False) as f:
        import yaml
        yaml.safe_dump(data, f, allow_unicode=True)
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
    case("quest unknown target", lambda d: d["quests"][0].update(targetPoi="nowhere"), "quests[0].targetPoi")
    case("quest null target no note", lambda d: d["quests"][3].pop("targetNote"), "quests[3].targetPoi")
    case("duplicate quest id", lambda d: d["quests"][1].update(id=d["quests"][0]["id"]), "quests[1].id")
    case("bad completion", lambda d: d["quests"][0].update(completion="teleport"), "quests[0].completion")
    case("sign unknown poi", lambda d: d["signs"][1].update(poi="ghost"), "signs[1].poi")
    case("sign yaw out of range", lambda d: d["signs"][0].update(yawDeg=-90), "signs[0].yawDeg")
    case("liveData unknown station", lambda d: d["liveData"][0].update(stations=["ghost"]), "liveData[0].stations")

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
    # unknown top-level field: warning, not error
    data = copy.deepcopy(base)
    data["surprise"] = 1
    c = check(data)
    hit = not c.errors and any("surprise" in w for w in c.warnings)
    print(("PASS" if hit else "FAIL"), "unknown top-level field warns only")
    failed += 0 if hit else 1
    print(f"{len(cases) + 2 - failed}/{len(cases) + 2} passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
