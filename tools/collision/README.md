# Collision mask tools

`tst/buildings-collision.json` is a generated file (version 2, 2 m cell
bitmask). Do not hand-edit it; regenerate and check with the scripts here.

## Regenerate

Inputs:

- The Draco-decoded raw TST tile GLB (`full_tst_tile_raw.glb`). It is not in
  this repo (`.glb` never enters the repo); keep a local copy.
- `data/patches.json`, `data/patch_terrain.json`, `data/base_terrain.json`
  beside the generator (grey-box patch list and terrain heights).

```sh
node tools/collision/generate_collision.mjs --glb <full_tst_tile_raw.glb>
node tools/collision/check_collision.mjs tst/buildings-collision.json
```

Passes: ground-band building scan, patch footprint ring with ground band
(near-ground patches only), base ring, closing that only fills internal
holes (reachable alleys/notches stay open), then a seal-restore loop that
re-adds ring cells until no patch/base occupancy is reachable. The
generator exits non-zero if seal violations remain. With the current raw
GLB and data files it reproduces the shipped mask byte-for-byte
(footprintCells 32478).

## Check consistency

```sh
node tools/collision/check_collision.mjs tst/buildings-collision.json
node tools/collision/check_collision.mjs tst/buildings-collision.json --against <old-copy.json>
```

Verifies decoded byte length equals `ceil(nx*nz/8)`, set-bit count equals
`footprintCells`, and no set bits beyond the grid. `--against` prints
added/removed cell counts so a mask change is reviewable in numbers even
though the file itself is one line of base64.

## CI snippet (manual paste)

The GitHub App cannot push `.github/workflows/` changes, so this step is
added by hand to `.github/workflows/check.yml`:

```yaml
      - name: Collision mask consistency
        run: node tools/collision/check_collision.mjs tst/buildings-collision.json
```
