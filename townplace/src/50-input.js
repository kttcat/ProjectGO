// 50-input: URL/seed/region input shell (gfx side).
export function readSeed() {
  return Number(new URLSearchParams(location.search).get('seed') || 1);
}

// Region switch: ?region=shrine-island loads the shrine island, no param
// or ?region=main loads the main island. An unknown region id is an
// error, never a silent fallback to the main island (draft §2.4).
export function readRegion() {
  const r = new URLSearchParams(location.search).get('region') || 'main';
  if (r !== 'main' && r !== 'shrine-island') throw new Error('未知區域：' + r);
  return r;
}
