// ⚠️ Pièges intelligents (placés par la graine de partie) — chacun a un signal d'alerte, une fenêtre
// de réaction, un temps de recharge, et ne blesse jamais à travers un mur ni de loin.
//  • Plaque à pics : s'arme quand on marche dessus → clignote → les pics sortent. Ne t'arrête pas dessus !
//    Un leurre ou un robot posé dessus la déclenche aussi (et les pics abîment les robots).
//  • Bouche de feu : cycle régulier (sifflement + buse qui rougit 0,8 s avant le jet). Apprends le rythme.
//  • Fil laser : ne blesse pas, mais déclenche une alarme qui attire les robots. Il s'éteint brièvement
//    à intervalles réguliers (il vacille juste avant) : passe pendant le noir.
// Tous se neutralisent avec un 🧰 kit de désamorçage.
import * as THREE from "three";
import { D } from "./difficulty";
import { TILE } from "./level";
import type { TrapSpec, TrapKind } from "./run";
import type { Robot } from "./robots";
import { FireJet, Transient, spikeGeo, spikeMat } from "./traps";
import { tileCenter } from "./world";

export interface TrapEnv {
  player: THREE.Vector3;
  decoys: THREE.Vector3[];
  robots: Robot[];
  time: number;
  damage(n: number, why: string): void;
  alarm(at: THREE.Vector3): void;
  add(t: Transient): void;
  sound(kind: "warn" | "hiss" | "spikes" | "fire" | "alarm", at: THREE.Vector3): void;
}

let grateTex: THREE.CanvasTexture | null = null;
function grateTexture() {
  if (grateTex) return grateTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#15171c";
  g.fillRect(0, 0, 128, 128);
  // bandes de danger sur le pourtour
  for (let i = -128; i < 256; i += 16) {
    g.fillStyle = "#c9a227";
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 8, 0);
    g.lineTo(i + 8 + 128, 128);
    g.lineTo(i + 128, 128);
    g.fill();
  }
  g.fillStyle = "#15171c";
  g.fillRect(12, 12, 104, 104);
  // grille + trous des pics
  g.strokeStyle = "#3a3f4a";
  g.lineWidth = 3;
  for (let k = 20; k < 112; k += 15) {
    g.beginPath();
    g.moveTo(k, 14);
    g.lineTo(k, 114);
    g.moveTo(14, k);
    g.lineTo(114, k);
    g.stroke();
  }
  g.fillStyle = "#000";
  for (let y = 27; y < 110; y += 15) for (let x = 27; x < 110; x += 15) g.fillRect(x - 2, y - 2, 4, 4);
  grateTex = new THREE.CanvasTexture(c);
  grateTex.colorSpace = THREE.SRGBColorSpace;
  return grateTex;
}
const metal = new THREE.MeshStandardMaterial({ color: 0x24262c, metalness: 0.8, roughness: 0.45 });
const scorchMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });

type State = "armed" | "warn" | "up" | "cool" | "off";

export class FloorTrap {
  group = new THREE.Group();
  pos: THREE.Vector3;
  kind: TrapKind;
  state: State = "armed";
  private t = 0;
  private along: THREE.Vector3;
  private across: THREE.Vector3;
  private glow: THREE.MeshStandardMaterial;
  private spikes: THREE.InstancedMesh | null = null;
  private beam: THREE.Mesh | null = null;
  private beamMat: THREE.MeshBasicMaterial | null = null;
  private hitDone = false;
  private hitCd = 0;
  private prevSide = 0;
  private phaseWas = "";
  private robotsHit = new Set<Robot>();

  constructor(private spec: TrapSpec, private scene: THREE.Scene) {
    this.kind = spec.kind;
    this.pos = tileCenter(spec.x, spec.y);
    this.along = spec.axis === "x" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    this.across = spec.axis === "x" ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    this.glow = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff6a10, emissiveIntensity: 0.3, roughness: 0.6, metalness: 0.4 });
    this.group.position.copy(this.pos);
    if (spec.kind === "plate") this.buildPlate();
    else if (spec.kind === "vent") this.buildVent();
    else this.buildWire();
    scene.add(this.group);
  }

  get armed() {
    return this.state !== "off";
  }

  private buildPlate() {
    this.glow.map = grateTexture();
    this.glow.emissiveMap = grateTexture();
    this.glow.color.set(0xffffff);
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), this.glow);
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = 0.012;
    plate.receiveShadow = true;
    const n = 20;
    this.spikes = new THREE.InstancedMesh(spikeGeo, spikeMat, n);
    this.spikes.castShadow = true;
    this.group.add(plate, this.spikes);
    this.setSpikes(0);
  }

  private setSpikes(h: number) {
    if (!this.spikes) return;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (let i = 0; i < 20; i++) {
      const x = -0.6 + (i % 5) * 0.3;
      const z = -0.45 + Math.floor(i / 5) * 0.3;
      const k = h * (0.75 + ((i * 7) % 5) / 16);
      m.compose(p.set(x, 0.45 * k - 0.05, z), q, s.set(1, Math.max(0.001, k), 1));
      this.spikes.setMatrixAt(i, m);
    }
    this.spikes.instanceMatrix.needsUpdate = true;
    this.spikes.visible = h > 0.01;
  }

  private buildVent() {
    const side = this.spec.side;
    const nozzle = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.2), metal);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.04), this.glow);
    grille.position.z = 0.11;
    nozzle.add(body, grille);
    nozzle.position.copy(this.across.clone().multiplyScalar(side * (TILE / 2 - 0.1))).setY(1.15);
    nozzle.lookAt(nozzle.position.clone().addScaledVector(this.across, -side));
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(0.95, 24), scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.008;
    scorch.scale.set(this.spec.axis === "x" ? 0.9 : 1.4, this.spec.axis === "x" ? 1.4 : 0.9, 1);
    this.group.add(nozzle, scorch);
  }

  private buildWire() {
    this.beamMat = new THREE.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.beamMat.color.multiplyScalar(3);
    const len = TILE - 0.2;
    const geo = new THREE.CylinderGeometry(0.012, 0.012, len, 6, 1, true);
    geo.rotateZ(Math.PI / 2);
    this.beam = new THREE.Mesh(geo, this.beamMat);
    this.beam.position.y = 0.5;
    if (this.spec.axis === "x") this.beam.rotation.y = Math.PI / 2;
    this.group.add(this.beam);
    for (const s of [-1, 1]) {
      const em = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.14), metal);
      em.position.copy(this.across.clone().multiplyScalar(s * (TILE / 2 - 0.07))).setY(0.5);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), this.glow);
      led.position.copy(em.position).addScaledVector(this.across, -s * 0.08);
      this.group.add(em, led);
    }
    this.glow.emissive.set(0xff2030);
  }

  /** Neutralise le piège (kit). */
  disarm() {
    this.state = "off";
    this.glow.emissiveIntensity = 0;
    this.glow.emissive.set(0x000000);
    this.setSpikes(0);
    if (this.beam) this.beam.visible = false;
  }

  /** Décalages du joueur par rapport au centre : le long du couloir / en travers. */
  private offs(p: THREE.Vector3) {
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    return { a: dx * this.along.x + dz * this.along.z, c: dx * this.across.x + dz * this.across.z };
  }

  update(dt: number, env: TrapEnv) {
    if (this.state === "off") return;
    if (this.kind === "plate") this.updatePlate(dt, env);
    else if (this.kind === "vent") this.updateVent(dt, env);
    else this.updateWire(dt, env);
  }

  private updatePlate(dt: number, env: TrapEnv) {
    this.t += dt;
    const on = (p: THREE.Vector3, r: number) => Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < r;
    const warn = D.id === "easy" ? 0.8 : D.id === "medium" ? 0.65 : 0.55;
    switch (this.state) {
      case "armed":
        this.glow.emissive.set(0xff6a10);
        this.glow.emissiveIntensity = 0.25 + 0.15 * Math.sin(env.time * 2.5);
        if (on(env.player, 0.8) || env.decoys.some((d) => on(d, 0.9)) || env.robots.some((r) => !r.dead && on(r.pos, 0.9))) {
          this.state = "warn";
          this.t = 0;
          env.sound("warn", this.pos);
        }
        break;
      case "warn":
        this.glow.emissive.set(0xff1a10);
        this.glow.emissiveIntensity = Math.sin(this.t * 40) > 0 ? 2.2 : 0.4;
        if (this.t >= warn) {
          this.state = "up";
          this.t = 0;
          this.hitDone = false;
          this.robotsHit.clear();
          env.sound("spikes", this.pos);
        }
        break;
      case "up": {
        this.setSpikes(Math.min(1, this.t / 0.08));
        this.glow.emissiveIntensity = 1.2;
        if (this.t < 0.3) {
          if (!this.hitDone && on(env.player, 0.95)) {
            this.hitDone = true;
            env.damage(Math.round(14 * D.trapMul), "⚠️ Plaque à pics !");
          }
          for (const r of env.robots)
            if (!r.dead && !this.robotsHit.has(r) && on(r.pos, 1)) {
              this.robotsHit.add(r);
              r.hit();
              r.hit();
            }
        }
        if (this.t > 1) {
          this.state = "cool";
          this.t = 0;
        }
        break;
      }
      case "cool":
        this.setSpikes(Math.max(0, 1 - this.t * 2.5));
        this.glow.emissive.set(0x40ff90);
        this.glow.emissiveIntensity = 0.08;
        // ne se réarme qu'une fois la plaque libérée (pas de coups à répétition)
        if (this.t > 2.4 && !on(env.player, 1.1)) {
          this.state = "armed";
          this.t = 0;
        }
        break;
    }
  }

  private updateVent(dt: number, env: TrapEnv) {
    const P = this.spec.period;
    const tc = (env.time + this.spec.phase) % P;
    const ACTIVE = 1.2;
    const WARN = 0.85;
    const phase = tc >= P - ACTIVE ? "fire" : tc >= P - ACTIVE - WARN ? "warn" : "idle";
    const near = this.pos.distanceTo(env.player) < 16;
    if (phase !== this.phaseWas) {
      if (phase === "warn" && near) env.sound("hiss", this.pos);
      if (phase === "fire") {
        const origin = this.pos.clone().addScaledVector(this.across, this.spec.side * (TILE / 2 - 0.2));
        env.add(new FireJet(origin, this.across.clone().multiplyScalar(-this.spec.side), this.scene, ACTIVE, 0, { harmless: true, reach: 0.42, y: 1.15 }));
        if (near) env.sound("fire", this.pos);
        this.robotsHit.clear();
      }
      this.phaseWas = phase;
    }
    this.glow.emissive.set(0xff5010);
    this.glow.emissiveIntensity = phase === "fire" ? 4 : phase === "warn" ? 0.3 + 3 * ((tc - (P - ACTIVE - WARN)) / WARN) : 0.12;
    this.hitCd -= dt;
    if (phase === "fire") {
      const o = this.offs(env.player);
      if (Math.abs(o.a) < 0.95 && Math.abs(o.c) < TILE / 2 && this.hitCd <= 0) {
        this.hitCd = 0.65; // 2 coups max par jet
        env.damage(Math.round(6 * D.trapMul), "🔥 Bouche de feu !");
      }
      for (const r of env.robots) {
        if (r.dead || this.robotsHit.has(r)) continue;
        const ro = this.offs(r.pos);
        if (Math.abs(ro.a) < 0.95 && Math.abs(ro.c) < TILE / 2) {
          this.robotsHit.add(r);
          r.hit();
        }
      }
    }
  }

  private updateWire(dt: number, env: TrapEnv) {
    const o = this.offs(env.player);
    const side = Math.sign(o.a) || this.prevSide;
    const crossed = this.prevSide !== 0 && side !== this.prevSide && Math.abs(o.c) < TILE / 2 && Math.abs(o.a) < 1;
    this.prevSide = side;
    if (this.state === "cool") {
      this.t += dt;
      // après l'alarme : clignote vite puis se réarme
      this.beamMat!.opacity = Math.sin(this.t * 30) > 0 ? 0.9 : 0.1;
      if (this.t > 5) this.state = "armed";
      return;
    }
    const P = this.spec.period;
    const tc = (env.time + this.spec.phase) % P;
    const OFF = 1.4;
    const FLICK = 0.5;
    const off = tc >= P - OFF;
    const flick = !off && tc >= P - OFF - FLICK;
    const lit = !off && !(flick && Math.sin(tc * 50) > 0.2);
    this.beam!.visible = lit;
    this.beamMat!.opacity = 0.9;
    this.glow.emissiveIntensity = off ? 0.2 : 2.5;
    if (crossed && !off) {
      this.state = "cool";
      this.t = 0;
      this.beam!.visible = true;
      env.alarm(this.pos.clone());
      env.sound("alarm", this.pos);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== spikeGeo) o.geometry.dispose();
    });
    this.spikes?.dispose();
    this.glow.dispose();
    this.beamMat?.dispose();
  }
}
