// 🔊 Moteur audio 100 % procédural (Web Audio) : ambiance d'horreur, musique, bruitages.
// Aucun fichier → aucun problème de droits, chargement instantané.

type Opt = { vol?: number; pan?: number };

export class Audio {
  ctx: AudioContext;
  master: GainNode;
  sfx: GainNode;
  music: GainNode;
  reverb: ConvolverNode;
  reverbSend: GainNode;
  private noiseBuf: AudioBuffer;
  private creakOsc?: OscillatorNode;
  private creakGain?: GainNode;
  private creakFilter?: BiquadFilterNode;
  private growlGain?: GainNode;
  private fireGain?: GainNode;
  private heartTimer = 0;
  private tickTimer = 0;
  private whisperTimer = 8;
  private musicTimer = 0;
  private chordIdx = 0;
  private droneFilter?: BiquadFilterNode;
  muted = false;

  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);

    this.reverb = this.ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.2, 2.6);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.55;
    this.reverbSend.connect(this.reverb).connect(this.master);

    this.sfx = this.ctx.createGain();
    this.sfx.gain.value = 1;
    this.sfx.connect(this.master);
    this.sfx.connect(this.reverbSend);

    this.music = this.ctx.createGain();
    this.music.gain.value = 0.32;
    this.music.connect(this.master);
    this.music.connect(this.reverbSend);

    this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  get t() {
    return this.ctx.currentTime;
  }

  resume() {
    if (this.ctx.state !== "running") void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.t, 0.1);
  }

  private impulse(sec: number, decay: number) {
    const len = this.ctx.sampleRate * sec;
    const b = this.ctx.createBuffer(2, len, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return b;
  }

  private out(o: Opt = {}) {
    const g = this.ctx.createGain();
    g.gain.value = o.vol ?? 1;
    if (o.pan) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, o.pan));
      g.connect(p).connect(this.sfx);
    } else g.connect(this.sfx);
    return g;
  }

  private noise(dur: number, dest: AudioNode, at = this.t) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.connect(dest);
    s.start(at, Math.random());
    s.stop(at + dur);
    return s;
  }

  private env(g: GainNode, peak: number, a: number, d: number, at = this.t) {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + a);
    g.gain.exponentialRampToValueAtTime(0.0001, at + a + d);
  }

  private osc(type: OscillatorType, f: number, dur: number, dest: AudioNode, at = this.t) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.connect(dest);
    o.start(at);
    o.stop(at + dur + 0.05);
    return o;
  }

  // ───────────────────────── Ambiance continue ─────────────────────────
  startAmbience() {
    const t = this.t;
    // Drone grave désaccordé
    const droneG = this.ctx.createGain();
    droneG.gain.value = 0;
    droneG.gain.linearRampToValueAtTime(0.12, t + 4);
    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = "lowpass";
    this.droneFilter.frequency.value = 180;
    droneG.connect(this.droneFilter).connect(this.music);
    for (const f of [41.2, 41.7, 61.7, 82.1]) {
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.value = f > 60 ? 0.35 : 0.6;
      o.connect(g).connect(droneG);
      o.start();
    }
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = 90;
    lfo.connect(lfoG).connect(this.droneFilter.frequency);
    lfo.start();

    // Vent dans les couloirs
    const wind = this.ctx.createBiquadFilter();
    wind.type = "bandpass";
    wind.frequency.value = 400;
    wind.Q.value = 0.8;
    const windG = this.ctx.createGain();
    windG.gain.value = 0.05;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.connect(wind).connect(windG).connect(this.music);
    s.start();
    const wl = this.ctx.createOscillator();
    wl.frequency.value = 0.11;
    const wlg = this.ctx.createGain();
    wlg.gain.value = 260;
    wl.connect(wlg).connect(wind.frequency);
    wl.start();

    // Grognement de monstre (volume piloté par la distance)
    this.growlGain = this.ctx.createGain();
    this.growlGain.gain.value = 0;
    const gf = this.ctx.createBiquadFilter();
    gf.type = "lowpass";
    gf.frequency.value = 300;
    const go = this.ctx.createOscillator();
    go.type = "sawtooth";
    go.frequency.value = 55;
    const gl = this.ctx.createOscillator();
    gl.frequency.value = 7;
    const glg = this.ctx.createGain();
    glg.gain.value = 18;
    gl.connect(glg).connect(go.frequency);
    const gn = this.ctx.createBufferSource();
    gn.buffer = this.noiseBuf;
    gn.loop = true;
    const gnf = this.ctx.createBiquadFilter();
    gnf.type = "bandpass";
    gnf.frequency.value = 220;
    gn.connect(gnf).connect(this.growlGain);
    go.connect(gf).connect(this.growlGain);
    this.growlGain.connect(this.sfx);
    go.start();
    gl.start();
    gn.start();

    // Feu (rugissement)
    this.fireGain = this.ctx.createGain();
    this.fireGain.gain.value = 0;
    const ff = this.ctx.createBiquadFilter();
    ff.type = "lowpass";
    ff.frequency.value = 900;
    const fn = this.ctx.createBufferSource();
    fn.buffer = this.noiseBuf;
    fn.loop = true;
    fn.connect(ff).connect(this.fireGain).connect(this.sfx);
    fn.start();

    // Grincement de porte continu (piloté par la vitesse angulaire)
    this.creakGain = this.ctx.createGain();
    this.creakGain.gain.value = 0;
    this.creakFilter = this.ctx.createBiquadFilter();
    this.creakFilter.type = "bandpass";
    this.creakFilter.Q.value = 9;
    this.creakFilter.frequency.value = 900;
    this.creakOsc = this.ctx.createOscillator();
    this.creakOsc.type = "sawtooth";
    this.creakOsc.frequency.value = 110;
    const cm = this.ctx.createOscillator();
    cm.type = "square";
    cm.frequency.value = 23;
    const cmg = this.ctx.createGain();
    cmg.gain.value = 40;
    cm.connect(cmg).connect(this.creakOsc.frequency);
    this.creakOsc.connect(this.creakFilter).connect(this.creakGain).connect(this.sfx);
    this.creakOsc.start();
    cm.start();
  }

  /** Appelé chaque frame. */
  update(dt: number, s: { lowTime: boolean; danger: number; monsterNear: number; fire: number; creak: number; dark: boolean }) {
    const t = this.t;
    // Musique : accords mineurs lents (pads) + notes de "boîte à musique" désaccordée
    this.musicTimer -= dt;
    if (this.musicTimer <= 0) {
      this.musicTimer = 7.5;
      this.pad();
    }
    if (Math.random() < dt * 0.22) this.musicBox();

    // Chuchotements
    this.whisperTimer -= dt;
    if (this.whisperTimer <= 0) {
      this.whisperTimer = 25 + Math.random() * 20 - (s.dark ? 8 : 0);
      this.whisper();
    }

    // Battement de cœur : plus rapide si danger / fin du temps
    const bpm = s.lowTime ? 130 : s.danger > 0.3 ? 70 + s.danger * 60 : 0;
    if (bpm > 0) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.heartTimer = 60 / bpm;
        this.heartbeat(0.5 + s.danger * 0.5);
      }
    }
    if (s.lowTime) {
      this.tickTimer -= dt;
      if (this.tickTimer <= 0) {
        this.tickTimer = 1;
        this.tick();
      }
    }
    this.growlGain?.gain.setTargetAtTime(s.monsterNear * 0.5, t, 0.2);
    this.fireGain?.gain.setTargetAtTime(s.fire * 0.6, t, 0.08);
    if (this.creakGain && this.creakOsc && this.creakFilter) {
      const c = Math.min(1, s.creak);
      this.creakGain.gain.setTargetAtTime(c * 0.28, t, 0.04);
      this.creakOsc.frequency.setTargetAtTime(70 + c * 120 + Math.random() * 25, t, 0.05);
      this.creakFilter.frequency.setTargetAtTime(600 + c * 1300, t, 0.05);
    }
    if (this.droneFilter) this.droneFilter.frequency.setTargetAtTime(s.lowTime ? 420 : 180, t, 1);
  }

  private pad() {
    // la mineur → fa → ré mineur → mi (cadence sombre)
    const chords = [
      [110, 130.8, 164.8],
      [87.3, 110, 130.8],
      [73.4, 87.3, 110],
      [82.4, 103.8, 123.5],
    ];
    const ch = chords[this.chordIdx++ % chords.length];
    const t = this.t;
    for (const f of ch) {
      for (const det of [-4, 4]) {
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.06, t + 2.5);
        g.gain.linearRampToValueAtTime(0.0001, t + 8);
        const fl = this.ctx.createBiquadFilter();
        fl.type = "lowpass";
        fl.frequency.value = 700;
        g.connect(fl).connect(this.music);
        const o = this.osc("triangle", f * 2, 8, g, t);
        o.detune.value = det;
      }
    }
  }

  /** Arpège synthwave (ambiance laser game) calé sur l'accord en cours. */
  private arp() {
    const roots = [220, 174.6, 146.8, 164.8];
    const r = roots[(this.chordIdx + 3) % 4];
    const steps = [1, 1.189, 1.498, 2, 1.498, 1.189];
    const t = this.t;
    steps.forEach((m, i) => {
      const g = this.ctx.createGain();
      this.env(g, 0.035, 0.005, 0.22, t + i * 0.16);
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 1800;
      g.connect(f).connect(this.music);
      this.osc("square", r * m * 2, 0.3, g, t + i * 0.16);
    });
  }

  private musicBox() {
    this.arp();
  }

  // ───── sons "fun" ─────
  boing() {
    const t = this.t;
    const g = this.out({ vol: 0.4 });
    this.env(g, 1, 0.005, 0.7);
    const o = this.osc("sine", 160, 0.7, g);
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.12);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.6);
    const v = this.ctx.createOscillator();
    v.frequency.value = 18;
    const vg = this.ctx.createGain();
    vg.gain.value = 40;
    v.connect(vg).connect(o.frequency);
    v.start(t);
    v.stop(t + 0.7);
  }

  /** "Sons surprenants" : un son aléatoire parmi plusieurs (klaxon, glissando, rire robotique…). */
  surprise() {
    const k = Math.floor(Math.random() * 4);
    const t = this.t;
    if (k === 0) {
      // klaxon
      const g = this.out({ vol: 0.3 });
      this.env(g, 1, 0.01, 0.5);
      this.osc("sawtooth", 370, 0.5, g);
      this.osc("sawtooth", 466, 0.5, g);
    } else if (k === 1) {
      // glissando montant
      const g = this.out({ vol: 0.3 });
      this.env(g, 1, 0.02, 0.9);
      const o = this.osc("triangle", 200, 0.9, g);
      o.frequency.exponentialRampToValueAtTime(1600, t + 0.85);
    } else if (k === 2) {
      // rire robotique
      for (let i = 0; i < 5; i++) {
        const g = this.out({ vol: 0.25 });
        this.env(g, 1, 0.005, 0.1, t + i * 0.13);
        this.osc("square", 300 - i * 25, 0.12, g, t + i * 0.13);
      }
    } else {
      this.boing();
      setTimeout(() => this.chime(true), 300);
    }
  }

  teleportIn() {
    const t = this.t;
    const g = this.out({ vol: 0.35 });
    this.env(g, 1, 0.05, 1.1);
    const o = this.osc("sawtooth", 1400, 1.1, g);
    o.frequency.exponentialRampToValueAtTime(120, t + 1);
    const o2 = this.osc("sine", 700, 1.1, g);
    o2.frequency.exponentialRampToValueAtTime(60, t + 1);
  }

  robotShot(pan = 0) {
    const t = this.t;
    const g = this.out({ vol: 0.22, pan });
    this.env(g, 1, 0.002, 0.18);
    const o = this.osc("square", 1200, 0.2, g);
    o.frequency.exponentialRampToValueAtTime(300, t + 0.18);
  }

  shieldHit() {
    const g = this.out({ vol: 0.35 });
    this.env(g, 1, 0.002, 0.4);
    this.osc("sine", 880, 0.4, g);
    this.osc("sine", 1320, 0.3, g);
  }

  fireWhoosh() {
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 600;
    const g = this.out({ vol: 0.5 });
    this.env(g, 1, 0.1, 0.8);
    f.connect(g);
    this.noise(1, f);
  }

  whisper() {
    const t = this.t;
    const g = this.out({ vol: 0.14, pan: Math.random() * 2 - 1 });
    const n = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const at = t + i * (0.12 + Math.random() * 0.15);
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1400 + Math.random() * 2600;
      f.Q.value = 6;
      const eg = this.ctx.createGain();
      this.env(eg, 0.9, 0.04, 0.12 + Math.random() * 0.1, at);
      f.connect(eg).connect(g);
      this.noise(0.4, f, at);
    }
  }

  // ───────────────────────── Bruitages ─────────────────────────
  footstep(run: boolean) {
    const g = this.out({ vol: run ? 0.32 : 0.2, pan: (Math.random() - 0.5) * 0.3 });
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 500 + Math.random() * 300;
    const eg = this.ctx.createGain();
    this.env(eg, 1, 0.005, 0.12);
    f.connect(eg).connect(g);
    this.noise(0.2, f);
    const o = this.ctx.createGain();
    this.env(o, 0.6, 0.003, 0.08);
    o.connect(g);
    this.osc("sine", 70 + Math.random() * 20, 0.1, o);
  }

  heartbeat(v = 1) {
    const t = this.t;
    for (const [dt, a] of [
      [0, 1],
      [0.18, 0.7],
    ] as const) {
      const g = this.out({ vol: 0.75 * v * a });
      this.env(g, 1, 0.01, 0.18, t + dt);
      const o = this.osc("sine", 55, 0.25, g, t + dt);
      o.frequency.setValueAtTime(70, t + dt);
      o.frequency.exponentialRampToValueAtTime(38, t + dt + 0.18);
    }
  }

  tick() {
    const g = this.out({ vol: 0.25 });
    this.env(g, 1, 0.001, 0.05);
    this.osc("square", 1800, 0.06, g);
  }

  latch() {
    const g = this.out({ vol: 0.5 });
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 1500;
    this.env(g, 1, 0.001, 0.07);
    f.connect(g);
    this.noise(0.1, f);
    const g2 = this.out({ vol: 0.3 });
    this.env(g2, 1, 0.001, 0.15);
    this.osc("square", 320, 0.15, g2);
  }

  thud(v = 1) {
    const g = this.out({ vol: 0.7 * v });
    this.env(g, 1, 0.005, 0.5);
    const o = this.osc("sine", 90, 0.5, g);
    o.frequency.exponentialRampToValueAtTime(35, this.t + 0.4);
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 400;
    const g2 = this.out({ vol: 0.5 * v });
    this.env(g2, 1, 0.003, 0.3);
    f.connect(g2);
    this.noise(0.35, f);
  }

  /** Stinger d'horreur : cluster dissonant + souffle. */
  stinger(v = 1) {
    const t = this.t;
    const g = this.out({ vol: 0.42 * v });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    for (const f of [233, 247, 349, 370, 494, 523]) {
      const o = this.osc("sawtooth", f, 2.6, g, t);
      o.frequency.linearRampToValueAtTime(f * 0.94, t + 2.5);
    }
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 2000;
    const ng = this.out({ vol: 0.25 * v });
    this.env(ng, 1, 0.02, 1.5);
    f.connect(ng);
    this.noise(1.6, f);
  }

  scream() {
    const t = this.t;
    const g = this.out({ vol: 0.38 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    for (const base of [620, 930, 1240]) {
      const o = this.osc("sawtooth", base, 1.4, g, t);
      o.frequency.linearRampToValueAtTime(base * 1.5, t + 0.3);
      o.frequency.linearRampToValueAtTime(base * 0.7, t + 1.3);
      const v = this.ctx.createOscillator();
      v.frequency.value = 11;
      const vg = this.ctx.createGain();
      vg.gain.value = base * 0.06;
      v.connect(vg).connect(o.frequency);
      v.start(t);
      v.stop(t + 1.5);
    }
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2500;
    f.connect(g);
    this.noise(1.4, f);
  }

  laser() {
    const t = this.t;
    const g = this.out({ vol: 0.35 });
    this.env(g, 1, 0.003, 0.25);
    const o = this.osc("sawtooth", 1800, 0.26, g);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.25);
    const o2 = this.osc("square", 2400, 0.12, g);
    o2.frequency.exponentialRampToValueAtTime(600, t + 0.12);
  }

  wallBreak() {
    this.thud(1.3);
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1200;
    const g = this.out({ vol: 0.6 });
    this.env(g, 1, 0.003, 0.9);
    f.connect(g);
    this.noise(1, f);
    for (let i = 0; i < 8; i++) {
      const gg = this.out({ vol: 0.15, pan: Math.random() * 2 - 1 });
      const at = this.t + 0.1 + Math.random() * 0.8;
      this.env(gg, 1, 0.001, 0.06, at);
      const ff = this.ctx.createBiquadFilter();
      ff.type = "highpass";
      ff.frequency.value = 2500;
      ff.connect(gg);
      this.noise(0.1, ff, at);
    }
  }

  ricochet() {
    const g = this.out({ vol: 0.3 });
    this.env(g, 1, 0.002, 0.3);
    const o = this.osc("sine", 3200, 0.3, g);
    o.frequency.exponentialRampToValueAtTime(900, this.t + 0.3);
  }

  spikes() {
    const t = this.t;
    for (let i = 0; i < 3; i++) {
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 4000 + i * 900;
      f.Q.value = 12;
      const g = this.out({ vol: 0.6 });
      this.env(g, 1, 0.002, 0.45, t + i * 0.03);
      f.connect(g);
      this.noise(0.5, f, t + i * 0.03);
    }
    this.thud(0.8);
  }

  portal() {
    const t = this.t;
    const g = this.out({ vol: 0.4 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    for (const d of [0, 7, -9]) {
      const o = this.osc("sawtooth", 80, 2.4, g, t);
      o.detune.value = d * 10;
      o.frequency.exponentialRampToValueAtTime(900, t + 2.2);
    }
  }

  chime(major = true) {
    const t = this.t;
    const notes = major ? [523.3, 659.3, 784, 1046.5] : [440, 523.3, 622.3];
    notes.forEach((f, i) => {
      const g = this.out({ vol: 0.18 });
      this.env(g, 1, 0.005, 1.4, t + i * 0.09);
      this.osc("sine", f, 1.5, g, t + i * 0.09);
    });
  }

  hurt() {
    this.thud(0.9);
    const g = this.out({ vol: 0.35 });
    this.env(g, 1, 0.01, 0.35);
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 900;
    f.connect(g);
    const o = this.osc("sawtooth", 160, 0.35, f);
    o.frequency.exponentialRampToValueAtTime(90, this.t + 0.3);
  }

  click() {
    const g = this.out({ vol: 0.25 });
    this.env(g, 1, 0.001, 0.03);
    this.osc("square", 2600, 0.04, g);
  }

  buzz(dur = 1.2) {
    const g = this.out({ vol: 0.12 });
    g.gain.setValueAtTime(0.12, this.t);
    g.gain.linearRampToValueAtTime(0.0001, this.t + dur);
    this.osc("sawtooth", 50, dur, g);
    this.osc("sawtooth", 100, dur, g);
  }

  powerDown() {
    const t = this.t;
    const g = this.out({ vol: 0.4 });
    this.env(g, 1, 0.01, 1.6);
    const o = this.osc("sawtooth", 400, 1.6, g);
    o.frequency.exponentialRampToValueAtTime(30, t + 1.5);
  }

  win() {
    this.chime(true);
    setTimeout(() => this.chime(true), 400);
  }

  death() {
    this.stinger(1.2);
    this.thud(1.5);
  }

  dispose() {
    void this.ctx.close();
  }
}
