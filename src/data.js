import { decodeMountain, Mountain } from './sim/mountain.js';
async function bin(url, on) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  let buf = new Uint8Array(await r.arrayBuffer()); on?.();
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  return buf;
}
export async function loadMountain(base, progress = () => {}) {
  const names = ['height', 'snow', 'rock', 'far', 'props']; let n = 0; const on = () => progress(++n / 6);
  const [meta, ...b] = await Promise.all([fetch(base + 'mtn/meta.json').then((r) => { on(); return r.json(); }), ...names.map((k) => bin(`${base}mtn/${k}.bin`, on))]);
  return new Mountain(decodeMountain(Object.fromEntries(names.map((k, i) => [k, b[i]])), meta));
}
