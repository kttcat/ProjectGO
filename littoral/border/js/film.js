// What the chest camera does to all of it: the picture, the two lines under
// it, and the numbers in the corners. The two lines are the whole game, so
// they are real text on the page and are read out, both of them.
import * as THREE from 'three/webgpu';
import { CALM, POSTS, STREETS, WORN, clamp, damp, hash, lerp } from './config.js';

const two = (v) => String(Math.floor(v)).padStart(2, '0');
const clock = (s) => `${two(s / 3600 % 24)}:${two(s / 60 % 60)}:${two(s % 60)}`;

// [what was said, what was written]. The English never agrees.
export const LINES = {
  start: ['聽說英文那一行，是寫給檢查的人看的。', 'Subtitles are provided for your convenience.'],
  zh: ['你聽見的，是對的。', 'Passenger not found on the list.'],
  en: ['你照寫的走了。', 'Cleared. Thank you for your cooperation.'],
  down: ['海退下去了。', 'Sea level: normal.'],
  up: ['海漲上來了。', 'Sea level: normal.'],
  school: ['七月十四日，星期二，放暑假。', 'Tuesday. No irregularities.'],
  boat: ['街變成河了，有人留了一條船。', 'Street closed. No alternative route.'],
  deep: ['水太深，把你推回階梯上。', 'Please remain where you are.'],
  cold: ['腳沒有感覺了。', 'Passenger comfort is our priority.'],
  aboard: ['船自己會走。', 'This vessel does not exist.'],
  phone: ['「媽，我到了。今天不回去。」', 'Caller gives no address. Call ends.'],
  board: ['值日生的名字，每天都是同一個。', 'All students present.'],
  notice: ['上面寫著禁止留步觀望。我看了很久。', 'Subject did not stop. Subject did not look.'],
  telly: ['電視裡的人也在過關。', '(no subtitles available)'],
  zero: ['零時。擴音器停了，沒有人來關燈。', 'From zero hour, July 15, 1987.'],
  bike: ['機車停在突堤上，鑰匙還插著。', 'Vehicle unattended.'],
  ship: ['船不靠岸。是海來接你。', 'Vessel will not dock.'],
  shrine: ['土地公坐在線的這一邊，坐得比線還久。', 'Unregistered occupant. Age not given.'],
  earth: ['「土地公，借過。」水聲遠了一點。', 'No fee was paid at this counter.'],
  stele: ['海堤上有一塊石敢當，歪了。', 'Obstruction on the dike. Remove by morning.'],
  stone: ['扶正了。海就停在它前面。', 'Sea level: normal.'],
};

export class Subtitles {
  constructor(ui) { this.ui = ui; this.queue = []; this.left = 0; this.held = null; this.put(null); }
  put(l) { this.ui.say(l); this.now = l; }
  clear() { this.queue = []; this.left = 0; this.held = null; this.put(null); }
  say(line, secs = 3.6, soon = false) { const l = typeof line === 'string' ? LINES[line] : line; if (soon) { this.queue = []; this.left = 0; } this.queue.push([l, secs]); }
  hold(line) { this.held = line; }                                                   // stays until it is taken away
  update(dt) { this.left -= dt; if (this.left > 0) return; const n = this.queue.shift(); if (n) { this.put(n[0]); this.left = n[1]; } else if (this.now !== this.held) this.put(this.held); }
}

export const seaText = (level) => `SEA ${level < 0 ? '-' : '+'}${Math.abs(level).toFixed(2)} M`;

// What the tape believes the date to be. `i`: the stretch or post last entered.
export class Tape {
  constructor(ui) { this.ui = ui; this.restart(); }
  restart(t = 0) { this.t = t; this.passed = 0; this.far = 0; }
  text(z) {
    if (!this.passed) return `1997/07/01 ${clock(4 * 3600 + this.t % 60)}`;
    if (this.passed === 1) return `${STREETS[0].tape} ${clock(STREETS[0].from + this.t)}`;
    if (this.passed === 2) { const [a, b] = [POSTS[1].line, POSTS[2].z[0]]; this.far = Math.max(this.far, clamp((z - a) / (b - a))); return this.far < 1 ? `${STREETS[1].tape} ${clock(lerp(STREETS[1].from, 86399, this.far))}` : '1987/07/15 00:00:00'; }
    return '----/--/-- --:--:--';
  }
  pass() { this.passed++; this.t = 0; }
  update(dt, z, level, san, odd) {
    this.t += dt; const { ui } = this, b = Math.round(lerp(38, 3, clamp((z - 96) / 236)));
    ui.text('stamp', this.text(z)); ui.text('mind', odd ? 'SAN ???' : `SAN ${String(Math.round(san)).padStart(3, '0')}`); ui.text('sea', odd ? 'SEA ??.?? M' : seaText(level)); ui.text('battery', `${b}%`); ui.style('level', 'width', `${b}%`);
  }
}

// The camera hangs on a chest: it follows the body a little late, rolls with
// every step, and needs a moment when it goes from light to dark.
export class Worn {
  constructor(camera, renderer) { this.camera = camera; this.renderer = renderer; this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.cut(); this.open = 1; }
  cut() { this.yaw = null; this.kick = this.vel = this.roll = this.breath = 0; }
  jolt(k) { if (!CALM) this.vel += k; }
  size(aspect) { const v = 2 * Math.atan(Math.tan(WORN.fov / 360 * Math.PI) / aspect) * 180 / Math.PI; this.camera.aspect = aspect; this.camera.fov = Math.min(v, 88); this.camera.updateProjectionMatrix(); }
  update(dt, w, p, time, tilt = [0, 0]) { // p: where the eye is; tilt: the boat's own [pitch, roll]
    if (this.yaw === null) { this.yaw = w.yaw; this.pitch = w.pitch; } const was = this.yaw; this.yaw = damp(this.yaw, w.yaw, CALM ? 0.01 : WORN.lag, dt); this.pitch = damp(this.pitch, w.pitch, CALM ? 0.01 : WORN.lag * 0.7, dt);
    this.vel += (-this.kick * 190 - this.vel * 15) * dt; this.kick += this.vel * dt; const still = CALM ? 0 : 1, pace = clamp((w.pace ?? 0) / 2.5), turn = dt > 0 ? (this.yaw - was) / dt : 0;
    this.roll = damp(this.roll, (Math.sin(w.step) * WORN.sway * pace + clamp(turn * 0.02, -0.05, 0.05)) * still, 0.08, dt); const s = Math.sin(w.step) * 0.018 * pace * still;
    this.camera.position.set(p[0] + Math.cos(this.yaw) * s, p[1] + this.kick * 0.5, p[2] - Math.sin(this.yaw) * s);
    this.e.set(this.pitch + this.kick + tilt[0] + Math.sin(time * 0.9) * 0.004 * still, this.yaw + Math.PI + Math.sin(time * 0.61) * 0.005 * still, this.roll + tilt[1]); this.camera.quaternion.setFromEuler(this.e);
  }
  expose(dt, light) { const [a, b] = WORN.expose, hunt = CALM ? 0 : (hash(Math.floor(performance.now() / 380), 7) - 0.5) * 0.03; this.open = damp(this.open, lerp(b, a, clamp(light)) + hunt, dt > 0.5 ? 0.01 : WORN.settle, dt); this.renderer.toneMappingExposure = this.open; }
}
