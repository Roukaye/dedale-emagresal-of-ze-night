// 🎒 Objets à ramasser (modèles procéduraux) + leurre lancé.
// Ramasser : touche F (ordinateur) ou bouton RAMASSER (tactile) — jamais lié aux portes.
import * as THREE from "three";
import { CFG } from "./config";
import type { ItemKind } from "./run";
import { tileCenter } from "./world";
import type { Transient } from "./traps";

/** Objets gardés dans l'inventaire (la charge de bouclier s'applique tout de suite). */
export type InvKind = Exclude<ItemKind, "shield">;
export const INV_KINDS: InvKind[] = ["emp", "uv", "decoy", "kit", "key"];

export const ITEM_INFO: Record<ItemKind, { icon: string; label: string; desc: string; color: number; max: number }> = {
  emp: { icon: "📡", label: "IEM", desc: "Paralyse les robots (5 s) et coupe les pièges électroniques (8 s) autour de toi", color: 0x3dfcff, max: 2 },
  uv: { icon: "✨", label: "Flash UV", desc: "Bannit les fantômes, aveugle robots et caméras devant toi", color: 0xb06bff, max: 3 },
  decoy: { icon: "🔔", label: "Leurre", desc: "Lancé devant toi : attire robots et fantômes 8 s, déclenche mines et dalles piégées", color: 0xffcf3d, max: 2 },
  kit: { icon: "🧰", label: "Kit de désamorçage", desc: "Neutralise un piège à moins de 3 m (pas les écraseurs, lasers rotatifs, caméras)", color: 0x3dff7a, max: 2 },
  shield: { icon: "🛡️", label: "Charge de bouclier", desc: "+1 charge de bouclier", color: 0x7fd8ff, max: CFG.SHIELD_HITS },
  key: { icon: "🗝️", label: "Carte d'accès", desc: "Ouvre une porte verrouillée 🔒", color: 0xff9a3d, max: 3 },
};

let shared: { ring: THREE.RingGeometry; beam: THREE.CylinderGeometry } | null = null;
const mats = new Map<string, THREE.Material>();
function mat(id: string, make: () => THREE.Material) {
  let m = mats.get(id);
  if (!m) mats.set(id, (m = make()));
  return m;
}
const emissive = (c: number, k = 2.5) => mat(`e${c}${k}`, () => new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: k, roughness: 0.4 }));
const shell = () => mat("shell", () => new THREE.MeshStandardMaterial({ color: 0x2a2d35, metalness: 0.75, roughness: 0.35 }));

/** Petit modèle 3D propre à chaque objet. */
function model(kind: ItemKind): THREE.Group {
  const g = new THREE.Group();
  const c = ITEM_INFO[kind].color;
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  switch (kind) {
    case "emp": {
      add(new THREE.CylinderGeometry(0.14, 0.14, 0.12, 16), shell());
      add(new THREE.SphereGeometry(0.08, 12, 10), emissive(c, 3), 0, 0.1);
      const r = add(new THREE.TorusGeometry(0.2, 0.018, 8, 28), emissive(c, 2));
      r.rotation.x = Math.PI / 2;
      break;
    }
    case "uv": {
      add(new THREE.CylinderGeometry(0.06, 0.05, 0.26, 12), shell());
      add(new THREE.CylinderGeometry(0.11, 0.07, 0.08, 16), shell(), 0, 0.16);
      add(new THREE.CircleGeometry(0.1, 16), emissive(c, 4), 0, 0.201).rotation.x = -Math.PI / 2;
      break;
    }
    case "decoy": {
      add(new THREE.BoxGeometry(0.22, 0.14, 0.12), shell());
      add(new THREE.SphereGeometry(0.035, 8, 6), emissive(c, 4), 0.06, 0.08, 0);
      add(new THREE.CylinderGeometry(0.008, 0.008, 0.18), shell(), -0.07, 0.15, 0);
      break;
    }
    case "kit": {
      add(new THREE.BoxGeometry(0.3, 0.18, 0.16), mat("kitbox", () => new THREE.MeshStandardMaterial({ color: 0x1f7a3c, roughness: 0.5 })));
      add(new THREE.BoxGeometry(0.16, 0.04, 0.17), emissive(0xffffff, 1.5), 0, 0, 0.002);
      add(new THREE.BoxGeometry(0.04, 0.14, 0.17), emissive(0xffffff, 1.5), 0, 0, 0.002);
      break;
    }
    case "shield": {
      const hex = add(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 6), emissive(c, 1.6));
      hex.rotation.x = Math.PI / 2;
      const inner = add(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 6), shell());
      inner.rotation.x = Math.PI / 2;
      break;
    }
    case "key": {
      add(new THREE.BoxGeometry(0.26, 0.16, 0.015), emissive(c, 1.4));
      add(new THREE.BoxGeometry(0.2, 0.03, 0.02), shell(), 0, 0.03, 0);
      break;
    }
  }
  return g;
}

export class Pickup {
  group = new THREE.Group();
  pos: THREE.Vector3;
  taken = false;
  private item: THREE.Group;
  private ringMat: THREE.MeshBasicMaterial;
  private beamMat: THREE.MeshBasicMaterial;
  private phase: number;

  constructor(x: number, y: number, public kind: ItemKind, private scene: THREE.Scene) {
    shared ??= { ring: new THREE.RingGeometry(0.32, 0.42, 32), beam: new THREE.CylinderGeometry(0.05, 0.25, 2.2, 12, 1, true) };
    this.pos = tileCenter(x, y);
    this.phase = (x * 13 + y * 7) % 10;
    const c = ITEM_INFO[kind].color;
    this.ringMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8, toneMapped: false, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(shared.ring, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    // colonne de lumière douce : on repère l'objet de loin
    this.beamMat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(shared.beam, this.beamMat);
    beam.position.y = 1.1;
    this.item = model(kind);
    this.item.position.y = 1;
    this.group.add(ring, beam, this.item);
    this.group.position.copy(this.pos);
    scene.add(this.group);
  }

  update(time: number, near: boolean, dist: number) {
    if (this.taken) return;
    this.item.rotation.y = time * 1.4 + this.phase;
    this.item.position.y = 1 + Math.sin(time * 2 + this.phase) * 0.06;
    const k = near ? 0.75 : 0.45 + 0.25 * Math.sin(time * 3 + this.phase);
    this.ringMat.opacity = k;
    // colonne visible de loin, discrète de près (pas d'éblouissement)
    this.beamMat.opacity = 0.11 * THREE.MathUtils.clamp((dist - 1.5) / 5, 0.08, 1);
    this.item.scale.setScalar(near ? 1.15 : 1);
  }

  take() {
    this.taken = true;
    this.group.visible = false;
  }

  dispose() {
    this.scene.remove(this.group);
    this.ringMat.dispose();
    this.beamMat.dispose();
    this.item.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

/** Leurre lancé : bipe et clignote pendant `life` secondes. */
export class Decoy implements Transient {
  done = false;
  t = 0;
  private g: THREE.Group;
  private led: THREE.MeshStandardMaterial;
  beepT = 0;
  constructor(public pos: THREE.Vector3, scene: THREE.Scene, public life = 8) {
    this.g = model("decoy");
    this.led = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xffcf3d, emissiveIntensity: 4 });
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), this.led);
    blink.position.y = 0.16;
    this.g.add(blink);
    this.g.position.copy(pos).setY(0.08);
    scene.add(this.g);
  }
  get active() {
    return !this.done && this.t < this.life;
  }
  update(dt: number) {
    this.t += dt;
    this.beepT -= dt;
    this.led.emissiveIntensity = Math.sin(this.t * 12) > 0 ? 5 : 0.2;
    this.g.rotation.y += dt * 0.5;
    if (this.t > this.life) this.done = true;
  }
  dispose(scene: THREE.Scene) {
    scene.remove(this.g);
    this.led.dispose();
    this.g.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
