# City-pack manifest schema v0

Status: **final for v0** (uyu decisions 2026-12-15). A city pack is a
folder whose root holds `manifest.yaml`. The manifest declares one
city — identity, source/licence, coordinate frame, assets, POIs,
quest chain, signs — and nothing else. Engine behaviour (movement,
vehicles, NPC logic, sound) never enters the manifest, so forking a
city does not copy engine code. This is separate from the-seed's
`world-pack.yaml` registration; do not merge the two files.

Validate with `python3 tools/validate_pack.py <manifest.yaml>`.
Errors print as `file: field.path: problem — how to fix`. The
validator is the format layer; coordinate truth, sign direction and
trademark boundaries stay human review.

## Decisions locked in v0

1. **Filename** `manifest.yaml` at the city-pack root.
   `schemaVersion` is required; evolution rides on it, not the name.
2. **`pois[].kind` is a closed enum**: `checkin`, `quest-target`,
   `landmark`, `station`, `food`. Unknown kind is a validate error.
   New kinds require a schema change and a `schemaVersion` bump —
   city packs may not invent kinds.
3. **Licence default**: `assetsLicence` defaults to CC BY-SA 4.0
   when omitted. The data layer is never covered by that default:
   `source.licence`, `source.attribution` and
   `source.redistribution` are always required and explicit.
   Unverified redistribution must say `not-verified`.
   `assetsLicence` covers only assets this project itself made; it
   never covers third-party assets (government map data, Mixamo
   characters, Live2D Haru/Cubism Core). Per-asset terms:
   [`ASSETS.md`](ASSETS.md).
4. **Heading convention**: `spawn.headingDeg` is degrees, 0 facing
   raw-frame -Z, increasing clockwise seen from +Y, 90 facing +X;
   direction vector `(sinθ, -cosθ)` in (x, z).
   `origin.geo.rotationDeg` uses the same convention for the raw
   frame's north deviation. Uncalibrated values are `null`
   (provisional) — never fill a guessed number.
5. **Validator is Python** (`tools/validate_pack.py`). Unknown
   top-level fields warn, they do not block, in v0.

## Coordinate frame

All coordinates are city-local raw-frame metres.

- `origin.raw` — measurement reference point; defines the raw
  frame's zero. Every POI/sign/spawn coordinate is relative to it.
- `origin.recenterPin` `[x, y, z]` — render transform pin:
  `scene = raw - pin`. It only aligns model placement and
  collision; it does not change raw coordinates. Never "fix" it to
  a bbox centre (TST: that 2.48m shift switches collision off).
- `spawn.raw` — an ordinary coordinate point in the raw frame.

The three never auto-follow each other; the validator checks each
for presence and type, not their numeric relationship.

`bounds: { minRaw: [x, z], maxRaw: [x, z] }` is the playable range;
the validator checks spawn/POI/sign coordinates inside it per axis.
Width/depth are derived (`max - min`), never declared separately.

## Fields

Required: `schemaVersion` (0), `id` (kebab-case, globally unique),
`name` (language map, at least one), `version`, `source`
(`type`: `official-3d` | `osm-extrude` | `procedural`; `provider`;
`licence`; `attribution`; `redistribution`: `allowed` |
`attribution-only` | `not-verified`), `origin` (`raw`,
`recenterPin`), `bounds`, `spawn` (`raw`, `headingDeg` may be
null), `assets` (`baseUrl`, `terrain`, `buildings`, `collision`).

Optional: `description`, `assetsLicence` (default CC BY-SA 4.0),
`origin.geo` (`lat`, `lon`, `rotationDeg` may be null),
`assets.silhouette`, `assets.budget`, `pois`, `quest`
(pointer `{file, schemaVersion}`; legacy inline `quests` +
`questSchemaVersion` still accepted), `signs`, `environment`,
`liveData`, `materialCodes`. API keys never enter
the manifest.

### POIs

`id` (kebab-case, unique in pack — renaming a POI keeps its id, save
compatibility rides on it), `name` (language map), `raw` `[x, z]`
inside bounds, `radiusM` (0–100, default 25), `kind` (closed enum
above). Coordinates must be verified anchors; never invent one —
swap in a verified on-route point instead.

### Quests

Quest format versions separately: steps live in `quest.yaml`
(own `schemaVersion: 1`, ticket C), pointed at by the manifest
`quest: {file, schemaVersion}`. Validate both together for
`targetPoi` cross-checks:
`python3 tools/validate_pack.py tst/manifest.yaml tst/quest.yaml`.
Each step:
`id` (unique), `targetPoi` (a POI id, or `null` with a
`targetNote` explaining an engine-resolved dynamic target),
`radiusM` (0–100), `prompt` (language map), `completion`:
`arrive` (default) | `event-card` | `proximity`, `skippable`
(boolean, optional).

Guidance is optional (uyu 2026-12-22): a quest step is a
suggestion, never a gate. `skippable` defaults to `true` when
omitted; write `skippable: false` only for a step that genuinely
must not be skipped. The validator rejects non-boolean values
(`"yes"`, `1`, `null` are authoring mistakes, not spellings).
Runtime contract for forked cities: every skippable step offers a
visible skip; once skipped, the prompt does not reappear; and
skipping is not completion — a skipped step must not be recorded
in the done list or counted as finished.

### Signs

`title`, optional `sub` / `titleBack` (direction signs drop the
arrow on the back face — the same glyph read from behind points
the wrong way), `raw` inside bounds, `yawDeg` (0 faces south +z,
90 east, 180 north — the sign convention, distinct from spawn
heading), optional `poi` reference. Text signs only; no real
trademark logo images.

### Live data

`liveData` declares integrations, e.g.
`{ type: transit, provider: ..., stations: [poiId, ...] }`.
Station ids must reference POIs. Keys stay out of the manifest.

### Material codes

`materialCodes: { table, version, commit }` says which list the
material code names (`asphalt`, `paving_stones`, ...) come from.
`table` names the list: `mapmoor` is
[`src/materials.ts`](https://github.com/sunososobro-hub/mapmoor/blob/main/src/materials.ts)
(MIT, 19 codes at 0.8.0). `version` is its quoted `x.y.z` release,
`commit` a full commit hash at that release. All three are required when
the block is present. The codes stay in the table and are not copied
into the manifest; codes are only added, never renamed or removed, so
a pack stays valid when the table grows. Raise `version` and `commit`
together, and only to use a newer code. Townplace declares the same
three values as `material_codes` in
[`townplace-extension.yaml`](../world-pack/townplace-extension.yaml).

## Example

`tst/manifest.yaml` is the reference instance, transcribed from
verified code anchors. Mutation tests:
`python3 tools/test_validate_pack.py`.
