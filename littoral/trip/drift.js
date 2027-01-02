// What is seen between two legs. The next one takes seconds to build and the
// page cannot draw while it does, so the last picture is copied off the canvas
// and let go of: it swells, comes loose from itself, and something like water
// comes up with it upside down. Everything that moves is a transform or an
// opacity in shell.css, which the browser keeps moving by itself while the
// page is busy. Nothing here knows about three.js or the legs.
const LAYERS = [['held', 960], ['loose', 96], ['under', 240]]; // class, width in px: fewer pixels, softer picture

export class Drift {
  constructor(el) { this.el = el; this.box = null; }
  get on() { return !!this.box; }

  // Right after a draw, in the same task: later the canvas may be empty.
  // False if the browser will not hand the picture over.
  take(from) {
    this.drop();
    try {
      const box = document.createElement('div'); box.id = 'drift'; box.setAttribute('aria-hidden', 'true');
      for (const [name, w] of LAYERS) {
        const c = document.createElement('canvas'), g = (c.width = Math.min(w, from.width), c.height = Math.max(1, Math.round(c.width * from.height / from.width)), c.getContext('2d')); if (!g) return false;
        g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, c.width, c.height); c.className = name; box.append(c);
      }
      this.el.append(this.box = box); return true;
    } catch { this.drop(); return false; }
  }
  fade(v) { if (this.box) this.box.style.opacity = v.toFixed(3); }
  drop() { this.box?.remove(); this.box = null; }
}
