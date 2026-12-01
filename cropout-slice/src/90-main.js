// 90-main: entry point (gfx side).
import { readSeed } from './50-input.js';
import { start } from './40-gfx.js';

start(readSeed());
