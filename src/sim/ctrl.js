/** One tick of rider intent. Quantised so a recorded run is small and replays exactly. */
export function newCtrl() { return { steer: 0, load: 0, hold: 0, pop: 0, slide: 0, grab: 0 }; }
export function quantise(c) {
  c.steer = Math.round(c.steer * 100) / 100; c.load = Math.round(c.load * 50) / 50; c.pop = Math.round(c.pop * 7) / 7;
  return c;
}
/** 3 bytes per tick. */
export function pack(c, a, i) {
  a[i] = Math.round(c.steer * 100) + 128; a[i + 1] = Math.round(c.load * 50) + 64 | (c.hold ? 128 : 0);
  a[i + 2] = Math.round(c.pop * 7) | (c.slide + 1) << 3 | c.grab << 5;
}
export function unpack(a, i, c) {
  c.steer = (a[i] - 128) / 100; c.load = ((a[i + 1] & 127) - 64) / 50; c.hold = a[i + 1] >> 7; c.pop = (a[i + 2] & 7) / 7; c.slide = (a[i + 2] >> 3 & 3) - 1; c.grab = a[i + 2] >> 5;
  return c;
}
