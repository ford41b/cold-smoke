import fs from 'node:fs'; import zlib from 'node:zlib';
import { decodeMountain, Mountain } from '../src/sim/mountain.js';
export function loadMountain() { const g = (n) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(`public/mtn/${n}.bin`))); return new Mountain(decodeMountain({ height: g('height'), snow: g('snow'), rock: g('rock'), far: g('far'), props: g('props') }, JSON.parse(fs.readFileSync('public/mtn/meta.json')))); }
