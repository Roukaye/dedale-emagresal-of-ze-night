// ⚠️ Pièges de la partie (placés par la graine — voir encounters.ts). Tous héritent de `Trap` (trapbase.ts) :
// machine à états IDLE → WARNING → ACTIVE → COOLDOWN → RESETTING, dégâts uniquement via `strike()`.
//
//  • Pics rétractables  : cycliques (vague) ou à pression. Saute par-dessus quand ils sortent, ou passe entre deux.
//  • Grille laser       : faisceaux bas (on saute) ou à hauteur de taille (on attend la coupure). IEM / kit.
//  • Sol électrifié     : 3×3 dalles, motif (damier, balayage, couloirs) — il reste toujours une dalle sûre.
//  • Bouche de feu      : murale ou au sol ; s'énerve (rythme plus rapide) quand on la frôle.
//  • Écraseur           : bloc du plafond. Tremble + grince avant de tomber. Ni kit ni IEM : le timing seul.
//  • Mine de proximité  : bip qui accélère puis explosion. Cours ! Se tire au laser, un leurre la déclenche.
//  • Laser rotatif      : pilier dont le faisceau balaie le carrefour (bas = on saute, taille = on attend).
//  • Fausse dalle       : fissures discrètes au sol ; un clic, puis ça jaillit. Réveille les pièges reliés.
//  • Caméra-sentinelle  : cône qui balaie ; verrouillage (bip) puis tir + alarme. IEM / UV / un tir la neutralisent.
//  • Fil laser          : pas de dégâts, mais alarme (attire les robots). Saute par-dessus ou passe pendant la coupure.
import * as THREE from "three";
import { TILE, WALL_H } from "./level";
import type { TrapSpec } from "./run";
import type { Robot } from "./robots";
import { Bolt } from "./robots";
import { Burst, FireJet, Shockwave, spikeGeo, spikeMat } from "./traps";
import { Trap, TrapEnv, TrapState, darkMetal, hazardTexture, metalMat } from "./trapbase";

spikeGeo.userData.shared = true;
spikeMat.userData.shared = true;

const R = 0.3; // rayon du joueur
const near = (env: TrapEnv, p: THREE.Vector3, d = 18) => env.player.distanceTo(p) < d;
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);

function glowMat(color: number, intensity = 0.3) {
  return new THREE.MeshStandardMaterial({ color: 0x111111, emissive: color, emissiveIntensity: intensity, roughness: 0.6, metalness: 0.4 });
}
function beamMat(color: number) {
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  m.color.multiplyScalar(3);
  return m;
}

let grateTex: THREE.CanvasTexture | null = null;
function grateTexture() {
  if (grateTex) return grateTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.drawImage(hazardTexture().image as HTMLCanvasElement, 0, 0, 128, 128);
  g.fillStyle = "#15171c";
  g.fillRect(10, 10, 108, 108);
  g.strokeStyle = "#3a3f4a";
  g.lineWidth = 3;
  for (let k = 20; k < 112; k += 15) {
    g.beginPath();
    g.moveTo(k, 12);
    g.lineTo(k, 116);
    g.moveTo(12, k);
    g.lineTo(116, k);
    g.stroke();
  }
  g.fillStyle = "#000";
  for (let y = 27; y < 110; y += 15) for (let x = 27; x < 110; x += 15) g.fillRect(x - 2, y - 2, 4, 4);
  grateTex = new THREE.CanvasTexture(c);
  grateTex.colorSpace = THREE.SRGBColorSpace;
  return grateTex;
}

let crackTex: THREE.CanvasTexture | null = null;
/** Fissures discrètes (indice de la fausse dalle). */
function crackTexture() {
  if (crackTex) return crackTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = "rgba(0,0,0,0.85)";
  g.lineWidth = 1.6;
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // contour de la dalle (joint un peu trop marqué) + éclats
  g.strokeRect(6, 6, 116, 116);
  for (let k = 0; k < 5; k++) {
    g.beginPath();
    let x = 64 + (r() - 0.5) * 30;
    let y = 64 + (r() - 0.5) * 30;
    g.moveTo(x, y);
    for (let i = 0; i < 6; i++) {
      x += (r() - 0.5) * 40;
      y += (r() - 0.5) * 40;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  crackTex = new THREE.CanvasTexture(c);
  return crackTex;
}

/** Instances de pics sur un rectangle (le long × en travers). */
function spikeField(nA: number, nC: number, lenA: number, lenC: number, along: THREE.Vector3) {
  const mesh = new THREE.InstancedMesh(spikeGeo, spikeMat, nA * nC);
  mesh.castShadow = true;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < nA; i++)
    for (let j = 0; j < nC; j++) {
      const a = -lenA / 2 + ((i + 0.5) * lenA) / nA;
      const c = -lenC / 2 + ((j + 0.5) * lenC) / nC;
      pts.push(along.x ? new THREE.Vector3(a, 0, c) : new THREE.Vector3(c, 0, a));
    }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const set = (h: number) => {
    for (let i = 0; i < pts.length; i++) {
      const k = h * (0.75 + ((i * 7) % 5) / 16) * 0.62;
      m.compose(p.copy(pts[i]).setY(0.45 * k - 0.04), q, s.set(1, Math.max(0.001, k), 1));
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = h > 0.01;
  };
  set(0);
  return { mesh, set };
}

/** Durée d'attente avant le prochain cycle (piège cyclique). */
function idleTime(spec: TrapSpec, used: number) {
  return Math.max(0.6, spec.period - used);
}

// ═════════════════════════ Pics rétractables ═════════════════════════
class SpikeTrap extends Trap {
  readonly name: string;
  readonly tip: string;
  private field: ReturnType<typeof spikeField>;
  private plate: THREE.MeshStandardMaterial;
  private h = 0;
  private wait: number;
  private pressure: boolean;
  private robotsHit = new Set<Robot>();
  private static HALF = 0.6;

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.kit = true;
    this.pressure = spec.variant === 1;
    this.name = this.pressure ? "Plaque à pics" : "Pics rétractables";
    this.tip = this.pressure ? "Ne t'arrête pas dessus : elle s'arme sous tes pieds. Cours ou saute." : "Ils sortent en rythme : passe entre deux, ou saute par-dessus.";
    this.plate = glowMat(0xff6a10, 0.25);
    this.plate.map = grateTexture();
    this.plate.emissiveMap = grateTexture();
    this.plate.color.set(0xffffff);
    const geo = spec.axis === "x" ? new THREE.PlaneGeometry(SpikeTrap.HALF * 2, TILE - 0.1) : new THREE.PlaneGeometry(TILE - 0.1, SpikeTrap.HALF * 2);
    const plate = new THREE.Mesh(geo, this.plate);
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = 0.012;
    plate.receiveShadow = true;
    this.field = spikeField(3, 8, SpikeTrap.HALF * 2 - 0.2, TILE - 0.4, this.along);
    this.group.add(plate, this.field.mesh);
    this.wait = spec.phase;
  }

  private triggered(env: TrapEnv) {
    if (this.inStrip(env.player, SpikeTrap.HALF + 0.1) && env.onFloor) return true;
    if (env.decoys.some((d) => this.inStrip(d, SpikeTrap.HALF + 0.2))) return true;
    return env.robots.some((r) => !r.dead && this.inStrip(r.pos, SpikeTrap.HALF));
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning" && near(env, this.pos)) env.sound("ratchet", this.pos);
    if (s === "active") {
      this.robotsHit.clear();
      if (near(env, this.pos)) env.sound("spikes", this.pos);
      this.fireLinks(env);
    }
  }

  protected tick(_dt: number, env: TrapEnv) {
    const w = (this.pressure ? 0.55 : 0.75) * this.td.warn;
    switch (this.state) {
      case "idle":
        if (this.pressure ? this.triggered(env) : this.st >= this.wait) this.go("warning", env);
        break;
      case "warning":
        if (this.st >= w) this.go("active", env);
        break;
      case "active":
        // dégâts : pieds dans la bande, au sol (en l'air au-dessus des pointes = sauf)
        if (this.st > 0.06 && this.inStrip(env.player, SpikeTrap.HALF) && env.onFloor && env.body.lo < 0.45) this.strike(env, 14, "⚠️ Les pics t'ont transpercé !");
        for (const r of env.robots)
          if (!r.dead && !this.robotsHit.has(r) && this.inStrip(r.pos, SpikeTrap.HALF)) {
            this.robotsHit.add(r);
            r.hit();
          }
        if (this.st > 0.9) this.go("cooldown", env);
        break;
      case "cooldown":
        // à pression : ne se réarme qu'une fois la plaque libérée
        if (this.st > 0.5 && (!this.pressure || (this.st > 1.6 && !this.inStrip(env.player, SpikeTrap.HALF + 0.4)))) this.go("resetting", env);
        break;
      case "resetting":
        if (this.st > 0.3) {
          this.wait = idleTime(this.spec, w + 0.9 + 0.8);
          this.go("idle", env);
        }
        break;
    }
  }

  protected visual(dt: number, env: TrapEnv) {
    const target = this.state === "active" ? 1 : this.state === "warning" ? 0.12 + 0.05 * Math.sin(this.st * 50) : 0;
    this.h += (target - this.h) * Math.min(1, dt * (this.state === "active" ? 30 : 6));
    this.field.set(this.h);
    const p = this.plate;
    if (this.state === "disabled") {
      p.emissive.set(this.armed ? 0x3dfcff : 0x000000);
      p.emissiveIntensity = this.armed ? 0.3 : 0;
    } else if (this.state === "warning") {
      p.emissive.set(0xff1a10);
      p.emissiveIntensity = Math.sin(this.st * 40) > 0 ? 2.2 : 0.4;
    } else {
      p.emissive.set(this.state === "active" ? 0xff3010 : 0xff6a10);
      p.emissiveIntensity = this.state === "active" ? 1.2 : 0.2 + 0.1 * Math.sin(env.time * 2.5);
    }
  }

  dispose() {
    super.dispose();
    this.field.mesh.dispose();
  }
}

// ═════════════════════════ Grille laser ═════════════════════════
const LASER_SCHEDULES: number[][][] = [
  [[0.32]], // facile : un faisceau bas (on saute)
  [[0.32], [0.32, 1.0]], // moyen : bas, puis bas + taille (on attend)
  [[0.32], [0.55], [0.32, 1.05], [1.05]], // difficile
];

class LaserGrid extends Trap {
  readonly name = "Grille laser";
  readonly tip = "Faisceau bas : saute. Faisceau à hauteur de taille : attends la coupure. 📡 IEM la coupe.";
  private beams: THREE.Mesh[] = [];
  private mat: THREE.MeshBasicMaterial;
  private leds: THREE.MeshStandardMaterial;
  private step = 0;
  private heights: number[] = [];
  private schedule: number[][];

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.emp = true;
    this.kit = true;
    this.mat = beamMat(0xff2030);
    this.leds = glowMat(0xff2030, 1.5);
    const len = TILE - 0.2;
    const geo = new THREE.CylinderGeometry(0.014, 0.014, len, 6, 1, true);
    geo.rotateZ(Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const b = new THREE.Mesh(geo, this.mat);
      if (spec.axis === "x") b.rotation.y = Math.PI / 2;
      b.visible = false;
      this.beams.push(b);
      this.group.add(b);
    }
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), metalMat);
      post.position.copy(this.across.clone().multiplyScalar(s * (TILE / 2 - 0.06))).setY(0.7);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.2, 0.04), this.leds);
      led.position.copy(post.position).addScaledVector(this.across, -s * 0.065);
      this.group.add(post, led);
    }
    this.schedule = LASER_SCHEDULES[this.td.level - 1];
    this.step = spec.variant % this.schedule.length;
    this.heights = this.schedule[this.step];
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning") {
      this.heights = this.schedule[this.step++ % this.schedule.length];
      if (near(env, this.pos, 14)) env.sound("charge", this.pos, 0.6);
    }
  }

  protected tick(_dt: number, env: TrapEnv) {
    const idle = (this.td.level === 1 ? 1.9 : 1.5) / this.td.speed;
    switch (this.state) {
      case "idle":
        if (this.st > idle + (this.spec.phase % 1)) this.go("warning", env);
        break;
      case "warning":
        if (this.st > 0.7 * this.td.warn) this.go("active", env);
        break;
      case "active": {
        const o = this.offs(env.player);
        if (Math.abs(o.a) < R + 0.05 && Math.abs(o.c) < TILE / 2 && this.heights.some((h) => h > env.body.lo && h < env.body.hi)) {
          if (this.strike(env, 10, "🔴 Brûlé par la grille laser !")) {
            env.sound("zap", this.pos);
            if (this.td.level === 3) env.alarm(this.pos);
          }
        }
        if (this.st > 2.3) this.go("cooldown", env);
        break;
      }
      case "cooldown":
        if (this.st > 0.2) this.go("resetting", env);
        break;
      case "resetting":
        this.go("idle", env);
        break;
    }
  }

  protected visual(_dt: number, env: TrapEnv) {
    const show = this.state === "active" || this.state === "warning";
    this.beams.forEach((b, i) => {
      const h = this.heights[i];
      b.visible = show && h !== undefined && (this.state === "active" || Math.sin(this.st * 45) > 0);
      if (h !== undefined) b.position.y = h;
    });
    this.mat.opacity = this.state === "warning" ? 0.35 : 0.9;
    this.leds.emissiveIntensity = this.state === "disabled" ? (this.armed ? 0.15 + 0.15 * Math.sin(env.time * 9) : 0) : show ? 2 : 0.4;
    this.leds.emissive.set(this.state === "disabled" ? 0x3dfcff : 0xff2030);
  }
}

// ═════════════════════════ Sol électrifié ═════════════════════════
class ElectricFloor extends Trap {
  readonly name = "Sol électrifié";
  readonly tip = "Les dalles qui grésillent vont s'allumer : reste sur une dalle éteinte, ou saute. 📡 IEM le coupe.";
  private cells: THREE.InstancedMesh;
  private mat: THREE.MeshBasicMaterial;
  private hot = new Array<boolean>(9).fill(false);
  private k = 0;
  private pattern: number;
  private col = new THREE.Color();

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.emp = true;
    this.kit = true;
    const base = new THREE.Mesh(new THREE.PlaneGeometry(TILE - 0.06, TILE - 0.06), darkMetal);
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.008;
    base.receiveShadow = true;
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const g = new THREE.PlaneGeometry(0.9, 0.9).rotateX(-Math.PI / 2);
    this.cells = new THREE.InstancedMesh(g, this.mat, 9);
    const m = new THREE.Matrix4();
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3) - 1;
      const c = (i % 3) - 1;
      const v = this.along.clone().multiplyScalar(r).addScaledVector(this.across, c);
      m.makeTranslation(v.x, 0.016, v.z);
      this.cells.setMatrixAt(i, m);
      this.cells.setColorAt(i, this.col.set(0x000000));
    }
    this.group.add(base, this.cells);
    const L = this.td.level;
    this.pattern = L === 1 ? 0 : L === 2 ? spec.variant % 2 : spec.variant % 3;
    this.k = spec.variant;
  }

  private cellOf(p: THREE.Vector3) {
    const o = this.offs(p);
    if (Math.abs(o.a) >= TILE / 2 || Math.abs(o.c) >= TILE / 2) return -1;
    const r = Math.min(2, Math.floor(o.a + 1.5));
    const c = Math.min(2, Math.floor(o.c + 1.5));
    return r * 3 + c;
  }

  private plan() {
    const k = this.k;
    for (let i = 0; i < 9; i++) {
      const r = Math.floor(i / 3);
      const c = i % 3;
      this.hot[i] =
        this.pattern === 0
          ? (r + c + k) % 2 === 0 // damier
          : this.pattern === 1
            ? r === k % 3 // balayage le long du couloir
            : c !== k % 3; // un seul couloir sûr, qui se déplace
    }
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning") {
      this.k++;
      this.plan();
      if (near(env, this.pos, 12)) env.sound("charge", this.pos, 0.45);
    }
    if (s === "active" && near(env, this.pos, 14)) env.sound("zap", this.pos, 0.55);
  }

  protected tick(_dt: number, env: TrapEnv) {
    switch (this.state) {
      case "idle":
        if (this.st > 0.5 / this.td.speed + (this.spec.phase % 0.5)) this.go("warning", env);
        break;
      case "warning":
        if (this.st > 0.75 * this.td.warn) this.go("active", env);
        break;
      case "active": {
        const i = this.cellOf(env.player);
        if (i >= 0 && this.hot[i] && env.onFloor && env.body.lo < 0.15) this.strike(env, 9, "⚡ Électrocuté par le sol !");
        if (this.st > 0.9) this.go("cooldown", env);
        break;
      }
      case "cooldown":
        if (this.st > 0.25) this.go("resetting", env);
        break;
      case "resetting":
        this.go("idle", env);
        break;
    }
  }

  protected visual(_dt: number, env: TrapEnv) {
    for (let i = 0; i < 9; i++) {
      let c = 0x000000;
      if (this.state === "disabled") c = this.armed && i === 4 ? 0x0a3040 : 0x000000;
      else if (this.hot[i] && this.state === "warning") c = Math.sin(this.st * 38 + i) > 0.2 ? 0x2060ff : 0x081840;
      else if (this.hot[i] && this.state === "active") c = Math.random() < 0.85 ? 0x9fd8ff : 0x3070ff;
      else c = 0x040a14;
      this.cells.setColorAt(i, this.col.set(c));
    }
    this.cells.instanceColor!.needsUpdate = true;
    if (this.state === "active" && near(env, this.pos, 12) && Math.random() < 0.25) {
      const i = this.hot.findIndex((h) => h && Math.random() < 0.4);
      if (i >= 0) {
        const r = Math.floor(i / 3) - 1;
        const c = (i % 3) - 1;
        const at = this.pos.clone().addScaledVector(this.along, r).addScaledVector(this.across, c).setY(0.05);
        env.add(new Burst(at, this.scene, { count: 6, color: 0x9fd8ff, speed: 2.5, size: 0.06, life: 0.25, gravity: 3, additive: true }));
      }
    }
  }

  dispose() {
    super.dispose();
    this.cells.dispose();
  }
}

// ═════════════════════════ Bouche de feu (murale / au sol) ═════════════════════════
class FireVent extends Trap {
  readonly name: string;
  readonly tip: string;
  private glow: THREE.MeshStandardMaterial;
  private floor: boolean;
  private wait: number;
  private agitated = 0;

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.kit = true;
    this.floor = spec.variant === 1;
    this.name = this.floor ? "Colonne de feu" : "Bouche de feu";
    this.tip = this.floor ? "Elle crache vers le plafond : contourne-la par le bord du couloir." : "Elle siffle avant de cracher. Passe juste après le jet — si tu la frôles, elle s'énerve.";
    this.glow = glowMat(0xff5010, 0.12);
    if (this.floor) {
      const grate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.06, 16), metalMat);
      grate.position.y = 0.03;
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), this.glow);
      core.rotation.x = -Math.PI / 2;
      core.position.y = 0.065;
      this.group.add(grate, core);
    } else {
      const side = spec.side;
      const nozzle = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.2), metalMat);
      const grille = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.04), this.glow);
      grille.position.z = 0.11;
      nozzle.add(body, grille);
      nozzle.position.copy(this.across.clone().multiplyScalar(side * (TILE / 2 - 0.1))).setY(1.15);
      this.group.add(nozzle);
      nozzle.lookAt(this.pos.clone().add(nozzle.position).addScaledVector(this.across, -side));
    }
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.006;
    this.group.add(scorch);
    this.wait = spec.phase;
  }

  private inFire(p: THREE.Vector3) {
    return this.floor ? flat(p, this.pos) < 0.8 + R * 0.5 : this.inStrip(p, 0.9);
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning" && near(env, this.pos, 16)) env.sound("hiss", this.pos);
    if (s === "active") {
      const dur = 1.2;
      if (this.floor) env.add(new FireJet(this.pos.clone(), new THREE.Vector3(0, 1, 0), this.scene, dur, 0, { harmless: true, reach: 0.32, y: 0.08 }));
      else {
        const origin = this.pos.clone().addScaledVector(this.across, this.spec.side * (TILE / 2 - 0.2));
        env.add(new FireJet(origin, this.across.clone().multiplyScalar(-this.spec.side), this.scene, dur, 0, { harmless: true, reach: 0.42, y: 1.15 }));
      }
      if (near(env, this.pos, 16)) env.sound("fire", this.pos);
    }
  }

  protected tick(dt: number, env: TrapEnv) {
    this.agitated = Math.max(0, this.agitated - dt);
    const w = 0.85 * this.td.warn;
    switch (this.state) {
      case "idle":
        if (this.st >= this.wait) this.go("warning", env);
        break;
      case "warning":
        // frôler la buse pendant qu'elle siffle l'énerve (cycles plus rapides quelques secondes)
        if (this.inFire(env.player)) this.agitated = 6;
        if (this.st >= w) this.go("active", env);
        break;
      case "active":
        if (this.inFire(env.player) && env.body.lo < (this.floor ? 2.4 : 1.6)) {
          if (this.strike(env, 8, "🔥 Tu brûles !", 0.65)) this.agitated = 6;
        }
        for (const r of env.robots) if (!r.dead && this.st < dt * 1.5 && this.inFire(r.pos)) r.hit();
        if (this.st > 1.2) this.go("cooldown", env);
        break;
      case "cooldown":
        if (this.st > 0.4) this.go("resetting", env);
        break;
      case "resetting":
        this.wait = idleTime(this.spec, w + 1.6) * (this.agitated > 0 ? 0.45 : 1);
        this.go("idle", env);
        break;
    }
  }

  protected visual(_dt: number, env: TrapEnv) {
    const g = this.glow;
    g.emissive.set(this.state === "disabled" ? 0x000000 : this.agitated > 0 ? 0xff2a08 : 0xff5010);
    g.emissiveIntensity =
      this.state === "active" ? 4 : this.state === "warning" ? 0.3 + 3 * Math.min(1, this.st / (0.85 * this.td.warn)) : this.state === "disabled" ? 0 : 0.12 + (this.agitated > 0 ? 0.3 * Math.abs(Math.sin(env.time * 8)) : 0);
  }
}

// ═════════════════════════ Écraseur ═════════════════════════
class Crusher extends Trap {
  readonly name = "Écraseur";
  readonly tip = "Il tremble et grince avant de tomber. Ni kit ni IEM : passe juste après qu'il remonte.";
  private block: THREE.Group;
  private bottom = 2.55;
  private wait: number;
  private robotsHit = new Set<Robot>();
  private led: THREE.MeshStandardMaterial;
  private static HALF = 0.65;

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.block = new THREE.Group();
    const lenA = Crusher.HALF * 2;
    const box = spec.axis === "x" ? new THREE.BoxGeometry(lenA, 0.8, TILE - 0.12) : new THREE.BoxGeometry(TILE - 0.12, 0.8, lenA);
    const mesh = new THREE.Mesh(box, darkMetal);
    mesh.position.y = 0.4;
    mesh.castShadow = true;
    const bandMat = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.7 });
    const band = new THREE.Mesh(spec.axis === "x" ? new THREE.BoxGeometry(lenA + 0.02, 0.12, TILE - 0.1) : new THREE.BoxGeometry(TILE - 0.1, 0.12, lenA + 0.02), bandMat);
    band.position.y = 0.06;
    this.led = glowMat(0xff3010, 0.3);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), this.led);
    led.position.set(0, 0.02, 0);
    this.block.add(mesh, band, led);
    for (const s of [-0.5, 0.5]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 8), metalMat);
      rod.position.copy(this.across.clone().multiplyScalar(s)).setY(0.8 + 1.7);
      this.block.add(rod);
    }
    this.group.add(this.block);
    const mark = new THREE.Mesh(spec.axis === "x" ? new THREE.PlaneGeometry(lenA, TILE - 0.1) : new THREE.PlaneGeometry(TILE - 0.1, lenA), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    mark.rotation.x = -Math.PI / 2;
    mark.position.y = 0.007;
    this.group.add(mark);
    this.wait = spec.phase;
  }

  private overlaps(lo: number, hi: number) {
    return lo < WALL_H && hi > this.bottom;
  }

  collide(p: THREE.Vector3, r: number) {
    if (this.bottom > 1.75) return;
    const o = this.offs(p);
    const lim = Crusher.HALF + r;
    if (Math.abs(o.c) >= TILE / 2 || Math.abs(o.a) >= lim) return;
    const s = o.a >= 0 ? 1 : -1;
    p.addScaledVector(this.along, s * lim - o.a);
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning" && near(env, this.pos, 18)) env.sound("grind", this.pos, 0.8);
    if (s === "active") this.robotsHit.clear();
  }

  protected tick(_dt: number, env: TrapEnv) {
    const w = 0.95 * this.td.warn;
    switch (this.state) {
      case "idle":
        if (this.st >= this.wait) this.go("warning", env);
        break;
      case "warning":
        if (this.st >= w) this.go("active", env);
        break;
      case "active": {
        const was = this.bottom;
        this.bottom = Math.max(0.02, 2.55 - (this.st / 0.12) * 2.53);
        if (was > 0.05 && this.bottom <= 0.05) {
          if (near(env, this.pos, 20)) env.sound("slam", this.pos);
          env.add(new Burst(this.pos.clone().setY(0.1), this.scene, { count: 30, color: 0x8a8070, speed: 3, size: 0.09, life: 0.6, gravity: 2 }));
        }
        // l'impact est testé avant que la collision ne repousse le joueur (seuil collision : 1,75 m)
        if (this.inStrip(env.player, Crusher.HALF + R * 0.5) && this.overlaps(env.body.lo, env.body.hi) && this.bottom < env.body.hi + 0.05) this.strike(env, 18, "🧱 Écrasé !");
        for (const r of env.robots)
          if (!r.dead && !this.robotsHit.has(r) && this.bottom < 1 && this.inStrip(r.pos, Crusher.HALF)) {
            this.robotsHit.add(r);
            r.hit();
          }
        if (this.st > 0.12 + 0.7) this.go("cooldown", env);
        break;
      }
      case "cooldown":
        this.bottom = Math.min(2.55, 0.02 + (this.st / 1.3) * 2.53);
        if (this.st >= 1.3) this.go("resetting", env);
        break;
      case "resetting":
        this.bottom = 2.55;
        this.wait = idleTime(this.spec, w + 2.1);
        this.go("idle", env);
        break;
    }
  }

  protected visual(_dt: number, env: TrapEnv) {
    const shake = this.state === "warning" ? Math.sin(this.st * 70) * 0.03 * Math.min(1, this.st * 2) : 0;
    this.block.position.set(shake, this.bottom + (this.state === "warning" ? -0.08 * Math.min(1, this.st) : 0), 0);
    this.led.emissiveIntensity = this.state === "warning" ? (Math.sin(this.st * 30) > 0 ? 3 : 0.3) : this.state === "active" ? 2 : 0.25;
    if (this.state === "warning" && near(env, this.pos, 10) && Math.random() < 0.15)
      env.add(new Burst(this.pos.clone().setY(this.bottom), this.scene, { count: 4, color: 0x6a6258, speed: 0.4, size: 0.05, life: 0.8, gravity: 4 }));
  }
}

// ═════════════════════════ Mine de proximité ═════════════════════════
class ProximityMine extends Trap {
  readonly name = "Mine de proximité";
  readonly tip = "Elle bipe de plus en plus vite : cours ! Un tir laser ou un 🔔 leurre la fait sauter de loin.";
  private disc: THREE.Group;
  private led: THREE.MeshStandardMaterial;
  private beepT = 0;
  private spent = false;
  private home: THREE.Vector3;

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.kit = true;
    this.emp = true;
    this.shootable = true;
    this.home = this.pos.clone().addScaledVector(this.across, spec.side * 0.75);
    this.disc = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.09, 14), metalMat);
    body.position.y = 0.045;
    this.led = glowMat(0x40ff60, 1.2);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), this.led);
    led.position.y = 0.1;
    this.disc.add(body, led);
    this.disc.position.copy(this.home).sub(this.pos);
    this.group.add(this.disc);
  }

  rayHit(o: THREE.Vector3, d: THREE.Vector3) {
    if (this.spent || !this.armed) return null;
    const c = this.home.clone().setY(0.08);
    const t = c.clone().sub(o).dot(d);
    if (t < 0) return null;
    return o.clone().addScaledVector(d, t).distanceTo(c) < 0.35 ? t : null;
  }
  onShot(env: TrapEnv) {
    if (this.spent) return;
    this.state = "warning";
    this.go("active", env);
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning") this.beepT = 0;
    if (s === "active") this.explode(env);
  }

  private explode(env: TrapEnv) {
    this.spent = true;
    const at = this.home.clone().setY(0.3);
    env.add(new Shockwave(at, this.scene, 2.6, 0xff8a30, 0.5));
    env.add(new Burst(at, this.scene, { count: 40, color: 0xffa040, speed: 6, size: 0.12, life: 0.6, gravity: 6, additive: true }));
    env.sound("boom", at, near(env, at, 25) ? 1 : 0.3);
    const d = flat(env.player, this.home);
    if (d < 2.4 && env.los(this.home, env.player)) this.strike(env, Math.round(22 * (1 - (d / 2.4) * 0.6)), "💥 Une mine a sauté !");
    for (const r of env.robots)
      if (!r.dead && flat(r.pos, this.home) < 2.4) {
        r.hit();
        r.hit();
      }
    this.fireLinks(env);
    this.disc.visible = false;
  }

  protected tick(dt: number, env: TrapEnv) {
    switch (this.state) {
      case "idle":
      case "resetting": {
        const pd = flat(env.player, this.home);
        if ((pd < 2.6 && env.los(this.home, env.player)) || env.decoys.some((d) => flat(d, this.home) < 2.6) || env.robots.some((r) => !r.dead && flat(r.pos, this.home) < 2)) this.go("warning", env);
        break;
      }
      case "warning": {
        const dur = 1.2 * this.td.warn;
        const left = Math.max(0, 1 - this.st / dur);
        this.beepT -= dt;
        if (this.beepT <= 0) {
          this.beepT = 0.07 + 0.3 * left;
          env.sound("beep", this.home, 0.9);
        }
        if (this.st >= dur) this.go("active", env);
        break;
      }
      case "active":
        this.retire(env);
        break;
    }
  }

  protected visual(_dt: number, env: TrapEnv) {
    if (this.spent) return;
    if (this.state === "warning") {
      this.led.emissive.set(0xff2020);
      this.led.emissiveIntensity = this.beepT > 0.04 ? 0.3 : 4;
    } else if (this.state === "disabled") {
      this.led.emissive.set(0x3dfcff);
      this.led.emissiveIntensity = this.armed ? 0.6 : 0;
    } else {
      this.led.emissive.set(0x40ff60);
      this.led.emissiveIntensity = Math.sin(env.time * 3 + this.spec.x) > 0.9 ? 2.5 : 0.25;
    }
  }
}

// ═════════════════════════ Laser rotatif ═════════════════════════
class RotorLaser extends Trap {
  readonly name: string;
  readonly tip: string;
  private head: THREE.Group;
  private arms: THREE.Mesh[] = [];
  private mat: THREE.MeshBasicMaterial;
  private ring: THREE.MeshStandardMaterial;
  private angle: number;
  private y: number;
  private lens = [3, 3];

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.emp = true;
    this.y = spec.variant === 1 ? 1.0 : 0.36;
    this.name = spec.variant === 1 ? "Laser rotatif (haut)" : "Laser rotatif (bas)";
    this.tip = spec.variant === 1 ? "Trop haut pour sauter : passe pendant la coupure ou derrière le faisceau. 📡 IEM l'arrête." : "Faisceau bas : saute au moment où il passe. 📡 IEM l'arrête.";
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, this.y + 0.3, 12), metalMat);
    pillar.position.y = (this.y + 0.3) / 2;
    this.ring = glowMat(0xff2030, 0.5);
    this.head = new THREE.Group();
    this.head.position.y = this.y;
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16), this.ring);
    this.head.add(lens);
    this.mat = beamMat(0xff2030);
    const geo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0);
    for (const s of [0, Math.PI]) {
      const pivot = new THREE.Group();
      pivot.rotation.y = s;
      const arm = new THREE.Mesh(geo, this.mat);
      pivot.add(arm);
      this.arms.push(arm);
      this.head.add(pivot);
    }
    this.group.add(pillar, this.head);
    this.angle = spec.phase * 2;
  }

  collide(p: THREE.Vector3, r: number) {
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const min = 0.22 + r;
    if (d < min && d > 1e-4) {
      p.x = this.pos.x + (dx / d) * min;
      p.z = this.pos.z + (dz / d) * min;
    }
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning" && near(env, this.pos, 14)) env.sound("charge", this.pos, 0.7);
  }

  protected tick(dt: number, env: TrapEnv) {
    if (this.state === "warning" || this.state === "active") this.angle += dt * 1.45 * this.td.speed * this.spec.side;
    // longueur de chaque demi-faisceau : coupée par les murs (jamais à travers)
    for (let i = 0; i < 2; i++) {
      const a = this.angle + i * Math.PI;
      const dx = Math.cos(a);
      const dz = -Math.sin(a);
      const hit = env.world.rayWall(this.pos.x, this.pos.z, dx, dz, 3.4);
      this.lens[i] = Math.min(3.3, hit ? hit.dist - 0.03 : 3.3);
    }
    switch (this.state) {
      case "idle":
        if (this.st > 2.3 / this.td.speed + (this.spec.phase % 1)) this.go("warning", env);
        break;
      case "warning":
        if (this.st > 0.9 * this.td.warn) this.go("active", env);
        break;
      case "active": {
        const rx = env.player.x - this.pos.x;
        const rz = env.player.z - this.pos.z;
        const ux = Math.cos(this.angle);
        const uz = -Math.sin(this.angle);
        const proj = rx * ux + rz * uz;
        const perp = Math.abs(rx * uz - rz * ux);
        const len = this.lens[proj >= 0 ? 0 : 1];
        if (perp < R && Math.abs(proj) < len && this.y > env.body.lo && this.y < env.body.hi) {
          if (this.strike(env, 10, "🔴 Fauché par le laser rotatif !", 1)) env.sound("zap", this.pos);
        }
        if (this.st > 5.2) this.go("cooldown", env);
        break;
      }
      case "cooldown":
        if (this.st > 0.6) this.go("resetting", env);
        break;
      case "resetting":
        this.go("idle", env);
        break;
    }
  }

  protected visual() {
    this.head.rotation.y = this.angle;
    const on = this.state === "active" || (this.state === "warning" && Math.sin(this.st * 40) > 0);
    this.arms.forEach((a, i) => {
      a.visible = on;
      a.scale.x = this.lens[i];
    });
    this.mat.opacity = this.state === "warning" ? 0.35 : 0.9;
    this.ring.emissive.set(this.state === "disabled" ? 0x3dfcff : 0xff2030);
    this.ring.emissiveIntensity = this.state === "active" ? 2.5 : this.state === "warning" ? 1.5 : 0.3;
  }
}

// ═════════════════════════ Fausse dalle ═════════════════════════
class FakeTile extends Trap {
  readonly name = "Fausse dalle";
  readonly tip = "Fissures au sol = méfiance. Un clic, puis ça jaillit : ne t'arrête pas, ou saute par-dessus.";
  private crack: THREE.MeshStandardMaterial;
  private field: ReturnType<typeof spikeField>;
  private h = 0;
  revealed = false;
  private static HALF = 0.8;

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.kit = true;
    this.crack = new THREE.MeshStandardMaterial({ map: crackTexture(), transparent: true, opacity: 0.42, depthWrite: false, roughness: 1, color: 0xffffff, emissive: 0xff5010, emissiveIntensity: 0 });
    const lenA = FakeTile.HALF * 2;
    const plane = new THREE.Mesh(spec.axis === "x" ? new THREE.PlaneGeometry(lenA, TILE - 0.1) : new THREE.PlaneGeometry(TILE - 0.1, lenA), this.crack);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.011;
    this.field = spikeField(4, 8, lenA - 0.2, TILE - 0.4, this.along);
    this.group.add(plane, this.field.mesh);
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning") env.sound("click", this.pos, 1);
    if (s === "active") {
      env.sound("spikes", this.pos);
      env.add(new Burst(this.pos.clone().setY(0.1), this.scene, { count: 26, color: 0xbab0a0, speed: 2.5, size: 0.08, life: 0.7, gravity: 1 }));
      this.fireLinks(env);
    }
    if (s === "cooldown") this.revealed = true;
  }

  protected tick(_dt: number, env: TrapEnv) {
    switch (this.state) {
      case "idle": {
        const stepOn = this.inStrip(env.player, FakeTile.HALF) && env.onFloor && env.body.lo < 0.1;
        if (stepOn || env.decoys.some((d) => this.inStrip(d, FakeTile.HALF)) || env.robots.some((r) => !r.dead && this.inStrip(r.pos, FakeTile.HALF))) this.go("warning", env);
        break;
      }
      case "warning":
        if (this.st >= (this.revealed ? 0.6 : 0.42) * this.td.warn) this.go("active", env);
        break;
      case "active":
        if (this.inStrip(env.player, FakeTile.HALF) && env.onFloor && env.body.lo < 0.4) this.strike(env, 10, "🕳️ La dalle était piégée !");
        if (this.st > 0.6) this.go("cooldown", env);
        break;
      case "cooldown":
        if (this.st > 1.8 && !this.inStrip(env.player, FakeTile.HALF + 0.4)) this.go("resetting", env);
        break;
      case "resetting":
        if (this.st > 0.3) this.go("idle", env);
        break;
    }
  }

  protected visual(dt: number) {
    const target = this.state === "active" ? 1 : 0;
    this.h += (target - this.h) * Math.min(1, dt * (target ? 30 : 5));
    this.field.set(this.h);
    this.crack.opacity = this.revealed ? 0.9 : 0.42;
    this.crack.emissiveIntensity = this.state === "warning" ? 1.5 : this.revealed && this.armed && this.state !== "disabled" ? 0.35 : 0;
  }

  dispose() {
    super.dispose();
    this.field.mesh.dispose();
  }
}

// ═════════════════════════ Caméra-sentinelle ═════════════════════════
class Sentinel extends Trap {
  readonly name = "Caméra-sentinelle";
  readonly tip = "Reste hors du cône. Si elle bipe, sors de sa vue ! 📡 IEM, ✨ UV ou un tir laser la neutralisent.";
  private cam: THREE.Group;
  private cone: THREE.Mesh;
  private coneMat: THREE.MeshBasicMaterial;
  private led: THREE.MeshStandardMaterial;
  private base: THREE.Vector3;
  private look = 0;
  private yaw = 0;
  private lost = 0;
  private dead = false;
  private static RANGE = 11;
  private static HALF = 0.32;

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.emp = true;
    this.shootable = true;
    const dir = this.along.clone().multiplyScalar(spec.variant % 2 ? 1 : -1);
    this.look = Math.atan2(dir.x, dir.z);
    this.yaw = this.look;
    this.base = this.pos.clone().addScaledVector(this.across, spec.side * (TILE / 2 - 0.25)).setY(2.6);
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.12), metalMat);
    mount.position.copy(this.base).sub(this.pos).addScaledVector(this.across, spec.side * 0.12).setY(2.75);
    this.cam = new THREE.Group();
    this.cam.position.copy(this.base).sub(this.pos);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.36), darkMetal);
    this.led = glowMat(0xffb020, 2);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12).rotateX(Math.PI / 2), this.led);
    lens.position.z = 0.19;
    this.coneMat = new THREE.MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const L = 7;
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(Math.tan(Sentinel.HALF) * L, L, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, L / 2 + 0.2), this.coneMat);
    this.cam.add(body, lens, this.cone);
    this.group.add(mount, this.cam);
  }

  rayHit(o: THREE.Vector3, d: THREE.Vector3) {
    if (this.dead) return null;
    const c = this.base;
    const t = c.clone().sub(o).dot(d);
    if (t < 0) return null;
    return o.clone().addScaledVector(d, t).distanceTo(c) < 0.3 ? t : null;
  }
  onShot(env: TrapEnv) {
    if (this.dead) return;
    this.dead = true;
    env.add(new Burst(this.base.clone(), this.scene, { count: 24, color: 0xffd080, speed: 4, size: 0.07, life: 0.5, gravity: 8, additive: true }));
    env.sound("zap", this.base);
    this.retire(env);
  }

  private sees(env: TrapEnv) {
    const dx = env.player.x - this.base.x;
    const dz = env.player.z - this.base.z;
    const d = Math.hypot(dx, dz);
    if (d > Sentinel.RANGE || d < 0.3) return false;
    let da = Math.atan2(dx, dz) - this.yaw;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) > (this.state === "warning" ? 0.6 : Sentinel.HALF)) return false;
    return env.los(this.base.clone().setY(0), env.player);
  }

  protected enter(s: TrapState, _p: TrapState, env: TrapEnv) {
    if (s === "warning") {
      this.lost = 0;
      env.sound("lock", this.base);
    }
    if (s === "active") {
      const target = env.player.clone().setY((env.body.lo + env.body.hi) / 2);
      const from = this.base.clone();
      const dir = target.sub(from).normalize();
      const bolt = new Bolt(from.addScaledVector(dir, 0.3), dir, this.scene, env.world, 0xffb020);
      bolt.src = "trap";
      bolt.dmg = Math.max(1, Math.round(9 * this.td.dmg));
      bolt.why = "📷 Abattu par une caméra-sentinelle !";
      env.add(bolt);
      env.sound("laser", this.base);
      env.alarm(this.pos);
    }
  }

  protected tick(dt: number, env: TrapEnv) {
    switch (this.state) {
      case "idle":
      case "resetting":
        this.yaw = this.look + Math.sin(env.time * 0.7 * this.td.speed + this.spec.phase) * 0.6;
        if (this.sees(env)) this.go("warning", env);
        break;
      case "warning": {
        // suit le joueur ; le perdre de vue un instant suffit à casser le verrouillage
        const want = Math.atan2(env.player.x - this.base.x, env.player.z - this.base.z);
        let da = want - this.yaw;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        this.yaw += Math.sign(da) * Math.min(Math.abs(da), dt * 2.2);
        this.lost = this.sees(env) ? 0 : this.lost + dt;
        if (this.lost > 0.25) this.go("cooldown", env);
        else if (this.st > 0.95 * this.td.warn) this.go("active", env);
        break;
      }
      case "active":
        this.go("cooldown", env);
        break;
      case "cooldown":
        if (this.st > 2.4) this.go("resetting", env);
        break;
    }
  }

  protected visual(_dt: number, env: TrapEnv) {
    this.cam.rotation.y = this.yaw;
    this.cone.visible = this.state !== "disabled";
    const lock = this.state === "warning";
    this.coneMat.color.set(lock ? 0xff2020 : 0xffb020).multiplyScalar(2);
    // vu de l'intérieur, le cône couvre tout l'écran : on reste discret
    const inside = env.player.distanceTo(this.base.clone().setY(0)) < Sentinel.RANGE && this.state === "warning";
    this.coneMat.opacity = (lock ? 0.07 + 0.03 * Math.sin(this.st * 30) : this.state === "cooldown" ? 0.02 : 0.05) * (inside ? 0.35 : 1);
    this.led.emissive.set(this.state === "disabled" ? (this.armed ? 0x3dfcff : 0x000000) : lock ? 0xff2020 : 0xffb020);
    this.led.emissiveIntensity = this.state === "disabled" ? (this.armed ? 0.4 + 0.3 * Math.sin(env.time * 10) : 0) : 2;
  }
}

// ═════════════════════════ Fil laser (alarme) ═════════════════════════
class TripWire extends Trap {
  readonly name = "Fil laser";
  readonly tip = "Ne blesse pas mais déclenche l'alarme (robots attirés). Saute par-dessus ou passe pendant la coupure.";
  private beam: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;
  private leds: THREE.MeshStandardMaterial;
  private prevSide = 0;
  private y: number;

  constructor(spec: TrapSpec, scene: THREE.Scene) {
    super(spec, scene);
    this.emp = true;
    this.kit = true;
    this.y = this.td.level === 1 ? 0.4 : 0.5;
    this.mat = beamMat(0xff2030);
    const geo = new THREE.CylinderGeometry(0.011, 0.011, TILE - 0.2, 6, 1, true).rotateZ(Math.PI / 2);
    this.beam = new THREE.Mesh(geo, this.mat);
    this.beam.position.y = this.y;
    if (spec.axis === "x") this.beam.rotation.y = Math.PI / 2;
    this.leds = glowMat(0xff2030, 2.5);
    this.group.add(this.beam);
    for (const s of [-1, 1]) {
      const em = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14), metalMat);
      em.position.copy(this.across.clone().multiplyScalar(s * (TILE / 2 - 0.07))).setY(this.y);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), this.leds);
      led.position.copy(em.position).addScaledVector(this.across, -s * 0.08);
      this.group.add(em, led);
    }
  }

  private lit(time: number) {
    const P = this.spec.period;
    const tc = (time + this.spec.phase) % P;
    const OFF = 1.4;
    const FLICK = 0.5;
    if (tc >= P - OFF) return false;
    return !(tc >= P - OFF - FLICK && Math.sin(tc * 50) > 0.2);
  }

  protected tick(_dt: number, env: TrapEnv) {
    const o = this.offs(env.player);
    const side = Math.sign(o.a) || this.prevSide;
    const crossed = this.prevSide !== 0 && side !== this.prevSide && Math.abs(o.c) < TILE / 2 && Math.abs(o.a) < 1;
    this.prevSide = side;
    switch (this.state) {
      case "idle":
        // franchi pendant qu'il est allumé et pas sauté par-dessus → alarme (aucun dégât)
        if (crossed && this.lit(env.time) && env.body.lo < this.y && env.body.hi > this.y) this.go("active", env);
        break;
      case "active":
        env.alarm(this.pos);
        env.sound("alarm", this.pos);
        this.go("cooldown", env);
        break;
      case "cooldown":
        if (this.st > 5) this.go("resetting", env);
        break;
      case "resetting":
        this.go("idle", env);
        break;
    }
  }

  protected visual(_dt: number, env: TrapEnv) {
    if (this.state === "disabled") {
      this.beam.visible = false;
      this.leds.emissiveIntensity = this.armed ? 0.3 : 0;
      return;
    }
    if (this.state === "cooldown") {
      this.beam.visible = true;
      this.mat.opacity = Math.sin(this.st * 30) > 0 ? 0.9 : 0.1;
    } else {
      this.beam.visible = this.lit(env.time);
      this.mat.opacity = 0.9;
    }
    this.leds.emissiveIntensity = this.beam.visible ? 2.5 : 0.2;
  }
}

export type { Trap } from "./trapbase";

/** Fabrique : un piège concret à partir de sa description (graine de partie). */
export function makeTrap(spec: TrapSpec, scene: THREE.Scene): Trap {
  switch (spec.kind) {
    case "spikes":
      return new SpikeTrap(spec, scene);
    case "laser":
      return new LaserGrid(spec, scene);
    case "electric":
      return new ElectricFloor(spec, scene);
    case "vent":
      return new FireVent(spec, scene);
    case "crusher":
      return new Crusher(spec, scene);
    case "mine":
      return new ProximityMine(spec, scene);
    case "rotor":
      return new RotorLaser(spec, scene);
    case "fake":
      return new FakeTile(spec, scene);
    case "sentinel":
      return new Sentinel(spec, scene);
    case "wire":
      return new TripWire(spec, scene);
  }
}
