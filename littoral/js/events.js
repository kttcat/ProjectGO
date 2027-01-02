// What happens to you on the way: whoever drives 155 m ahead, the phone, the
// radio, and the morning that has to be wiped onto the glass.
import * as THREE from 'three/webgpu';
import { CALL, GHOST, SCRAPE, damp, smooth } from './config.js';
import { Mesher, block } from './geo.js';
import { U } from './uniforms.js';
import { lamps, skin } from './vanshell.js';

// Same skeleton as yours, unlit. It brakes when you braked, a moment ago.
export class Ghost {
  constructor(scene, route, mats) {
    this.route = route; this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g);
    const { body } = skin(), tail = new Mesher(); lamps(tail); block(tail, 0, 1.95, -2.27, 0.5, 0.06, 0.04, [1, 1, 1]);
    this.red = new THREE.MeshBasicNodeMaterial({ color: 0xff1206, fog: false });
    this.g.add(new THREE.Mesh(body, new THREE.MeshStandardNodeMaterial({ color: 0x07080a, roughness: 0.5 })), new THREE.Mesh(tail.build(), this.red));
    this.u = 0; this.gap = GHOST.gap; this.brake = 0; this.p = {}; this.trail = [];
  }

  update(dt, S, van, origin, H) {
    const on = smooth(GHOST.from, GHOST.from + 160, S.s) * (1 - smooth(GHOST.to - 500, GHOST.to, S.s));
    this.g.visible = on > 0.01; if (!this.g.visible) { this.gap = GHOST.gap; return; }
    this.trail.push([S.time, S.u, van.brake]); while (this.trail.length > 2 && this.trail[1][0] < S.time - 0.7) this.trail.shift();
    const [, u, b] = this.trail[0]; this.u = damp(this.u, u, 0.5, dt); this.brake = b;
    this.gap = damp(this.gap, GHOST.gap, 0.4, dt);
    const p = this.route.place(S.s + this.gap, this.u, 0, this.p), x = p.x - origin.x, y = p.y - origin.y, z = p.z - origin.z;
    this.g.position.set(x, y, z); this.g.rotation.y = Math.atan2(p.fx, p.fz);
    const k = on * (b > 0.1 ? 2.3 : 1) * (1 - S.glitch * 0.8); this.red.color.setHex(0xff1206).multiplyScalar(6 * k);
    for (const s of [0.74, -0.74]) H.add(x + p.fz * s - p.fx * 2.4, y + 1.05, z - p.fx * s - p.fz * 2.4, 4.6, 2.6 * k, 0.1 * k, 0.05 * k, 0.1);
  }
}

// [when, what is written, what is heard]. Written in Mandarin for readers in
// Taiwan; heard in jyutping, slowly, from a synthesised voice (dreamsound.js).
// The English line is in lines.js.
export const RADIO = [
  [560, '各位乘客，本班車不設終點。', 'gok3 wai2 sing4 haak3 , bun2 baan1 ce1 bat1 cit3 zung1 dim2'],
  [1850, '氣象台說，今晚有小雨。明天不會來。', 'tin1 man4 toi4 waa6 , gam1 maan5 lok6 mei4 jyu5 . ting1 jat6 m4 wui5 lai4'],
  [2720, '山上那個人，還在那裡等。', 'saan1 soeng6 go2 go3 jan4 , zung6 hai2 dou6 dang2'],
  [3300, '現在時間，三點五十九分。', 'ji4 gaa1 hai6 , saam1 dim2 ng5 sap6 gau2 fan1'],
  [4260, '海底的珠子，還沒熄燈。', 'hoi2 dai2 di1 zyu1 , zung6 mei6 sik1 dang1'],
  [5300, '對面那棟樓，一直都在。', 'deoi3 min6 go2 dung6 lau2 , jat1 zik6 dou1 hai2 dou6'],
  [7860, '現在時間，三點五十九分。', 'ji4 gaa1 hai6 , saam1 dim2 ng5 sap6 gau2 fan1'],
  [9150, '天亮了。', 'tin1 gwong1 laa3'],
  [9480, '八盞燈，正往這邊走來。', 'baat3 zaan2 dang1 , haang4 gan2 gwo3 lai4'],
];
export const VOICE = [
  [0.5, '喂？', 'wai2'],
  [2.6, '你到哪裡了？', 'nei5 heoi3 dou3 bin1 aa3'],
  [6.0, '不用急，慢慢開。', 'm4 sai2 gap1 , maan6 maan1 zaa1'],
  [10.0, '燈幫你留著。', 'zaan2 dang1 lau4 zo2 bei2 nei5'],
];

// The booth at the camp. Same voice, closer.
export const BOOTH = [
  [0.8, '吃飯了嗎？', 'sik6 zo2 faan6 mei6'],
  [3.9, '早點睡。', 'zou2 di1 fan3'],
  [6.8, '明天見。', 'ting1 jat6 gin3'],
];

export class Events {
  constructor(sound, show) { this.sound = sound; this.show = show; this.restart(); }
  restart() { this.call = 'idle'; this.t = 0; this.line = 0; this.next = 0; this.cap = 0; this.film = 0; this.stroke = -1; this.answered = false; }
  skipTo(s) { while (RADIO[this.next]?.[0] < s) this.next++; while (SCRAPE[this.stroke + 1]?.[0] < s) { this.stroke++; this.film = SCRAPE[this.stroke][1]; } if (s > CALL.at + 60) this.call = 'over'; }

  // Nobody is talking and nothing is on the screen.
  get idle() { return this.cap <= 0 && this.call !== 'ring' && this.call !== 'talk'; }
  note(text) { this.show(text); this.cap = 3.2; }
  say(text, jyut, who, hold) { this.show(text, who); this.cap = hold; this.sound.say(jyut, who); }

  answer() {
    if (this.call !== 'ring') return;
    this.call = 'talk'; this.t = 0; this.line = 0; this.answered = true; this.sound.ring(false); this.sound.pickUp(); this.onCall?.(true);
  }

  update(dt, S, auto) {
    if (this.cap > 0) { this.cap -= dt; if (this.cap <= 0) this.show(''); }
    if (S.phase !== 'drive') return;
    const line = RADIO[this.next];
    if (line && S.s > line[0]) { this.next++; if (this.call !== 'talk' && this.call !== 'ring') this.say(line[1], line[2], 'radio', 5.2); }

    this.t += dt;
    if (this.call === 'idle' && S.s > CALL.at) { this.call = 'ring'; this.t = 0; this.sound.bell(); this.sound.ring(true); S.glitch = Math.max(S.glitch, 0.7); }
    else if (this.call === 'ring') {
      if (auto && this.t > 2.4) this.answer();
      else if (this.t > CALL.rings) { this.call = 'over'; this.sound.ring(false); this.sound.bell(0.6); this.show('未接來電', 'phone'); this.cap = 3; this.onCall?.(false); }
    } else if (this.call === 'talk') {
      const v = VOICE[this.line];
      if (v && this.t > v[0]) { this.line++; this.say(v[1], v[2], 'phone', 3.1); }
      if (this.t > 13.6) { this.call = 'over'; this.sound.hangUp(); S.glitch = 1; }
    }
    S.hush = damp(S.hush ?? 0, this.call === 'talk' ? 1 : 0, 0.7, dt);
  }

  // Night stays on the glass after the sky has already changed. Each of
  // three sweeps takes a layer of it off, only where the blade reaches.
  glass(dt, s, wiperStart) {
    const dusk = smooth(8560, 8900, s), next = SCRAPE[this.stroke + 1];
    if (this.stroke < 0) this.film = dusk;
    if (next && s > next[0] && wiperStart) { this.from = this.film; this.film = next[1]; this.stroke++; this.age = 0; this.sound.scrape(); }
    this.age = (this.age ?? 9) + dt;
    const during = this.age < 0.575;   // the up-stroke: ahead of the blade it is still night
    U.film.value.set(during ? this.from : this.film, this.film, dusk * (1 - 0.7 * smooth(9900, 10330, s)));
    return during;
  }
}
