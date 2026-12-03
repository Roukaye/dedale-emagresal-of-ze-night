// 🚪 Portes : 5 styles × 5 poignées × 8 couleurs, charnière physique (élan + frottement),
// ouverture "à la main" en tirant la souris (comme Amnesia).
import * as THREE from "three";
import { DoorSpec, DoorStyle, HandleStyle, TILE, WALL_H } from "./level";
import { CFG } from "./config";
import { concreteTexture, metalTexture, woodTexture } from "./textures";
import { World, tileCenter } from "./world";
import { mergeByMaterial } from "./merge";

const HALF = CFG.DOOR_W / 2;
const SIDE_W = (TILE - CFG.DOOR_W) / 2; // 0.85

const iron = new THREE.MeshStandardMaterial({ color: 0x2b2b2e, metalness: 0.85, roughness: 0.45 });
const brass = new THREE.MeshStandardMaterial({ color: 0x8a6a2c, metalness: 0.9, roughness: 0.3 });
const darkWood = new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.8 });
let frameMat: THREE.MeshStandardMaterial | null = null;

function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function numberDecal(n: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.font = "bold 70px 'Courier New', monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(230,225,210,0.85)";
  const txt = String(n + 1).padStart(2, "0");
  ctx.fillText(txt, 64, 60);
  // coulures de peinture
  for (let i = 0; i < 5; i++) {
    const x = 30 + Math.random() * 70;
    ctx.fillRect(x, 75, 2 + Math.random() * 2, 10 + Math.random() * 30);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}

export class Door {
  frame = new THREE.Group();
  leaf = new THREE.Group();
  proxy: THREE.Mesh;
  center: THREE.Vector3;
  hinge: THREE.Vector3;
  /** direction du battant fermé (le long de l'ouverture) */
  d: THREE.Vector3;
  /** normale (direction du couloir) */
  n: THREE.Vector3;
  base: number;
  /** signe de θ qui fait avancer le bout du battant vers +n */
  openSign: number;
  theta = 0;
  omega = 0;
  triggered = false;
  thickness: number;
  light?: { on: boolean; intensity: number };
  private latched = true;

  constructor(public spec: DoorSpec, scene: THREE.Scene, world: World) {
    this.center = tileCenter(spec.x, spec.y);
    if (spec.axis === "x") {
      this.n = new THREE.Vector3(1, 0, 0);
      this.d = new THREE.Vector3(0, 0, 1);
      this.base = -Math.PI / 2;
    } else {
      this.n = new THREE.Vector3(0, 0, 1);
      this.d = new THREE.Vector3(1, 0, 0);
      this.base = 0;
    }
    this.hinge = this.center.clone().addScaledVector(this.d, -HALF);
    const r = this.base + 0.1;
    this.openSign = Math.sign(Math.cos(r) * this.n.x - Math.sin(r) * this.n.z) || 1;

    this.thickness = spec.style === "vault" ? 0.16 : spec.style === "bars" ? 0.06 : 0.07;
    this.buildFrame(world);
    this.buildLeaf();
    mergeByMaterial(this.frame);
    mergeByMaterial(this.leaf);
    this.proxy = new THREE.Mesh(
      new THREE.BoxGeometry(CFG.DOOR_W - 0.02, CFG.DOOR_H - 0.02, Math.max(0.12, this.thickness)),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.proxy.position.set(HALF, CFG.DOOR_H / 2, 0);
    this.proxy.userData.door = this;
    this.leaf.add(this.proxy);
    this.leaf.position.copy(this.hinge);
    this.leaf.rotation.y = this.base;
    scene.add(this.frame, this.leaf);
  }

  private buildFrame(world: World) {
    if (!frameMat) {
      const t = concreteTexture(23);
      frameMat = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 2, roughness: 0.9 });
    }
    const f = this.frame;
    f.position.copy(this.center);
    f.rotation.y = this.base;
    const depth = 0.4;
    const sx = HALF + SIDE_W / 2;
    f.add(box(SIDE_W, WALL_H, depth, frameMat, -sx, WALL_H / 2, 0));
    f.add(box(SIDE_W, WALL_H, depth, frameMat, sx, WALL_H / 2, 0));
    const lh = WALL_H - CFG.DOOR_H;
    f.add(box(CFG.DOOR_W, lh, depth, frameMat, 0, CFG.DOOR_H + lh / 2, 0));
    // chambranle sombre
    const cas = this.spec.style === "metal" || this.spec.style === "vault" || this.spec.style === "bars" ? iron : darkWood;
    f.add(box(0.09, CFG.DOOR_H + 0.09, depth + 0.06, cas, -HALF - 0.045, (CFG.DOOR_H + 0.09) / 2, 0));
    f.add(box(0.09, CFG.DOOR_H + 0.09, depth + 0.06, cas, HALF + 0.045, (CFG.DOOR_H + 0.09) / 2, 0));
    f.add(box(CFG.DOOR_W + 0.18, 0.09, depth + 0.06, cas, 0, CFG.DOOR_H + 0.045, 0));

    // petite lampe-cage au-dessus de la porte (rouge vacillante une fois sur deux)
    const red = this.spec.id % 2 === 0;
    for (const side of [-1, 1]) {
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: red ? 0xff2010 : 0xffc070, emissiveIntensity: 3 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), bulbMat);
      bulb.position.set(0, CFG.DOOR_H + 0.32, side * (depth / 2 + 0.1));
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x111111, wireframe: true }));
      cage.position.copy(bulb.position);
      f.add(bulb, cage);
      if (side === 1) {
        const p = this.center.clone().add(new THREE.Vector3(0, CFG.DOOR_H + 0.32, 0));
        world.sources.push({
          pos: p,
          color: new THREE.Color(red ? 0xff2a12 : 0xffc070),
          intensity: red ? 10 : 8,
          distance: 7,
          flicker: red ? 1 : 0.3,
          on: true,
          cur: 0,
          bulb: bulbMat,
          seed: this.spec.id * 7.1,
        });
      }
    }
  }

  private buildLeaf() {
    const { style, color, id } = this.spec;
    const W = CFG.DOOR_W - 0.02;
    const H = CFG.DOOR_H - 0.02;
    const t = this.thickness;
    const cx = HALF;
    const cy = CFG.DOOR_H / 2;
    const L = this.leaf;
    const both = (fn: (s: number) => void) => [1, -1].forEach(fn);

    if (style === "wood") {
      const mat = new THREE.MeshStandardMaterial({ map: woodTexture(color, id), roughness: 0.75 });
      L.add(box(W, H, t, mat, cx, cy, 0));
      both((s) => {
        for (const px of [0.33, 0.97])
          for (const py of [0.62, 1.66]) L.add(box(0.46, py > 1 ? 0.95 : 0.85, 0.025, mat, px, py, s * (t / 2 + 0.012)));
      });
    } else if (style === "metal") {
      const mat = new THREE.MeshStandardMaterial({ map: metalTexture(color, id), metalness: 0.75, roughness: 0.5 });
      L.add(box(W, H, t, mat, cx, cy, 0));
      const rivet = new THREE.SphereGeometry(0.018, 6, 4);
      both((s) => {
        for (const by of [0.35, 1.15, 1.95]) L.add(box(W, 0.12, 0.02, mat, cx, by, s * (t / 2 + 0.01)));
        L.add(box(0.36, 0.08, 0.03, new THREE.MeshStandardMaterial({ color: 0x050505 }), cx, 1.75, s * (t / 2 + 0.01)));
        const count = 40;
        const inst = new THREE.InstancedMesh(rivet, iron, count);
        const m = new THREE.Matrix4();
        for (let i = 0; i < count; i++) {
          const k = i / count;
          let x: number, y: number;
          if (k < 0.3) [x, y] = [0.06, 0.06 + (k / 0.3) * (H - 0.12)];
          else if (k < 0.5) [x, y] = [0.06 + ((k - 0.3) / 0.2) * (W - 0.12), H - 0.06];
          else if (k < 0.8) [x, y] = [W - 0.06, H - 0.06 - ((k - 0.5) / 0.3) * (H - 0.12)];
          else [x, y] = [W - 0.06 - ((k - 0.8) / 0.2) * (W - 0.12), 0.06];
          m.makeTranslation(x + 0.01, y + 0.01, s * (t / 2 + 0.01));
          inst.setMatrixAt(i, m);
        }
        L.add(inst);
      });
    } else if (style === "bars") {
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.6), metalness: 0.9, roughness: 0.55 });
      L.add(box(0.07, H, 0.07, mat, 0.04, cy, 0));
      L.add(box(0.07, H, 0.07, mat, W - 0.03, cy, 0));
      L.add(box(W, 0.07, 0.07, mat, cx, 0.05, 0));
      L.add(box(W, 0.07, 0.07, mat, cx, H - 0.03, 0));
      L.add(box(W, 0.06, 0.06, mat, cx, 0.9, 0));
      L.add(box(W, 0.06, 0.06, mat, cx, 1.7, 0));
      const bar = new THREE.CylinderGeometry(0.018, 0.018, H, 8);
      for (let x = 0.17; x < W - 0.05; x += 0.13) {
        const b = new THREE.Mesh(bar, mat);
        b.position.set(x, cy, 0);
        b.castShadow = true;
        L.add(b);
      }
    } else if (style === "planks") {
      const base = new THREE.MeshStandardMaterial({ map: woodTexture("#1d140c", id + 5), roughness: 0.9 });
      L.add(box(W, H, t, base, cx, cy, 0));
      const plankMat = new THREE.MeshStandardMaterial({ map: woodTexture(color, id + 9), roughness: 0.85 });
      both((s) => {
        for (let i = 0; i < 6; i++) {
          const p = box(W + 0.06 * Math.sin(i * 3), 0.2, 0.035, plankMat, cx + (i % 2 ? 0.02 : -0.02), 0.25 + i * 0.37, s * (t / 2 + 0.02));
          p.rotation.z = (i % 3 - 1) * 0.03;
          L.add(p);
        }
        const diag = box(Math.hypot(W, H) * 0.92, 0.18, 0.035, plankMat, cx, cy, s * (t / 2 + 0.05));
        diag.rotation.z = Math.atan2(H, W) * (s > 0 ? 1 : -1);
        L.add(diag);
      });
    } else {
      // vault : coffre-fort épais, gros boulons et volant central
      const mat = new THREE.MeshStandardMaterial({ map: metalTexture(color, id), metalness: 0.9, roughness: 0.35 });
      L.add(box(W, H, t, mat, cx, cy, 0));
      both((s) => {
        const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 10, 32), iron);
        wheel.position.set(cx, 1.25, s * (t / 2 + 0.06));
        L.add(wheel);
        for (let a = 0; a < 3; a++) {
          const sp = box(0.56, 0.035, 0.035, iron, cx, 1.25, s * (t / 2 + 0.06));
          sp.rotation.z = (a * Math.PI) / 3;
          L.add(sp);
        }
        const bolt = new THREE.CylinderGeometry(0.035, 0.035, 0.04, 10);
        for (let i = 0; i < 10; i++) {
          const b = new THREE.Mesh(bolt, brass);
          b.rotation.x = Math.PI / 2;
          const k = (i / 10) * Math.PI * 2;
          b.position.set(cx + Math.cos(k) * 0.5, cy + Math.sin(k) * 0.9, s * (t / 2 + 0.01));
          L.add(b);
        }
      });
      for (const y of [0.4, 1.9]) {
        const h = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), iron);
        h.position.set(0, y, 0);
        L.add(h);
      }
    }

    if (style !== "bars") {
      const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), numberDecal(id));
      dec.position.set(cx, 2.0, t / 2 + 0.03);
      L.add(dec);
      const dec2 = dec.clone();
      dec2.position.z = -(t / 2 + 0.03);
      dec2.rotation.y = Math.PI;
      L.add(dec2);
    }
    both((s) => L.add(this.makeHandle(this.spec.handle, s, t)));
  }

  private makeHandle(h: HandleStyle, s: number, t: number) {
    const g = new THREE.Group();
    const z = s * (t / 2 + 0.005);
    const mat = this.spec.id % 3 === 0 ? iron : brass;
    const x = CFG.DOOR_W - 0.17;
    const y = 1.0;
    const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.015, 16), mat);
    rose.rotation.x = Math.PI / 2;
    rose.position.set(x, y, z);
    if (h === "lever") {
      g.add(rose);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.06, 8), mat);
      neck.rotation.x = Math.PI / 2;
      neck.position.set(x, y, z + s * 0.03);
      const lev = box(0.15, 0.022, 0.022, mat, x - 0.065, y, z + s * 0.06);
      g.add(neck, lev);
    } else if (h === "knob") {
      g.add(rose);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8), mat);
      neck.rotation.x = Math.PI / 2;
      neck.position.set(x, y, z + s * 0.025);
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.036, 16, 12), mat);
      k.position.set(x, y, z + s * 0.065);
      g.add(neck, k);
    } else if (h === "ring") {
      const plate = box(0.08, 0.12, 0.012, mat, x, y + 0.04, z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 8, 24), mat);
      ring.position.set(x, y - 0.03, z + s * 0.02);
      ring.rotation.x = s * 0.25;
      g.add(plate, ring);
    } else if (h === "bar") {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.85, 10), mat);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(x - 0.38, y, z + s * 0.08);
      for (const px of [x - 0.75, x]) g.add(box(0.03, 0.05, 0.08, mat, px, y, z + s * 0.04));
      g.add(bar);
    } else {
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.012, 8, 24), mat);
      wheel.position.set(x - 0.02, y, z + s * 0.05);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 8), mat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(x - 0.02, y, z + s * 0.025);
      g.add(wheel, hub);
      for (let a = 0; a < 2; a++) {
        const sp = box(0.18, 0.012, 0.012, mat, x - 0.02, y, z + s * 0.05);
        sp.rotation.z = (a * Math.PI) / 2;
        g.add(sp);
      }
    }
    g.traverse((o) => (o.castShadow = true));
    return g;
  }

  /** Position du bord libre du battant. */
  tip(theta = this.theta) {
    const r = this.base + theta;
    return new THREE.Vector3(this.hinge.x + CFG.DOOR_W * Math.cos(r), 0, this.hinge.z - CFG.DOOR_W * Math.sin(r));
  }

  /** De quel côté de la porte se trouve un point : +1 / -1 (le long de n). */
  side(p: THREE.Vector3) {
    return Math.sign((p.x - this.center.x) * this.n.x + (p.z - this.center.z) * this.n.z) || 1;
  }

  /** θ positif/négatif qui "pousse" la porte loin d'un joueur placé en p. */
  pushSign(p: THREE.Vector3) {
    return -this.side(p) * this.openSign;
  }

  get isOpen() {
    return Math.abs(this.theta) > 0.6;
  }

  /**
   * Intègre la rotation. `blocked(θ)` dit si le battant à l'angle θ toucherait le joueur.
   * Renvoie l'événement "première ouverture" pour déclencher l'effet + l'intensité du grincement.
   */
  update(dt: number, blocked: (theta: number) => boolean): { triggered: boolean; creak: number; latch: boolean } {
    this.omega *= Math.exp(-CFG.DOOR_FRICTION * dt);
    let latch = false;
    if (Math.abs(this.omega) < 0.002) this.omega = 0;
    if (this.omega !== 0) {
      let next = this.theta + this.omega * dt;
      if (Math.abs(next) > CFG.DOOR_MAX) {
        next = Math.sign(next) * CFG.DOOR_MAX;
        this.omega *= -0.25; // petit rebond contre la butée
      }
      if (blocked(next)) {
        this.omega *= -0.15;
      } else {
        if (this.latched && Math.abs(next) > 0.05) {
          this.latched = false;
          latch = true;
        }
        this.theta = next;
      }
    }
    if (Math.abs(this.theta) < 0.03 && Math.abs(this.omega) < 0.2 && !this.latched) {
      this.latched = true;
      this.theta = 0;
      this.omega = 0;
      latch = true;
    }
    this.leaf.rotation.y = this.base + this.theta;
    let triggered = false;
    if (!this.triggered && Math.abs(this.theta) > CFG.DOOR_TRIGGER) {
      this.triggered = true;
      triggered = true;
    }
    return { triggered, creak: Math.min(1, Math.abs(this.omega) / 1.6), latch };
  }

  /** Segments de collision (en 2D xz) : 2 montants + le battant. */
  segments(): { a: THREE.Vector3; b: THREE.Vector3; r: number }[] {
    const c = this.center;
    const outer = TILE / 2;
    return [
      { a: c.clone().addScaledVector(this.d, -HALF - 0.03), b: c.clone().addScaledVector(this.d, -outer), r: 0.2 },
      { a: c.clone().addScaledVector(this.d, HALF + 0.03), b: c.clone().addScaledVector(this.d, outer), r: 0.2 },
      { a: this.hinge.clone(), b: this.tip(), r: this.thickness / 2 + 0.02 },
    ];
  }
}

export function buildDoors(specs: DoorSpec[], scene: THREE.Scene, world: World) {
  return specs.map((s) => new Door(s, scene, world));
}

export type { DoorStyle };
