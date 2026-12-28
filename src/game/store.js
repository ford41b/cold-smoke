// Memory between sessions. Small things in localStorage, the mountain's marks in IndexedDB.
const KEY = 'coldsmoke.v1'; let dbp = null;
const db = () => dbp || (dbp = new Promise((ok, no) => { const r = indexedDB.open('coldsmoke', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
export const kv = {
  async get(k) { try { const d = await db(); return await new Promise((ok, no) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } catch { return undefined; } },
  async set(k, v) { try { const d = await db(); return await new Promise((ok) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(true); t.onerror = t.onabort = () => ok(false); }); } catch { return false; } },
};
export const small = { read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }, write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch { return false; } } };
const gz = async (u8, z) => { if (typeof CompressionStream === 'undefined') return u8; return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(z ? new CompressionStream('gzip') : new DecompressionStream('gzip'))).arrayBuffer()); };
/** Segments packed to 12 bytes: positions to 3 cm, shape to 1/255. */
export async function saveMarks(tracks, trk) {
  const n = tracks.n, b = tracks.buf, u = new Uint8Array(n * 12), d = new DataView(u.buffer), q = (v, s) => Math.max(0, Math.min(255, Math.round(v * s)));
  for (let k = 0; k < n; k++) { const i = (tracks.head - n + k + tracks.cap) % tracks.cap, o = i * 8, p = k * 12, x = Math.round((b[o] + 1024) * 32), z = Math.round(b[o + 1] * 21); d.setUint16(p, x); d.setUint16(p + 2, z); d.setInt8(p + 4, Math.max(-127, Math.min(127, Math.round((b[o + 2] - b[o]) * 28)))); d.setInt8(p + 5, Math.max(-127, Math.min(127, Math.round((b[o + 3] - b[o + 1]) * 28)))); u[p + 6] = q(b[o + 4], 100); u[p + 7] = q(b[o + 5], 180); u[p + 8] = q(b[o + 6], 255); d.setInt8(p + 9, Math.max(-127, Math.min(127, Math.round(b[o + 7] * 100)))); }
  const [a, t] = await Promise.all([gz(u, 1), gz(trk, 1)]); return kv.set('marks', { v: 1, n, a, t, z: typeof CompressionStream !== 'undefined' });
}
export async function loadMarks(tracks, trk) {
  const m = await kv.get('marks'); if (!m || m.v !== 1) return false; const [u, t] = m.z ? await Promise.all([gz(m.a, 0), gz(m.t, 0)]) : [m.a, m.t]; if (t.length === trk.length) trk.set(t); const d = new DataView(u.buffer, u.byteOffset), s = new Float32Array(8);
  for (let k = 0; k < m.n; k++) { const p = k * 12; s[0] = d.getUint16(p) / 32 - 1024; s[1] = d.getUint16(p + 2) / 21; s[2] = s[0] + d.getInt8(p + 4) / 28; s[3] = s[1] + d.getInt8(p + 5) / 28; s[4] = u[p + 6] / 100; s[5] = u[p + 7] / 180; s[6] = u[p + 8] / 255; s[7] = d.getInt8(p + 9) / 100; tracks.store(s, 0); } tracks.redrawFar = true; return true;
}
