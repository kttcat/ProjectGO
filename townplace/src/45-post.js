// 45-post: renderer/post settings shell (gfx side).
export function applyPost(renderer) {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  return renderer;
}
