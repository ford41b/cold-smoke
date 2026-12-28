// One thumb. Position gives edge and crouch, speed of the finger gives pop and slides.
import { newCtrl, quantise } from '../sim/ctrl.js';
const cl = (x, a, b) => Math.max(a, Math.min(b, x));
export class Input {
  constructor(el, S) {
    this.S = S; this.el = el; this.id = null; this.x = this.y = 0; this.ox = this.oy = 0; this.vx = this.vy = 0; this.c = newCtrl(); this.pop = 0; this.slide = 0; this.tilt = null; this.tilt0 = null; this.enabled = false; this.airX = null; this.keys = {}; this.second = null; this.onScrub = null; this.onTap = null; this.onTap2 = null; this.onTouch = null; this.gesture = 'ride'; this.scrub = null; this.downT = 0; this.used = { steer: 0, load: 0, pop: 0, hold: 0 };
    const o = { passive: false }; el.addEventListener('touchstart', (e) => this.start(e), o); el.addEventListener('touchmove', (e) => this.move(e), o); el.addEventListener('touchend', (e) => this.end(e), o); el.addEventListener('touchcancel', (e) => this.end(e, true), o);
    el.addEventListener('mousedown', (e) => this.start({ changedTouches: [{ identifier: 'm', clientX: e.clientX, clientY: e.clientY }], preventDefault() { e.preventDefault(); } })); addEventListener('mousemove', (e) => this.id === 'm' && this.move({ changedTouches: [{ identifier: 'm', clientX: e.clientX, clientY: e.clientY }], preventDefault() {} })); addEventListener('mouseup', () => this.id === 'm' && this.end({ changedTouches: [{ identifier: 'm' }], preventDefault() {} }));
    addEventListener('keydown', (e) => { if (!e.repeat) this.keys[e.code] = 1; }); addEventListener('keyup', (e) => { if ((e.code === 'Space' || e.code === 'ArrowUp') && this.enabled) this.pop = 1; delete this.keys[e.code]; }); addEventListener('blur', () => this.release());
  }
  /** Finger travel, in CSS px, that means full lean. */
  get R() { return cl(Math.min(innerWidth, innerHeight) * 0.235, 64, 120) / this.S.sens; }
  start(e) {
    if (!this.enabled) return; const now = e.timeStamp || performance.now(); if (e.cancelable !== false) e.preventDefault(); this.onTouch?.();
    if (e.touches) { const live = new Set([...e.touches].map((t) => t.identifier)); if (this.id !== null && !live.has(this.id)) this.release(); if (this.second !== null && !live.has(this.second)) { if (this.arm) this.onScrub('end'); this.second = null; this.arm = false; } } // a lost touch end must not jam the controls
    for (const t of e.changedTouches) {
      if (this.id === null) { this.id = t.identifier; this.x = this.ox = t.clientX; this.y = this.oy = t.clientY; this.vx = this.vy = 0; this.pt = now; this.downT = this.pt; this.slide = 0; this.airX = null; this.fresh = true; }
      else if (this.second === null && this.onScrub) { this.second = t.identifier; this.sx = t.clientX; this.t2 = now; this.scrub = 0; this.arm = false; }
    }
  }
  move(e) {
    if (!this.enabled) return; if (e.cancelable !== false) e.preventDefault(); for (const t of e.changedTouches) {
      if (t.identifier === this.second) { const d = this.sx - t.clientX; if (!this.arm && d > 26) { this.arm = true; this.onScrub('start'); } if (this.arm) this.onScrub('move', (d - 26) / innerWidth); continue; }
      if (t.identifier !== this.id) continue; if (this.gesture === 'crash') { const d = this.ox - t.clientX; if (!this.arm1 && d > 18) { this.arm1 = true; this.onScrub('start'); } if (this.arm1) this.onScrub('move', (d - 18) / innerWidth); continue; }
      const n = e.timeStamp || performance.now(), dt = Math.min(34, Math.max(4, n - this.pt)) / 1000 /* a resting finger sends nothing, so the gap is not travel time */, dx = t.clientX - this.x, dy = t.clientY - this.y; this.pt = n; const k = Math.min(1, dt * 38); this.vx += (dx / dt - this.vx) * k; this.vy += (dy / dt - this.vy) * k; this.x = t.clientX; this.y = t.clientY; const R = this.R;
      // the origin trails a finger that goes past full lean, so coming back is instant
      const lx = this.slide ? R * 2.1 : R * 1.5; if (this.x - this.ox > lx) this.ox = this.x - lx; if (this.ox - this.x > lx) this.ox = this.x + lx; const ly = R * 1.15; if (this.y - this.oy > ly) this.oy = this.y - ly; if (this.oy - this.y > R * 0.7) this.oy = this.y + R * 0.7;
      const fast = R * 7.5; if (this.vy < -fast && this.oy + R * 0.9 > this.y && Math.abs(this.vy) > Math.abs(this.vx) * 1.15 && !this.popped) { this.pop = cl(0.45 + (-this.vy / fast - 1) * 0.5, 0.45, 1); this.popped = true; this.oy = this.y; this.used.pop++; }
      if (this.vy > -fast * 0.3) this.popped = false;
      const sx = (this.x - this.ox) / R; if (!this.slide && Math.abs(this.vx) > R * 8.5 && Math.abs(sx) > 1.05 && Math.abs(this.vx) > Math.abs(this.vy) * 1.4 && Math.sign(this.vx) === Math.sign(sx)) this.slide = Math.sign(sx);
      if (this.slide && sx * this.slide < 0.62) this.slide = 0;
    }
  }
  end(e, cancel) { if (e.cancelable && !cancel) e.preventDefault(); if (this.S.tilt && !this.tiltOn && !cancel) this.askTilt(); for (const t of e.changedTouches) { if (t.identifier === this.second) { this.second = null; if (this.arm) this.onScrub('end'); else if (!cancel && (e.timeStamp || performance.now()) - this.t2 < 320) this.onTap2?.(); this.arm = false; } else if (t.identifier === this.id) { this.id = null; if (this.gesture === 'crash') { if (this.arm1) this.onScrub('end'); else if (!cancel) this.onTap?.(); this.arm1 = false; } this.slide = 0; this.popped = false; if (cancel) this.pop = 0; } } }
  release() { if (this.arm1) { this.arm1 = false; this.onScrub?.('end'); } this.id = null; this.slide = 0; this.pop = 0; if (this.second !== null && this.arm) this.onScrub?.('end'); this.second = null; this.keys = {}; }
  async askTilt() { try { const D = globalThis.DeviceOrientationEvent; if (!D) return false; if (D.requestPermission && (await D.requestPermission()) !== 'granted') return false; if (!this.tiltOn) { this.tiltOn = true; addEventListener('deviceorientation', (e) => { const a = (screen.orientation?.angle ?? globalThis.orientation ?? 0); this.tilt = a === 90 ? e.beta : a === 270 || a === -90 ? -e.beta : e.gamma; }); } return true; } catch { return false; } }
  get down() { return this.id !== null; }
  /** Treat a finger that is already resting on the glass as a fresh start. */
  rebase() { if (this.id !== null) { this.ox = this.x; this.oy = this.y; this.slide = 0; this.popped = false; } this.pop = 0; this.airX = null; }
  /** Read intent for the next 120 Hz tick. air: rider is flying. */
  read(air) {
    const c = this.c, k = this.keys, R = this.R; c.pop = this.pop; this.pop = 0; const on = this.id !== null; let s = 0, l = 0, h = on ? 1 : 0, sl = this.slide;
    if (on) { s = (this.x - this.ox) / R; l = (this.y - this.oy) / (R * 0.85); s = Math.abs(s) < 0.03 ? 0 : s; l = l > 0 ? Math.max(0, l - 0.12) * 1.15 : Math.min(0, l + 0.18) * 1.3; }
    if (air) { if (this.airX === null) { this.airX = this.x; this.airY = this.y; c.grab = 0; } if (on) { const gx = this.x - this.airX, gy = this.y - this.airY; if (Math.hypot(gx, gy) > R * 0.4) c.grab = Math.abs(gx) > Math.abs(gy) ? (gx > 0 ? 1 : 2) : gy < 0 ? 3 : 4; } }
    else if (this.airX !== null) { this.airX = null; c.grab = 0; if (on) { this.ox = this.x; this.oy = this.y; s = l = 0; this.slide = sl = 0; } }
    if (this.S.tilt && this.tilt !== null) { if (this.tilt0 === null) this.tilt0 = this.tilt; s = cl((this.tilt - this.tilt0) / (24 / this.S.sens), -1.3, 1.3); }
    if (k.ArrowLeft || k.KeyA) this.ks = Math.max(-1, (this.ks || 0) - 0.03); else if (k.ArrowRight || k.KeyD) this.ks = Math.min(1, (this.ks || 0) + 0.03); else this.ks = (this.ks || 0) * 0.92; if (Math.abs(this.ks) > 0.01) s = this.ks; if (k.ArrowDown || k.KeyS || k.Space) l = 1; if (k.ShiftLeft) { sl = this.ks < 0 ? -1 : 1; } if (k.KeyG || k.ArrowDown && air) h = 1;
    c.steer = cl(s, -1.2, 1.2); c.load = cl(l, -1, 1); c.hold = h; c.slide = sl; if (Math.abs(s) > 0.3) this.used.steer++; if (l > 0.5) this.used.load++; if (air && h) this.used.hold++;
    return quantise(c);
  }
}
