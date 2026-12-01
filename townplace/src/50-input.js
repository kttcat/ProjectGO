// 50-input: URL/seed input shell (gfx side).
export function readSeed() {
  return Number(new URLSearchParams(location.search).get('seed') || 1);
}
