// The shared clockwork: A, B and C all read the same handful of uniforms.
import { Color, Vector2, Vector3 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { LOOK } from './config.js';

export const U = {
  dream: uniform(0).setName('uDreamFactor'),
  time: uniform(0).setName('uTime'),
  glitch: uniform(0).setName('uGlitchPulse'),
  dawn: uniform(0).setName('uDawn'),
  lens: uniform(1).setName('uLens'),         // 1 bodycam, lower in chase view
  lensRain: uniform(0).setName('uLensRain'),
  aspect: uniform(1.6).setName('uAspect'),
  lamp: uniform(new Color(LOOK.sodium)).setName('uLampColor'),
  sky: uniform(new Color(0x0b0d16)).setName('uSkyLow'),
  wipe: uniform(0).setName('uWipeAge'),      // s since the blades passed
  shift: uniform(new Vector2()).setName('uWorldShift'),  // floating origin, for world-space noise
  rain: uniform(new Vector3()).setName('uRainShift'),
  wind: uniform(new Vector3(0, -8, 0)).setName('uRainFall'),
  cabin: uniform(new Color(0)).setName('uCabinLight'),
};
