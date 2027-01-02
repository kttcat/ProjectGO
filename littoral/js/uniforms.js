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
  fogColor: uniform(new Color(LOOK.fog[0])).setName('uFogColor'),
  fogGround: uniform(LOOK.fogGround[0]).setName('uFogGround'),
  fogBanks: uniform(LOOK.fogBanks[0]).setName('uFogBanks'),
  ground: uniform(0).setName('uGroundY'),    // road height under the camera
  right: uniform(new Vector2(1, 0)).setName('uRoadRight'),
  open: uniform(0).setName('uSeaOpen'),      // 1 where there is water on the right
  camRight: uniform(new Vector3(1, 0, 0)).setName('uCamRight'),
  camUp: uniform(new Vector3(0, 1, 0)).setName('uCamUp'),
  campRight: uniform(new Vector3(1, 0, 0)).setName('uCampRight'), // the same, in the parked van's space
  astig: uniform(0).setName('uAstig'),       // two eyes that were never quite round
  parked: uniform(0).setName('uParked'),
  myth: uniform(0).setName('uMyth'),         // 0 a place .. 1 a story, by latitude
  rush: uniform(0).setName('uRush'),         // 0 parked .. 1 full dream speed
  fx: uniform(1).setName('uFx'),             // how fierce the lens may get
  flash: uniform(new Color(0)).setName('uPassingLight'), // train, carousel: light that is not ours
  tube: uniform(0).setName('uTube'),         // dashboard: 0 orange bulbs, 1 fluorescent
  tubeOn: uniform(0).setName('uTubeOn'),
  film: uniform(new Vector3(0, 0, 0)).setName('uNightFilm'), // night on the glass: ahead of the blade, behind it, out of its reach
  blade: uniform(3).setName('uBladeAngle'),
  cabin: uniform(new Color(0)).setName('uCabinLight'),
};
