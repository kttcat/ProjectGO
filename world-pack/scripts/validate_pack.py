#!/usr/bin/env python3
"""Local world-pack check mirroring the-seed schema keys/enums.

Note: the-seed scripts/validate_world.py validates the the-seed core repo
itself, not external packs, so this local mirror exists for the draft pack.
"""
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
errors = []

REQUIRED = [
    "world-pack.yaml",
    "README.md",
    "zones/zone-03-littoral/README.md",
    "zones/zone-03-littoral/environment.yaml",
    "zones/zone-03-littoral/quests/quest-first-camp.md",
    "zones/zone-01-townplace/README.md",
    "zones/zone-01-townplace/environment.yaml",
    "systems/settlement-seasons.md",
    "zones/zone-01-townplace/npcs/npc-01-villager-persona.md",
    "zones/zone-01-townplace/npcs/npc-02-stove-keeper.md",
    "zones/zone-01-townplace/quests/quest-01-meal-before-boarding.md",
]
for rel in REQUIRED:
    if not (ROOT / rel).exists():
        errors.append(f"missing {rel}")

wp = (ROOT / "world-pack.yaml").read_text(encoding="utf-8")
for key in ("schema:", "world_id:", "display_name:", "version:",
            "license_content:", "license_code:", "non_commercial:",
            "topology:", "ruleset:", "nexus_compatibility:"):
    if key not in wp:
        errors.append(f"world-pack.yaml missing key {key}")
if 'schema: "the-seed/world-pack/v1"' not in wp:
    errors.append("schema value mismatch")

def enum(field, allowed):
    m = re.search(rf'^\s*{field}:\s*"([^"]+)"', wp, re.M)
    if not m:
        errors.append(f"{field} not found")
    elif m.group(1) not in allowed:
        errors.append(f"{field}={m.group(1)} not in {allowed}")

enum("type", {"vertical_tower", "open_continent", "archipelago", "orbital_ring"})
enum("magic_system", {"none", "elemental", "tactical_tech", "custom"})
enum("combat_model", {"melee_skill_frames", "ballistic", "hybrid", "social_crafting"})
enum("scale_unit", {"meters"})

# YAML parse if PyYAML available
try:
    import yaml
    for rel in ("world-pack.yaml", "zones/zone-01-townplace/environment.yaml"):
        if (ROOT / rel).exists():  # missing already reported above
            yaml.safe_load((ROOT / rel).read_text(encoding="utf-8"))
    for path in sorted(ROOT.glob("zones/*/environment.yaml")):  # every zone, listed or not
        yaml.safe_load(path.read_text(encoding="utf-8"))
    print("yaml parse: OK (PyYAML)")
except ImportError:
    # CI sets WORLD_PACK_REQUIRE_YAML=1 so a missing PyYAML cannot pass silently.
    if os.environ.get("WORLD_PACK_REQUIRE_YAML") == "1":
        errors.append("PyYAML not installed but WORLD_PACK_REQUIRE_YAML=1 "
                      "(pip install pyyaml)")
    else:
        print("yaml parse: SKIPPED (PyYAML not installed)")
except Exception as exc:
    errors.append(f"yaml parse failed: {exc}")

# Zone frontmatter
for rel in ("zones/zone-01-townplace/README.md",):
    if not (ROOT / rel).exists():
        continue  # missing already reported above
    text = (ROOT / rel).read_text(encoding="utf-8")
    if not text.startswith("---"):
        errors.append(f"{rel} missing frontmatter")
    for key in ("zone_id:", "name:", "tier:", "status:"):
        if key not in text:
            errors.append(f"{rel} frontmatter missing {key}")

# IP firewall mirror (same forbidden terms as the-seed validator)
FORBIDDEN = [r"\bsword art online\b", r"\baincrad\b", r"\bkirito\b",
             r"\basuna\b", r"\bkayaba\b", r"\bnervegear\b", r"\balfheim\b"]
for path in ROOT.rglob("*"):
    if path.is_file() and path.suffix in {".md", ".yaml", ".py"}:
        if path.name == "validate_pack.py":
            continue
        text = path.read_text(encoding="utf-8")
        for pat in FORBIDDEN:
            if re.search(pat, text, re.I):
                errors.append(f"IP term {pat} in {path.relative_to(ROOT)}")

if errors:
    print("world-pack validation FAILED:")
    for e in errors:
        print(f"  - {e}")
    sys.exit(1)
print(f"world-pack validation PASSED ({len(REQUIRED)} files, schema keys, enums, frontmatter, IP clean)")
