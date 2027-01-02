// Everything that can be argued about in the fight, in one place. Seconds,
// metres and SAN unless it says otherwise. No three.js and no DOM in here.
export const VERSION = '2027-01-02-littoral-shade-v0.1';

// The arcade street of ../../border/, between its two stairs. Same metres: x
// across it, z along it towards the sea. It falls 1.1 m from end to end, which
// is the whole point: the sea takes it from the far end.
export const STREET = { x: 10.1, z: [134.4, 186.6] };

// SAN is the sea (../../border/js/rules.js, levelAt). There is no other bar:
// what is left of the street is what is left of you.
export const MIND = { start: 60, top: 84, wade: 1, slow: 0.7, piece: 1.05 };   // wade: m of water one can stand in; slow: how much a metre of it drags

export const YOU = {
  speed: 5.6, grip: 0.06, r: 0.38,
  roll: { time: 0.28, speed: 13.5, safe: 0.25, cool: 0.6 },
  // Three swings with a closed umbrella. wind + live + rest; step: m carried forward.
  chain: [
    { wind: 0.07, live: 0.09, rest: 0.13, reach: 2.7, half: 1.1, hit: 10, push: 4, stop: 0.04, step: 0.7 },
    { wind: 0.06, live: 0.09, rest: 0.13, reach: 2.7, half: 1.1, hit: 10, push: 4, stop: 0.04, step: 0.7 },
    { wind: 0.13, live: 0.12, rest: 0.24, reach: 3.3, half: 1.7, hit: 22, push: 10, stop: 0.085, step: 1.1 },
  ],
  keep: 0.5,                 // s in which the next swing still belongs to the last
  help: [4.2, 0.65],         // m, rad: a swing leans towards somebody this near the aim
  spare: 0.7,                // s in which nothing touches you twice
};
export const SKILLS = {
  open: { cool: 5, time: 0.34, at: 0.08, reach: 4.6, hit: 8, push: 12, stun: 1.1, stop: 0.07 },
  beam: { cool: 7, wind: 0.14, time: 0.8, reach: 12, half: 1.15, rate: 78, every: 0.1, slow: 0.45 },
};
export const QUICK = 0.4;    // s off both of them for every one let go

// Who was on this street. wind: s between the mark on the ground and the thing
// itself; firm: a single swing does not interrupt them.
export const KIND = {
  walker: { life: 24, speed: 2.9, r: 0.42, size: 1, cost: 8, drop: 1, wind: 0.75, rest: 0.9, cool: 1.7, near: 6.5, dash: 9, pace: 16, half: 0.75, firm: false },
  keeper: { life: 62, speed: 1.75, r: 0.62, size: 1.22, cost: 15, drop: 3, wind: 1.05, rest: 1.1, cool: 1.9, near: 2.7, area: 3.3, firm: true },
  rainer: { life: 20, speed: 2.3, r: 0.45, size: 1.04, cost: 8, drop: 2, wind: 1.15, rest: 0.8, cool: 2.6, near: 11, keep: 7.5, area: 1.9, firm: false },
  bus: { life: 330, speed: 3.2, r: 1.5, size: 1, cost: 18, drop: 9, wind: 1.3, rest: 2.1, cool: 0.9, near: 40, dash: 34, pace: 21, half: 1.5, firm: true },
};
export const KINDS = Object.keys(KIND);
export const ARRIVE = 1.3, LEAVE = 0.9;                // s to come into being, and to be gone
export const SPAWN = { near: 7, far: 17 };             // m from you. Nobody is ever suddenly behind you
export const TURNS = 3;                                // how many of them may be drawing back at once
export const WAVES = [
  [['walker', 6]],
  [['walker', 9], ['keeper', 2]],
  [['walker', 9], ['rainer', 3], ['keeper', 3]],
  [['bus', 1], ['walker', 5], ['rainer', 2]],
];
export const BREATH = 3.2;                             // s between two of them
export const CHAIN = 2.4;                              // s before a run of hits is over

// From above, a little off the axis of the street.
export const VIEW = { pitch: 0.88, away: 19, yaw: 0.16, fov: 42, fovTall: 60, lead: 1.5, lag: 0.13, shake: 0.42 };
