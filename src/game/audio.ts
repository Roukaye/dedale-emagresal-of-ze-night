// 🔊 Moteur audio 100 % procédural (Web Audio) : ambiance d'horreur, musique, bruitages.
// Aucun fichier → aucun problème de droits, chargement instantané.

import type { Mood } from "./difficulty";

type Opt = { vol?: number; pan?: number };

/** Petit WAV muet (généré) pour l'astuce iOS du mode lecture. */
let silentUrl: string | null = null;
function silentWavUrl() {
  if (silentUrl) return silentUrl;
  const sr = 8000;
  const n = 800;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, "RIFF");
  v.setUint32(4, 36 + n * 2, true);
  w(8, "WAVE");
  w(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, "data");
  v.setUint32(40, n * 2, true);
  silentUrl = URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
  return silentUrl;
}

/** Un seul moteur audio pour toute la session (iOS limite les AudioContext). */
let shared: Audio | null = null;
export function getAudio() {
  shared ??= new Audio();
  return shared;
}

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
  private ambBus?: GainNode;
  private amb: AudioScheduledSourceNode[] = [];
  private ambOn = false;
  private mood: Mood = "fun";
  private nextStep = 0;
  private step = 0;
  private moanTimer = 30;
  private stingTimer = 60;
  private boxTimer = 4;
  private scrapeTimer = 18;
  private unlocked = false;
  private keepAlive?: HTMLAudioElement;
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
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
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

  // ───────────────────────── Déblocage audio (iPhone / Safari / Chrome mobile) ─────────────────────────
  /**
   * À appeler dans un geste utilisateur (toucher / clic / touche).
   * - reprend l'AudioContext (Safari le crée "suspended" ou "interrupted")
   * - joue un buffer muet (déblocage historique iOS)
   * - lance un <audio> muet en boucle : sur iPhone, ça fait passer la page en mode "lecture",
   *   donc le son du jeu sort même si le bouton silencieux est activé.
   */
  unlock() {
    try {
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = "playback";
    } catch {
      /* ignore */
    }
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
    if (!this.unlocked) {
      this.unlocked = true;
      const b = this.ctx.createBuffer(1, 1, 22050);
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.connect(this.ctx.destination);
      s.start(0);
      try {
        const el = document.createElement("audio");
        el.src = silentWavUrl();
        el.loop = true;
        el.setAttribute("playsinline", "");
        el.setAttribute("x-webkit-airplay", "deny");
        el.preload = "auto";
        void el.play().catch(() => {});
        this.keepAlive = el;
      } catch {
        /* ignore */
      }
    } else if (this.keepAlive?.paused) void this.keepAlive.play().catch(() => {});
  }

  /** Onglet caché → on suspend (batterie) ; visible → on reprend. */
  visibility(visible: boolean) {
    if (visible) {
      void this.ctx.resume().catch(() => {});
      if (this.keepAlive?.paused) void this.keepAlive.play().catch(() => {});
    } else void this.ctx.suspend().catch(() => {});
  }

  setMood(m: Mood) {
    this.mood = m;
    this.music.gain.setTargetAtTime(m === "horror" ? 0.4 : m === "tense" ? 0.34 : 0.3, this.t, 0.5);
    this.reverbSend.gain.value = m === "horror" ? 0.75 : m === "tense" ? 0.6 : 0.45;
  }

  // ───────────────────────── Ambiance continue ─────────────────────────
  private track<T extends AudioScheduledSourceNode>(n: T) {
    this.amb.push(n);
    return n;
  }

  stopAmbience() {
    const t = this.t;
    this.ambBus?.gain.setTargetAtTime(0, t, 0.15);
    const nodes = this.amb;
    this.amb = [];
    setTimeout(() => nodes.forEach((n) => { try { n.stop(); } catch { /* déjà arrêté */ } }), 600);
    this.growlGain = this.fireGain = this.creakGain = undefined;
    this.creakOsc = undefined;
    this.ambOn = false;
  }

  startAmbience() {
    if (this.ambOn) this.stopAmbience();
    this.ambOn = true;
    const t = this.t;
    const m = this.mood;
    this.ambBus = this.ctx.createGain();
    this.ambBus.gain.value = 1;
    this.ambBus.connect(this.music);
    this.nextStep = t + 0.3;
    this.step = 0;
    this.chordIdx = 0;
    this.whisperTimer = m === "horror" ? 10 : m === "tense" ? 25 : 1e9;
    this.moanTimer = m === "horror" ? 14 : m === "tense" ? 35 : 1e9;
    this.stingTimer = m === "horror" ? 45 : 1e9;
    this.boxTimer = 4;
    this.scrapeTimer = 18;

    // Drone grave (léger en Facile, dissonant en Difficile)
    const droneG = this.ctx.createGain();
    droneG.gain.value = 0;
    droneG.gain.linearRampToValueAtTime(m === "horror" ? 0.22 : m === "tense" ? 0.11 : 0.045, t + 4);
    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = "lowpass";
    this.droneFilter.frequency.value = m === "fun" ? 240 : 180;
    droneG.connect(this.droneFilter).connect(this.ambBus);
    const freqs = m === "horror" ? [41.2, 43.65, 61.7, 65.4, 92.5] : m === "tense" ? [41.2, 41.7, 61.7, 82.1] : [55, 82.4, 110];
    for (const f of freqs) {
      const o = this.track(this.ctx.createOscillator());
      o.type = m === "fun" ? "triangle" : "sawtooth";
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.value = f > 60 ? 0.35 : 0.6;
      o.connect(g).connect(droneG);
      o.start();
    }
    const lfo = this.track(this.ctx.createOscillator());
    lfo.frequency.value = m === "horror" ? 0.13 : 0.07;
    const lfoG = this.ctx.createGain();
    lfoG.gain.value = m === "horror" ? 140 : 90;
    lfo.connect(lfoG).connect(this.droneFilter.frequency);
    lfo.start();

    // Vent dans les couloirs
    const wind = this.ctx.createBiquadFilter();
    wind.type = "bandpass";
    wind.frequency.value = 400;
    wind.Q.value = 0.8;
    const windG = this.ctx.createGain();
    windG.gain.value = m === "horror" ? 0.09 : m === "tense" ? 0.05 : 0.025;
    const s = this.track(this.ctx.createBufferSource());
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.connect(wind).connect(windG).connect(this.ambBus);
    s.start();
    const wl = this.track(this.ctx.createOscillator());
    wl.frequency.value = 0.11;
    const wlg = this.ctx.createGain();
    wlg.gain.value = 260;
    wl.connect(wlg).connect(wind.frequency);
    wl.start();

    // Présence (fantôme / danger proche) : souffle grave piloté par la distance
    this.growlGain = this.ctx.createGain();
    this.growlGain.gain.value = 0;
    const gf = this.ctx.createBiquadFilter();
    gf.type = "lowpass";
    gf.frequency.value = 300;
    const go = this.track(this.ctx.createOscillator());
    go.type = "sawtooth";
    go.frequency.value = 55;
    const gl = this.track(this.ctx.createOscillator());
    gl.frequency.value = 5;
    const glg = this.ctx.createGain();
    glg.gain.value = 14;
    gl.connect(glg).connect(go.frequency);
    const gn = this.track(this.ctx.createBufferSource());
    gn.buffer = this.noiseBuf;
    gn.loop = true;
    const gnf = this.ctx.createBiquadFilter();
    gnf.type = "bandpass";
    gnf.frequency.value = 700;
    gnf.Q.value = 3;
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
    const fn = this.track(this.ctx.createBufferSource());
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
    this.creakOsc = this.track(this.ctx.createOscillator());
    this.creakOsc.type = "sawtooth";
    this.creakOsc.frequency.value = 110;
    const cm = this.track(this.ctx.createOscillator());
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
    if (!this.ambOn) return;
    const t = this.t;
    const m = this.mood;

    // ── Musique rythmée (Facile = synthwave laser game, Moyen = pulsation tendue) ──
    if (m !== "horror") {
      const bpm = (m === "fun" ? 108 : 94) * (s.lowTime ? 1.18 : 1);
      const eighth = 60 / bpm / 2;
      if (this.nextStep < t) this.nextStep = t + 0.05;
      while (this.nextStep < t + 0.25) {
        this.seqStep(this.step, this.nextStep, eighth);
        this.step++;
        this.nextStep += eighth;
      }
    } else {
      // ── Horreur : nappes dissonantes, boîte à musique désaccordée, cris lointains ──
      this.musicTimer -= dt;
      if (this.musicTimer <= 0) {
        this.musicTimer = 9;
        this.pad();
      }
      this.boxTimer -= dt;
      if (this.boxTimer <= 0) {
        this.boxTimer = 3 + Math.random() * 6;
        this.musicBox();
      }
      this.stingTimer -= dt;
      if (this.stingTimer <= 0) {
        this.stingTimer = 40 + Math.random() * 35;
        this.stinger(0.55);
      }
    }

    // Chuchotements / gémissements / raclements
    this.whisperTimer -= dt * (s.dark ? 1.6 : 1);
    if (this.whisperTimer <= 0) {
      this.whisperTimer = m === "horror" ? 12 + Math.random() * 14 : 32 + Math.random() * 20;
      this.whisper();
    }
    this.moanTimer -= dt;
    if (this.moanTimer <= 0) {
      this.moanTimer = m === "horror" ? 14 + Math.random() * 14 : 40 + Math.random() * 25;
      this.moan(m === "horror" ? 1 : 0.5);
    }
    if (m !== "fun") {
      this.scrapeTimer -= dt;
      if (this.scrapeTimer <= 0) {
        this.scrapeTimer = 16 + Math.random() * 20;
        this.scrape();
      }
    }

    // Battement de cœur : danger / fin du temps (permanent et lent en Difficile)
    const bpm = s.lowTime ? 130 : s.danger > 0.3 ? 70 + s.danger * 60 : m === "horror" ? 52 : 0;
    if (bpm > 0) {
      this.heartTimer -= dt;
      if (this.heartTimer <= 0) {
        this.heartTimer = 60 / bpm;
        this.heartbeat((m === "horror" && s.danger < 0.3 && !s.lowTime ? 0.35 : 0.5) + s.danger * 0.5);
      }
    }
    if (s.lowTime) {
      this.tickTimer -= dt;
      if (this.tickTimer <= 0) {
        this.tickTimer = 1;
        this.tick();
      }
    }
    this.growlGain?.gain.setTargetAtTime(s.monsterNear * 0.55, t, 0.2);
    this.fireGain?.gain.setTargetAtTime(s.fire * 0.6, t, 0.08);
    if (this.creakGain && this.creakOsc && this.creakFilter) {
      const c = Math.min(1, s.creak);
      this.creakGain.gain.setTargetAtTime(c * 0.28, t, 0.04);
      this.creakOsc.frequency.setTargetAtTime(70 + c * 120 + Math.random() * 25, t, 0.05);
      this.creakFilter.frequency.setTargetAtTime(600 + c * 1300, t, 0.05);
    }
    if (this.droneFilter) this.droneFilter.frequency.setTargetAtTime(s.lowTime ? 420 : m === "fun" ? 240 : 180, t, 1);
  }

  /** Un pas (croche) du séquenceur : batterie + basse + arpège + accords. */
  private seqStep(i: number, at: number, eighth: number) {
    const fun = this.mood === "fun";
    const bar = Math.floor(i / 8);
    const pos = i % 8;
    // progressions : Facile = la m · fa · do · sol (lumineux) ; Moyen = la m · fa · ré m · mi (tendu)
    const roots = fun ? [110, 87.31, 130.81, 98] : [110, 87.31, 73.42, 82.41];
    const thirds = fun ? [1.189, 1.26, 1.26, 1.26] : [1.189, 1.26, 1.189, 1.26];
    const root = roots[bar % 4];
    if (pos === 0) this.chordAt(root, thirds[bar % 4], at, eighth * 8);
    // batterie
    if (pos % 4 === 0) this.kick(at, fun ? 0.55 : 0.6);
    if (fun && pos % 2 === 1) this.hat(at, pos === 3 || pos === 7 ? 0.09 : 0.05);
    if (!fun && pos === 4 && bar % 2 === 1) this.hat(at, 0.06);
    if (fun && (pos === 4)) this.snare(at, 0.18);
    // basse
    if (fun ? pos % 2 === 0 : true) this.bass(pos === 0 || pos === 3 || pos === 6 ? root / 2 : root, at, eighth * (fun ? 1.6 : 0.9), fun ? 0.16 : 0.13);
    // arpège
    if (fun || bar % 2 === 1) {
      const steps = [1, thirds[bar % 4], 1.498, 2, 1.498, thirds[bar % 4], 2, 2.52];
      this.pluck(root * 2 * steps[pos], at, fun ? 0.032 : 0.024, fun ? 2200 : 1300);
    }
  }

  private chordAt(root: number, third: number, at: number, dur: number) {
    for (const mult of [2, 2 * third, 3]) {
      for (const det of [-6, 6]) {
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, at);
        g.gain.linearRampToValueAtTime(this.mood === "fun" ? 0.03 : 0.04, at + dur * 0.3);
        g.gain.linearRampToValueAtTime(0.0001, at + dur);
        const fl = this.ctx.createBiquadFilter();
        fl.type = "lowpass";
        fl.frequency.value = this.mood === "fun" ? 1400 : 800;
        g.connect(fl).connect(this.ambBus ?? this.music);
        const o = this.osc("sawtooth", root * mult, dur, g, at);
        o.detune.value = det;
      }
    }
  }

  private kick(at: number, v: number) {
    const g = this.ctx.createGain();
    g.connect(this.ambBus ?? this.music);
    this.env(g, v, 0.002, 0.32, at);
    const o = this.osc("sine", 150, 0.35, g, at);
    o.frequency.setValueAtTime(150, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.28);
  }

  private hat(at: number, v: number) {
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 7500;
    const g = this.ctx.createGain();
    this.env(g, v, 0.001, 0.05, at);
    f.connect(g).connect(this.ambBus ?? this.music);
    this.noise(0.08, f, at);
  }

  private snare(at: number, v: number) {
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1800;
    f.Q.value = 0.7;
    const g = this.ctx.createGain();
    this.env(g, v, 0.001, 0.16, at);
    f.connect(g).connect(this.ambBus ?? this.music);
    this.noise(0.2, f, at);
  }

  private bass(f: number, at: number, dur: number, v: number) {
    const g = this.ctx.createGain();
    this.env(g, v, 0.004, dur, at);
    const fl = this.ctx.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.setValueAtTime(900, at);
    fl.frequency.exponentialRampToValueAtTime(160, at + dur);
    g.connect(fl).connect(this.ambBus ?? this.music);
    this.osc("sawtooth", f, dur, g, at);
  }

  private pluck(f: number, at: number, v: number, cut: number) {
    const g = this.ctx.createGain();
    this.env(g, v, 0.004, 0.24, at);
    const fl = this.ctx.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.value = cut;
    g.connect(fl).connect(this.ambBus ?? this.music);
    this.osc("square", f, 0.3, g, at);
  }

  private pad() {
    // nappe dissonante (accords diminués qui glissent)
    const chords = [
      [110, 130.8, 155.6],
      [103.8, 123.5, 146.8],
      [98, 116.5, 138.6],
      [92.5, 110, 130.8],
    ];
    const ch = chords[this.chordIdx++ % chords.length];
    const t = this.t;
    for (const f of ch) {
      for (const det of [-9, 9]) {
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.05, t + 3);
        g.gain.linearRampToValueAtTime(0.0001, t + 9.5);
        const fl = this.ctx.createBiquadFilter();
        fl.type = "lowpass";
        fl.frequency.value = 600;
        g.connect(fl).connect(this.ambBus ?? this.music);
        const o = this.osc("triangle", f * 2, 9.5, g, t);
        o.detune.value = det;
        o.frequency.linearRampToValueAtTime(f * 2 * 0.985, t + 9.5);
      }
    }
  }

  /** Boîte à musique désaccordée (Difficile). */
  private musicBox() {
    const scale = [523.3, 554.4, 622.3, 698.5, 739.9, 830.6, 932.3, 1046.5];
    const t = this.t;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const at = t + i * 0.42;
      const f = scale[Math.floor(Math.random() * scale.length)] * (Math.random() < 0.5 ? 1 : 0.5);
      const g = this.ctx.createGain();
      this.env(g, 0.07, 0.003, 1.8, at);
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.random() * 1.6 - 0.8;
      g.connect(p).connect(this.ambBus ?? this.music);
      const o = this.osc("sine", f, 1.9, g, at);
      o.detune.value = (Math.random() - 0.5) * 60;
      const o2 = this.osc("sine", f * 3.01, 0.8, g, at);
      o2.detune.value = 8;
    }
  }

  /** Gémissement lointain (fantômes). */
  moan(v = 1) {
    const t = this.t;
    const g = this.out({ vol: 0.16 * v, pan: Math.random() * 2 - 1 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.8);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 700;
    f.Q.value = 4;
    f.connect(g);
    const base = 180 + Math.random() * 90;
    const o = this.osc("sawtooth", base, 3.2, f, t);
    o.frequency.linearRampToValueAtTime(base * 1.25, t + 1.2);
    o.frequency.linearRampToValueAtTime(base * 0.8, t + 3.1);
    const vib = this.ctx.createOscillator();
    vib.frequency.value = 5.5;
    const vg = this.ctx.createGain();
    vg.gain.value = 6;
    vib.connect(vg).connect(o.frequency);
    vib.start(t);
    vib.stop(t + 3.3);
  }

  /** Raclement métallique lointain (robots dans les murs). */
  scrape() {
    const t = this.t;
    const g = this.out({ vol: 0.12, pan: Math.random() * 2 - 1 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 18;
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(1500 + Math.random() * 800, t + 2);
    f.connect(g);
    this.noise(2.2, f, t);
  }

  /** Dalle électrique. */
  zap() {
    const t = this.t;
    const g = this.out({ vol: 0.4 });
    this.env(g, 1, 0.002, 0.5);
    for (let i = 0; i < 3; i++) {
      const o = this.osc("square", 60 + i * 37, 0.5, g, t);
      o.frequency.setValueAtTime(60 + i * 37, t);
      o.frequency.linearRampToValueAtTime(30, t + 0.5);
    }
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 3000;
    const ng = this.out({ vol: 0.3 });
    this.env(ng, 1, 0.001, 0.35);
    f.connect(ng);
    this.noise(0.4, f);
  }

  /** Fantôme chassé par la lampe : souffle qui s'envole. */
  ghostBanish() {
    const t = this.t;
    const g = this.out({ vol: 0.3 });
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    const o = this.osc("sine", 300, 1.4, g, t);
    o.frequency.exponentialRampToValueAtTime(1800, t + 1.3);
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(4000, t + 1.2);
    f.connect(g);
    this.noise(1.4, f, t);
    setTimeout(() => this.chime(true), 300);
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

  // ───── objets, pièges intelligents, serrures ─────
  /** Ramasser un objet : petit arpège montant. */
  pickup() {
    const t = this.t;
    [660, 990, 1320].forEach((f, i) => {
      const g = this.out({ vol: 0.16 });
      this.env(g, 1, 0.004, 0.25, t + i * 0.05);
      this.osc("triangle", f, 0.28, g, t + i * 0.05);
    });
  }
  /** Bip d'avertissement (piège qui s'arme, voyant de serrure). */
  warnBeep(f = 1400, v = 1, pan = 0) {
    const g = this.out({ vol: 0.22 * v, pan });
    this.env(g, 1, 0.002, 0.12);
    this.osc("square", f, 0.13, g);
  }
  /** Sifflement de gaz avant un jet de flammes. */
  hiss(v = 1, pan = 0) {
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 3500;
    const g = this.out({ vol: 0.22 * v, pan });
    g.gain.setValueAtTime(0.0001, this.t);
    g.gain.exponentialRampToValueAtTime(1, this.t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, this.t + 0.8);
    f.connect(g);
    this.noise(0.8, f);
  }
  /** Sirène d'alarme (fil laser franchi, serrure ratée en Difficile). */
  alarm() {
    const t = this.t;
    const g = this.out({ vol: 0.2 });
    g.gain.setValueAtTime(0.2, t);
    g.gain.linearRampToValueAtTime(0.0001, t + 1.6);
    const o = this.osc("sawtooth", 700, 1.6, g, t);
    for (let i = 0; i < 4; i++) {
      o.frequency.setValueAtTime(700, t + i * 0.4);
      o.frequency.linearRampToValueAtTime(1100, t + i * 0.4 + 0.2);
      o.frequency.linearRampToValueAtTime(700, t + i * 0.4 + 0.4);
    }
  }
  /** Impulsion électromagnétique. */
  emp() {
    const t = this.t;
    const g = this.out({ vol: 0.5 });
    this.env(g, 1, 0.005, 1.1);
    const o = this.osc("sawtooth", 1200, 1.1, g, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 1);
    const o2 = this.osc("square", 60, 0.6, g, t);
    o2.frequency.exponentialRampToValueAtTime(25, t + 0.6);
    this.zap();
  }
  /** Flash UV : éclat cristallin. */
  uvFlash() {
    const t = this.t;
    const g = this.out({ vol: 0.35 });
    this.env(g, 1, 0.003, 0.9);
    for (const f of [1568, 2093, 2637]) {
      const o = this.osc("sine", f, 0.9, g, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.9);
    }
    const f = this.ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = 5000;
    const ng = this.out({ vol: 0.25 });
    this.env(ng, 1, 0.002, 0.4);
    f.connect(ng);
    this.noise(0.4, f);
  }
  /** Bip du leurre (spatialisé). */
  decoyBeep(v = 1, pan = 0) {
    const g = this.out({ vol: 0.2 * v, pan });
    this.env(g, 1, 0.002, 0.09);
    this.osc("square", 2200, 0.1, g);
    const g2 = this.out({ vol: 0.12 * v, pan });
    this.env(g2, 1, 0.002, 0.09, this.t + 0.12);
    this.osc("square", 1650, 0.1, g2, this.t + 0.12);
  }
  /** Le robot charge son tir (avertissement lisible). */
  charge(pan = 0, v = 1) {
    const g = this.out({ vol: 0.12 * v, pan });
    this.env(g, 1, 0.3, 0.12);
    const o = this.osc("sine", 300, 0.45, g);
    o.frequency.exponentialRampToValueAtTime(1500, this.t + 0.42);
  }
  /** Serrure : réussite / échec. */
  lockOk() {
    this.latch();
    const g = this.out({ vol: 0.2 });
    this.env(g, 1, 0.003, 0.2);
    this.osc("triangle", 1320, 0.22, g);
  }
  lockFail() {
    const g = this.out({ vol: 0.25 });
    this.env(g, 1, 0.003, 0.35);
    this.osc("square", 150, 0.36, g);
    this.osc("square", 157, 0.36, g);
  }

  // ───── saut ─────
  /** Impulsion de saut : souffle court + frottement de tissu. */
  jump() {
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 900;
    f.Q.value = 0.8;
    const g = this.out({ vol: 0.18 });
    this.env(g, 1, 0.01, 0.16);
    f.connect(g);
    this.noise(0.18, f);
    const g2 = this.out({ vol: 0.1 });
    this.env(g2, 1, 0.005, 0.12);
    const o = this.osc("sine", 160, 0.14, g2);
    o.frequency.exponentialRampToValueAtTime(260, this.t + 0.12);
  }
  /** Réception : impact sourd proportionnel à la vitesse de chute. */
  land(v = 1) {
    const g = this.out({ vol: 0.45 * v });
    this.env(g, 1, 0.003, 0.2);
    const o = this.osc("sine", 110, 0.22, g);
    o.frequency.exponentialRampToValueAtTime(45, this.t + 0.18);
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 700;
    const g2 = this.out({ vol: 0.3 * v });
    this.env(g2, 1, 0.002, 0.12);
    f.connect(g2);
    this.noise(0.14, f);
  }
  /** Le plafond d'une porte arrête le saut. */
  bonk() {
    const g = this.out({ vol: 0.25 });
    this.env(g, 1, 0.002, 0.12);
    this.osc("triangle", 240, 0.13, g);
  }

  // ───── pièges mécaniques ─────
  /** Cliquetis de crémaillère (pics qui s'arment). */
  ratchet(v = 1, pan = 0, n = 4) {
    for (let i = 0; i < n; i++) {
      const f = this.ctx.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 2500;
      const g = this.out({ vol: 0.25 * v, pan });
      this.env(g, 1, 0.001, 0.035, this.t + i * 0.09);
      f.connect(g);
      this.noise(0.05, f, this.t + i * 0.09);
    }
  }
  /** Montée électrique (dalle qui se charge). */
  charging(v = 1, pan = 0, dur = 0.8) {
    const g = this.out({ vol: 0.12 * v, pan });
    g.gain.setValueAtTime(0.0001, this.t);
    g.gain.exponentialRampToValueAtTime(1, this.t + dur);
    g.gain.exponentialRampToValueAtTime(0.0001, this.t + dur + 0.05);
    const o = this.osc("sawtooth", 80, dur + 0.05, g);
    o.frequency.exponentialRampToValueAtTime(420, this.t + dur);
  }
  /** Grincement d'un mécanisme lourd (écraseur). */
  grind(v = 1, pan = 0, dur = 0.8) {
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 300;
    f.Q.value = 6;
    const g = this.out({ vol: 0.3 * v, pan });
    g.gain.setValueAtTime(0.0001, this.t);
    g.gain.exponentialRampToValueAtTime(1, this.t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, this.t + dur);
    f.connect(g);
    this.noise(dur, f);
    const o = this.osc("sawtooth", 45, dur, g);
    o.frequency.linearRampToValueAtTime(38, this.t + dur);
  }
  /** Explosion (mine de proximité). */
  boom(v = 1) {
    this.thud(1.4 * v);
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(2500, this.t);
    f.frequency.exponentialRampToValueAtTime(200, this.t + 0.9);
    const g = this.out({ vol: 0.7 * v });
    this.env(g, 1, 0.002, 1);
    f.connect(g);
    this.noise(1.1, f);
  }
  /** Bourdonnement de verrouillage (caméra-sentinelle). */
  lockOn(v = 1, pan = 0) {
    const g = this.out({ vol: 0.15 * v, pan });
    this.env(g, 1, 0.01, 0.25);
    this.osc("square", 880, 0.26, g);
    this.osc("square", 1320, 0.26, g);
  }

  dispose() {
    void this.ctx.close();
  }
}
