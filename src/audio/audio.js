// Everything you hear is made here, live, from the physics. No samples.
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), R = Math.random, dB = (d) => 10 ** (d / 20);
export class Audio {
  constructor(S) { this.S = S; this.ctx = null; this.ready = false; this.lvl = {}; this.nextBeat = 0; this.bar = 0; this.mflow = 0; this.quiet = 0; }
  /** Must be called from a touch. */
  unlock() {
    if (this.ctx) { if (this.ctx.state !== 'running' && !this.held) this.ctx.resume().catch(() => {}); return; } const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'ambient'; } catch { /* older Safari */ }
    const c = this.ctx = new C({ latencyHint: 'interactive' }); c.resume?.().catch(() => {}); this.build(c); this.ready = true;
  }
  noise(sec, kind) { const c = this.ctx, n = Math.floor(sec * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let p = 0, p1 = 0, p2 = 0, p3 = 0, m = 0; for (let i = 0; i < n; i++) { const w = R() * 2 - 1; if (kind === 'white') d[i] = w * .5; else if (kind === 'pink') { p1 = .99765 * p1 + w * .0990460; p2 = .963 * p2 + w * .2965164; p3 = .57 * p3 + w * 1.0526913; d[i] = (p1 + p2 + p3 + w * .1848) * .14; } else if (kind === 'brown') { p = (p + .02 * w) / 1.02; d[i] = p * 3.2; } else { m *= .9; if (R() < .004) m = (R() * 2 - 1) * (R() ** 2); d[i] = m * .9 + w * Math.abs(m) * .7; } } const f = Math.floor(.05 * c.sampleRate); for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[n - f + i] * (1 - k); } } return b; }
  build(c) {
    this.nb = { white: this.noise(3, 'white'), pink: this.noise(4, 'pink'), brown: this.noise(5, 'brown'), crackle: this.noise(3, 'crackle') };
    const G = (v = 0, to) => { const g = c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, F = (type, f, q, to) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }; this.G = G; this.F = F;
    // master: gentle glue so a phone speaker never crackles
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; lim.attack.value = .004; lim.release.value = .18; this.out = G(1.55); lim.connect(this.out); this.out.connect(c.destination); this.tap = c.createMediaStreamDestination ? c.createMediaStreamDestination() : null; if (this.tap) this.out.connect(this.tap);
    this.sfx = G(1, lim); this.world = F('lowpass', 19000, .4, this.sfx); this.music = G(0, lim);
    // the mountain answers: a short, dull, snowy reverb and a long one for music
    const ir = (s, k, lp) => { const n = Math.floor(s * c.sampleRate), b = c.createBuffer(2, n, c.sampleRate); for (let h = 0; h < 2; h++) { const d = b.getChannelData(h); let y = 0; for (let i = 0; i < n; i++) { const t = i / n; y += (R() * 2 - 1 - y) * (lp * (1 - t * .8)); d[i] = y * (1 - t) ** k; } } const v = c.createConvolver(); v.buffer = b; return v; };
    this.rev = ir(1.6, 3, .35); this.revS = G(.22); this.revS.connect(this.rev); this.rev.connect(this.sfx); this.mrev = ir(4.5, 2.2, .5); const mr = G(.75, this.music); this.mrev.connect(mr);
    const loop = (buf, rate = 1) => { const s = c.createBufferSource(); s.buffer = this.nb[buf]; s.loop = true; s.playbackRate.value = rate; s.start(0, R() * 2); return s; }, ch = this.ch = {};
    const lay = (name, buf, rate, ...fl) => { const g = G(0, this.world), p = c.createStereoPanner ? c.createStereoPanner() : null; let dst = g; if (p) { p.connect(g); dst = p; } const nodes = []; for (let i = fl.length; i--;) { const f = F(fl[i][0], fl[i][1], fl[i][2], dst); nodes.unshift(f); dst = f; } const s = loop(buf, rate); s.connect(dst); return (ch[name] = { g, p, s, f: nodes }); };
    lay('hiss', 'white', 1, ['bandpass', 3200, .7], ['highpass', 900, .5]);      // edge on groomed snow
    lay('body', 'pink', 1, ['bandpass', 420, .8]);                                // the low grind under it
    lay('hush', 'pink', .8, ['lowpass', 700, .4], ['highpass', 90, .3]);          // powder: almost nothing
    lay('fluff', 'white', .6, ['bandpass', 5200, .5]);                            // snow landing on snow
    lay('ice', 'white', 1.3, ['bandpass', 2600, 5], ['highpass', 1200, .7]); lay('ice2', 'white', 1, ['bandpass', 5100, 9]); // scrape, with two hard resonances
    lay('crust', 'crackle', 1, ['bandpass', 1500, .8]); lay('slush', 'pink', .55, ['bandpass', 640, 1.2]); lay('chat', 'brown', 2.2, ['bandpass', 150, 1.6]);
    lay('wind', 'pink', .7, ['bandpass', 420, .55]); lay('wind2', 'white', .8, ['bandpass', 1500, .8]); lay('amb', 'brown', .8, ['lowpass', 380, .4]); lay('rail', 'white', 1, ['bandpass', 1900, 14]); lay('rail2', 'pink', 1, ['bandpass', 520, 9]);
    lay('rumble', 'brown', .7, ['lowpass', 110, .7]); lay('roar', 'pink', .5, ['lowpass', 900, .3]); lay('hollow', 'brown', 1.4, ['bandpass', 95, 5]); lay('tree', 'pink', 1.2, ['bandpass', 900, .7]);
    ch.hiss.g.connect(this.revS); ch.roar.g.connect(this.revS);
    this.pads(c);
  }
  set(n, v, tau = .05) { const g = this.ch[n].g.gain, l = this.lvl[n] ?? 0; if (Math.abs(l - v) < .0004) return; this.lvl[n] = v; g.setTargetAtTime(v, this.ctx.currentTime, tau); }
  fq(n, f, i = 0, tau = .05) { this.ch[n].f[i].frequency.setTargetAtTime(f, this.ctx.currentTime, tau); }
  pan(n, x) { this.ch[n].p?.pan.setTargetAtTime(cl(x, -1, 1), this.ctx.currentTime, .06); }
  /** Every frame. v: what the rider is doing. */
  update(v, o) {
    if (!this.ready || this.ctx.state !== 'running') return; const c = this.ctx, on = this.S.sound ? 1 : 0; this.sfx.gain.setTargetAtTime(on * (o.mode === 'scrub' ? .25 : 1), c.currentTime, .05);
    const live = o.live, s = v.snow, sp = live ? v.speed : 0, k = cl(sp / 22, 0, 1.4), gnd = live && v.mode === 0 ? 1 : 0, air = live && v.mode === 1 ? 1 : 0, e = Math.min(1, Math.abs(v.edge) / 1.05), pr = cl(v.an / 14, 0, 2) * .5 + Math.abs(v.alat) / 18, sl = Math.max(v.slip, v.sliding), mv = cl(sp / 3), sd = v.edge > 0 ? .28 : -.28;
    const gr = s.groomed + s.tracked * .6, hi = gnd * mv * gr * (.05 + .55 * e * pr + .9 * sl) * (.25 + .75 * k); // edge angle opens it, slip roughens it
    this.set('hiss', hi * .42); this.fq('hiss', 1500 + 3600 * e * (.5 + .5 * k) + 900 * sl); this.pan('hiss', sd * e); this.set('body', gnd * mv * (gr * .5 + s.crust * .5 + s.ice * .3) * (.12 + .5 * pr * e + .6 * sl) * (.3 + .7 * k) * .55); this.fq('body', 240 + 260 * k + 160 * e);
    const pw = s.powder; this.set('hush', gnd * mv * pw * (.05 + .13 * k + .12 * e * pr) * .8); this.fq('hush', 340 + 520 * k * (.4 + .6 * e)); this.set('fluff', gnd * pw * mv * (.25 * e * pr + .5 * sl) * k * .055, .12); this.pan('fluff', -sd * 1.6);
    const ic = s.ice * gnd * mv; this.set('ice', ic * (.05 + .55 * e + .8 * sl) * (.4 + .6 * k) * .55); this.fq('ice', 1900 + 1700 * k + 500 * Math.sin(this.t = (this.t || 0) + o.dt * 9), 0, .02); this.set('ice2', ic * (.4 * e + sl) * .22);
    this.set('crust', gnd * mv * s.crust * (.4 + .6 * k) * (.6 + e) * .9); this.set('slush', gnd * mv * s.slush * (.18 + .5 * e * pr + .5 * sl) * (.4 + .6 * k) * 1.1); this.set('chat', gnd * mv * (s.tracked * .9 + s.crust * .35 + v.stress * .35 * (1 - pw)) * k * 1.3);
    // wind: rises with speed, falls away in the air, thins out when you are in flow
    const fl = live ? v.flow : 0, w = Math.pow(cl(sp / 30, 0, 1.3), 1.7) * (1 - .42 * fl) * (air ? .20 : 1) * (v.load > .5 && gnd ? .85 : 1), tau = air ? .16 : .10; this.set('wind', w * .62, tau); this.fq('wind', 260 + 620 * k * (1 - .35 * fl)); this.set('wind2', Math.pow(w, 1.5) * .20 * (1 - .5 * fl), tau); this.fq('wind2', 900 + 1500 * k);
    const hush = o.z === 3 ? .35 : o.z === 0 ? 1.5 : .8, gust = .7 + .3 * Math.sin(this.t * .11) * Math.sin(this.t * .043); this.set('amb', (o.mode === 'pause' ? .02 : .10) * hush * gust * (air ? .35 : 1) * (1 + 2.6 * (o.storm || 0)), .3); this.world.frequency.setTargetAtTime(air && v.airPred > 1 ? 2600 : 19000, c.currentTime, air ? .25 : .03);
    this.set('rail', live && v.mode === 3 ? .20 : 0, .015); this.set('rail2', live && v.mode === 3 ? .30 : 0, .015); this.fq('rail', 1500 + sp * 45);
    const nr = o.slab === 2 ? cl(1 - o.near / 130) : 0; this.set('rumble', nr * nr * 2.2 + (o.slab === 1 ? .5 : 0), .2); this.set('roar', nr * nr * .9, .2); this.set('hollow', gnd * mv * cl((o.hollow - .25) * 1.6) * .8, .1); this.set('tree', cl((o.trees || 0) / 9) * k * .16 * (.6 + .4 * Math.sin(this.t * 1.3)), .12);
    this.play(o, fl, live);
  }
  hit(buf, dur, type, f0, f1, q, vol, pan = 0, when = 0, rate = 1) { const c = this.ctx, t = c.currentTime + when, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb[buf]; s.playbackRate.value = rate; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0004, t + dur); s.connect(f); f.connect(g); let o = g; if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); o = p; } o.connect(this.sfx); o.connect(this.revS); s.start(t, R() * 2); s.stop(t + dur + .05); }
  tone(f0, f1, dur, vol, type = 'sine', when = 0, to = this.sfx) { const c = this.ctx, t = c.currentTime + when, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(18, f1), t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0004, t + dur); o.connect(g); g.connect(to); o.start(t); o.stop(t + dur + .05); }
  event(e, r) {
    if (!this.ready || !this.S.sound || this.ctx.state !== 'running') return; const s = r.snow, pw = s.powder;
    switch (e.type) {
      case 'land': { if (e.airT < .12) return; const k = cl(e.impact / 10, .08, 1.3); this.tone(150 - 50 * pw, 42, .16 + .14 * k, .75 * k); this.hit('pink', .22 + .35 * pw * k, 'lowpass', 1800 - 1100 * pw, 160, .5, .85 * k); if (pw < .5) this.hit('white', .12, 'bandpass', 2600, 1200, .8, .35 * k * (1 - pw)); else this.hit('white', .7, 'bandpass', 4200, 1800, .4, .07 * k, 0, .05); break; }
      case 'pop': this.hit('white', .09, 'bandpass', 900, 2600, 1.2, .16 + .05 * e.a); this.tone(210, 120, .07, .14); break;
      case 'carve': if (e.a > .3) this.hit('white', .16, 'bandpass', 2400, 5200, .8, .10 * e.a * (1 - pw * .7), R() - .5); break;
      case 'crust': this.hit('crackle', .22, 'bandpass', 1300, 500, .7, .9, 0, 0, .7); this.hit('pink', .1, 'bandpass', 700, 260, 1, .35); break;
      case 'rock': this.hit('white', .06, 'bandpass', 3400, 2400, 6, .35 * e.a, 0, 0, 1.4); this.tone(320 + R() * 200, 240, .05, .10, 'square'); break;
      case 'nearMiss': { const p = -Math.sign(e.b) * .8; this.hit('pink', .26, 'bandpass', 1500, 420, .9, cl(.62 - e.a * .16, .12, .6) * cl(r.speed / 18), p, 0, 1.2); break; }
      case 'bump': this.hit('pink', .3, 'bandpass', 900, 260, .8, .7); this.hit('crackle', .3, 'bandpass', 2200, 1200, .6, .6); break;
      case 'crash': this.tone(120, 34, .4, 1); this.hit('pink', .7, 'lowpass', 1400, 140, .4, 1); if (e.why === 'tree') { this.hit('crackle', .5, 'bandpass', 1500, 700, .7, 1.2); this.tone(170, 90, .12, .6, 'triangle'); } this.duck(); break;
      case 'tumble': this.hit('pink', .3, 'lowpass', 900, 160, .5, cl(e.a / 8, .1, .8)); this.tone(110, 45, .14, cl(e.a / 12, .05, .5)); break;
      case 'grab': this.hit('white', .05, 'bandpass', 1800, 1400, 2, .12); break;
      case 'grind': this.tone(620, 580, .3, .10, 'triangle'); this.tone(1240, 1190, .2, .06, 'triangle'); break;
      case 'whumpf': this.tone(74, 29, .9, 1.1 * e.a); this.tone(48, 24, 1.3, .8 * e.a); this.hit('brown', .8, 'lowpass', 240, 60, .7, 1.4 * e.a); this.hit('crackle', .9, 'highpass', 1800, 2600, .5, .35 * e.a, R() - .5, .06); break;
      case 'crack': this.hit('white', .10, 'highpass', 1200, 900, .7, 1.2); this.hit('white', .5, 'bandpass', 900, 200, .5, .8, 0, .02); this.tone(66, 22, 2.0, 1.4); this.hit('crackle', 1.6, 'highpass', 1500, 3000, .5, .8, 0, .05); this.duck(); break;
      case 'engulf': this.hit('pink', 2.2, 'lowpass', 900, 120, .4, 1.1); this.tone(60, 26, 1.6, 1); break;
    }
  }
  duck() { this.mflow = 0; this.quiet = 2.5; }
  scrub(on) { if (!this.ready) return; if (on) this.tone(420, 140, .25, .12, 'triangle'); else this.tone(180, 420, .18, .10, 'triangle'); }
  pause(on) { this.held = on; if (!this.ready) return; const g = this.out.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(on ? .0001 : .9, t, .08); clearTimeout(this.sus); if (on) this.sus = setTimeout(() => this.held && this.ctx.suspend().catch(() => {}), 450); else this.ctx.resume().catch(() => {}); }
  found() { if (!this.ready || !this.S.sound) return; [0, 7, 12, 16, 19].forEach((n, i) => { const f = 293.66 * 2 ** (n / 12); this.tone(f, f, 2.6, .055, 'sine', i * .13, this.mrevIn || this.sfx); this.tone(f * 2, f * 2, 1.4, .018, 'sine', i * .13); }); }
  swell(w) { this.boost = cl(w / 6, .2, 1); }
  begin() { this.quiet = 3; }

  // ---- music: a few slow voices that open as the riding does -----------------------------------
  pads(c) {
    const G = this.G; this.mrevIn = G(.8); this.mrevIn.connect(this.mrev); this.padF = this.F('lowpass', 500, .6); this.padG = G(0); this.padF.connect(this.padG); this.padG.connect(this.music); const pr = G(.6, this.mrevIn); this.padG.connect(pr);
    this.voices = Array.from({ length: 4 }, (_, i) => { const g = G(.22, this.padF), os = [-5, 4].map((d) => { const o = c.createOscillator(); o.type = i === 0 ? 'triangle' : 'sawtooth'; o.detune.value = d + i; o.connect(g); o.start(); return o; }); return { g, os }; });
    this.sub = c.createOscillator(); this.sub.type = 'sine'; this.subG = G(0, this.music); this.sub.connect(this.subG); this.sub.start(); this.chord(0, 0);
  }
  chord(i, t = 4) { const ch = [[50, 57, 62, 66], [47, 57, 62, 66], [43, 55, 62, 69], [45, 57, 61, 64], [50, 57, 64, 69], [52, 55, 62, 71]][i % 6]; this.cur = ch; const n = this.ctx.currentTime; ch.forEach((m, k) => { const f = 440 * 2 ** ((m - 69) / 12); for (const o of this.voices[k].os) o.frequency.setTargetAtTime(f, n, t ? .9 : .01); }); this.sub.frequency.setTargetAtTime(440 * 2 ** ((ch[0] - 12 - 69) / 12), n, .5); }
  play(o, flow, live) {
    const c = this.ctx, dt = o.dt; this.quiet = Math.max(0, this.quiet - dt); const want = live && !this.quiet ? flow : o.mode === 'menu' ? .22 : 0; this.mflow += (want - this.mflow) * cl(dt * (want > this.mflow ? .5 : 1.6)); this.boost = (this.boost || 0) * Math.exp(-dt * .7); const f = cl(this.mflow + this.boost * .35);
    const on = this.S.music && o.mode !== 'pause' ? 1 : 0, t = c.currentTime; this.music.gain.setTargetAtTime(on * (o.mode === 'scrub' ? .2 : 1), t, .15); this.padG.gain.setTargetAtTime(.02 + .13 * f, t, .6); this.padF.frequency.setTargetAtTime(260 + 2600 * f * f, t, .5); this.subG.gain.setTargetAtTime(.05 + .10 * f, t, .8);
    if (!on || t < this.nextBeat) return; const bpm = 74, beat = 60 / bpm / 2; if (this.nextBeat < t - 1) this.nextBeat = t; this.nextBeat = Math.max(this.nextBeat, t) + beat; const b = this.bar++; if (b % 32 === 0) this.chord([0, 2, 1, 3, 4, 5][(b / 32) % 6 | 0]);
    // sparse bells, more of them when it is going well; a heartbeat under a long good stretch
    const p = .08 + f * .62; if (R() < p * (b % 2 ? .45 : 1)) { const n = this.cur[1 + ((R() * 3) | 0)] + 12 * (1 + ((R() * 2) | 0)), fr = 440 * 2 ** ((n - 69) / 12); this.bell(fr, .035 + .05 * f, (R() - .5) * 1.2); } if (f > .45 && b % 8 === 0) this.tone(58, 40, .34, .22 * (f - .35), 'sine', 0, this.music); if (f > .7 && b % 8 === 5) this.tone(58, 42, .25, .14 * (f - .5), 'sine', 0, this.music); if (f > .6 && b % 2 === 1) this.shaker(.018 * f);
  }
  bell(f, v, pan) { const c = this.ctx, t = c.currentTime + .02, o = c.createOscillator(), m = c.createOscillator(), mg = c.createGain(), g = c.createGain(); o.frequency.value = f; m.frequency.value = f * 2.005; mg.gain.setValueAtTime(f * 1.3, t); mg.gain.exponentialRampToValueAtTime(f * .02, t + .7); m.connect(mg); mg.connect(o.frequency); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .012); g.gain.exponentialRampToValueAtTime(.0003, t + 2.4); o.connect(g); let d = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); d = p; } d.connect(this.music); d.connect(this.mrevIn); o.start(t); m.start(t); o.stop(t + 2.5); m.stop(t + 2.5); }
  shaker(v) { const c = this.ctx, t = c.currentTime + .02, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.nb.white; f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0002, t + .07); s.connect(f); f.connect(g); g.connect(this.music); s.start(t, R() * 2); s.stop(t + .1); }
}
