// 🔒 Serrures spéciales (quelques portes seulement — la plupart restent instantanées).
//  • Verrou à impulsion : le voyant passe au VERT un court instant (bip) → ouvre à ce moment-là.
//  • Code rythmique : 3 impulsions réussies d'affilée (les 3 voyants se remplissent).
//  • Carte d'accès : il faut une 🗝️ carte trouvée dans le labyrinthe (porte annexe = récompense).
// RÈGLE : un raté ne coûte RIEN (ni vie, ni temps, ni alerte). La porte reste fermée, on réessaie aussitôt.
import * as THREE from "three";
import { CFG } from "./config";
import { D } from "./difficulty";
import type { Door } from "./doors";
import { TILE } from "./level";
import type { LockKind } from "./run";

export type LockResult = "open" | "progress" | "fail" | "needKey" | "jammed";

const panelMat = new THREE.MeshStandardMaterial({ color: 0x1a1c22, metalness: 0.7, roughness: 0.4 });

export class DoorLock {
  unlocked = false;
  progress = 0;
  private jamT = 0;
  private t = 0;
  private wasGreen = false;
  private group = new THREE.Group();
  private bar: THREE.MeshStandardMaterial;
  private leds: THREE.MeshStandardMaterial[] = [];
  private period: number;
  private window: number;

  constructor(public door: Door, public kind: LockKind, private scene: THREE.Scene, phase: number) {
    this.t = phase;
    const easy = D.id === "easy";
    const hard = D.id === "hard";
    this.period = kind === "rhythm" ? 1.15 : 1.7;
    this.window = kind === "rhythm" ? (easy ? 0.42 : hard ? 0.3 : 0.36) : easy ? 0.6 : hard ? 0.4 : 0.5;
    this.bar = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xff2020, emissiveIntensity: 2.5 });
    for (let i = 0; i < 3; i++) this.leds.push(new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x333333, emissiveIntensity: 1 }));
    // un boîtier de chaque côté de la porte, sur le montant côté poignée
    const sideW = (TILE - CFG.DOOR_W) / 2;
    for (const s of [-1, 1]) {
      const p = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, 0.05), panelMat);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.02), this.bar);
      bar.position.set(0, 0.16, 0.03);
      p.add(box, bar);
      if (kind === "key") {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.02), new THREE.MeshBasicMaterial({ color: 0x000000 }));
        slot.position.set(0, -0.06, 0.03);
        p.add(slot);
      } else
        this.leds.forEach((m, i) => {
          const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), m);
          led.position.set((i - 1) * 0.08, -0.06, 0.03);
          p.add(led);
        });
      p.position.copy(door.center).addScaledVector(door.d, CFG.DOOR_W / 2 + sideW * 0.45).addScaledVector(door.n, s * 0.22).setY(1.35);
      p.lookAt(p.position.clone().addScaledVector(door.n, s));
      this.group.add(p);
    }
    if (kind === "key") this.bar.emissive.set(0xff9a3d);
    scene.add(this.group);
  }

  get green() {
    return (this.t % this.period) < this.window;
  }

  get label() {
    return this.kind === "key" ? "🔒 Porte verrouillée : carte d'accès 🗝️" : this.kind === "rhythm" ? `🔒 Code rythmique ${this.progress}/3 : ouvre quand le voyant est VERT` : "🔒 Verrou : ouvre quand le voyant est VERT";
  }

  /** Renvoie true au moment où le voyant passe au vert (pour le bip). */
  update(dt: number): boolean {
    if (this.unlocked) return false;
    this.t += dt;
    this.jamT = Math.max(0, this.jamT - dt);
    if (this.kind === "key") {
      this.bar.emissiveIntensity = 1.5 + Math.sin(this.t * 3);
      return false;
    }
    const g = this.green && this.jamT <= 0;
    this.bar.emissive.set(this.jamT > 0 ? 0x552200 : g ? 0x30ff70 : 0xff2020);
    this.bar.emissiveIntensity = g ? 4 : 2;
    this.leds.forEach((m, i) => {
      m.emissive.set(i < this.progress ? 0x30ff70 : 0x333333);
      m.emissiveIntensity = i < this.progress ? 3 : 1;
    });
    const beep = g && !this.wasGreen;
    this.wasGreen = g;
    return beep;
  }

  tryOpen(hasKey: boolean): LockResult {
    if (this.unlocked) return "open";
    if (this.kind === "key") {
      if (!hasKey) return "needKey";
      return this.unlock();
    }
    if (this.jamT > 0) return "jammed";
    if (this.green) {
      if (this.kind === "timing") return this.unlock();
      this.progress++;
      if (this.progress >= 3) return this.unlock();
      this.t = this.t - (this.t % this.period) + this.window; // une impulsion = un succès
      return "progress";
    }
    this.progress = 0;
    this.jamT = 0.35; // anti-martèlement très court, sans pénalité
    return "fail";
  }

  private unlock(): LockResult {
    this.unlocked = true;
    this.progress = 3;
    this.bar.emissive.set(0x30ff70);
    this.bar.emissiveIntensity = 3;
    this.leds.forEach((m) => {
      m.emissive.set(0x30ff70);
      m.emissiveIntensity = 3;
    });
    return "open";
  }

  dispose() {
    this.scene.remove(this.group);
    this.bar.dispose();
    this.leds.forEach((m) => m.dispose());
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
