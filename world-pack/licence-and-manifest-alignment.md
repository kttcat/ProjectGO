# Licence + manifest alignment (2026-12-15)

## Licence (decided, aligned across layers)
- Code: MIT.
- World-pack content: CC-BY-SA-4.0.
- Manifest assetsLicence default: CC BY-SA 4.0 when omitted
  (manifest schema v0, PR #148 merged 2026-12-15).
- Data layer is never covered by the default: source.licence,
  source.attribution, source.redistribution always explicit;
  unverified redistribution says not-verified.
- Third-party assets excluded from the pack (Mixamo, Open3Dhk data
  stay under their own terms, referenced not redistributed).
- non_commercial: false — the sellable layer is base map + system;
  CC-BY-SA content obligations still apply to derivatives.

## Manifest alignment
- City packs: manifest.yaml at pack root, schemaVersion required.
- pois[].kind closed enum: checkin / quest-target / landmark /
  station / food; unknown kind is a validate error.
- Heading: spawn.headingDeg, 0 facing raw-frame -Z, clockwise from
  +Y; uncalibrated is null, never a guessed number.
- Validator: Python, tools/validate_pack.py; unknown top-level
  fields warn in v0.
- world-pack.yaml (the-seed registration) and manifest.yaml
  (city pack) stay separate files; do not merge.
- B ticket (TST migration to manifest) in progress by AlanAI,
  self-reported, not independently verified.

## Naming
- Public name: Townplace. ProjectGO remains repo name only.
- display_name updated to Townplace; world_id kept project-go so
  registration PR #3 does not break.
