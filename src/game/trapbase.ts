// ⚙️ Socle commun des pièges : machine à états fiable + dégâts centralisés.
//
//   IDLE ──► WARNING ──► ACTIVE ──► COOLDOWN ──► RESETTING ──► IDLE
//                 ▲                                   │
//                 └────────── (cycle / déclencheur) ◄──┘        DISABLED (IEM : temporaire · kit : définitif)
//
// Garanties (toutes les sous-classes en héritent) :
//  • les dégâts ne passent QUE par `strike()`, qui refuse tout coup hors de l'état ACTIVE ;
//  • au plus 1 coup par activation (ou 1 coup toutes les `every` s pour les pièges continus) → jamais de
//    perte de vie image par image ;
//  • chien de garde : aucun état d'alerte ou de danger ne peut durer indéfiniment ;
//  • le moteur vérifie la ligne de vue piège → joueur avant d'appliquer un coup (pas de dégâts à travers un mur).
import * as THREE from "three";
import { D } from "./difficulty";
import { TILE } from "./level";
import type { Robot } from "./robots";
import type { Transient } from "./traps";
import type { TrapSpec, TrapKind } from "./run";
import { tileCenter } from "./world";
import type { World } from "./world";

export type TrapState = "idle" | "warning" | "active" | "cooldown" | "resetting" | "disabled";
export type TrapSound = "ratchet" | "charge" | "zap" | "hiss" | "fire" | "grind" | "slam" | "beep" | "boom" | "lock" | "alarm" | "click" | "laser" | "spikes";

export interface TrapEnv {
  player: THREE.Vector3;
  /** étendue verticale du corps (saut / tête en bas) */
  body: { lo: number; hi: number };
  /** pieds posés au sol (ni en l'air, ni au plafond) */
  onFloor: boolean;
  decoys: THREE.Vector3[];
  robots: Robot[];
  time: number;
  world: World;
  scene: THREE.Scene;
  /** dégâts de piège : le moteur vérifie la ligne de vue puis applique (source « trap ») */
  hurt(n: number, why: string, from: THREE.Vector3): void;
  los(a: THREE.Vector3, b: THREE.Vector3): boolean;
  alarm(at: THREE.Vector3): void;
  add(t: Transient): void;
  sound(kind: TrapSound, at: THREE.Vector3, v?: number): void;
  notify(text: string, kind: "info" | "bad" | "good"): void;
}

/** Réglages par difficulté : la difficulté vient du comportement (avertissements, motifs), pas des dégâts. */
export function TD() {
  return D.id === "easy" ? { warn: 1.45, dmg: 0.85, level: 1, speed: 0.8 } : D.id === "medium" ? { warn: 1, dmg: 1, level: 2, speed: 1 } : { warn: 0.8, dmg: 1.1, level: 3, speed: 1.2 };
}

// ── ressources partagées (créées une seule fois) ──
export const metalMat = new THREE.MeshStandardMaterial({ color: 0x24262c, metalness: 0.8, roughness: 0.45 });
export const darkMetal = new THREE.MeshStandardMaterial({ color: 0x15171c, metalness: 0.7, roughness: 0.55 });
let hazardTex: THREE.CanvasTexture | null = null;
/** Bandes jaunes/noires (bord des mécanismes). */
export function hazardTexture() {
  if (hazardTex) return hazardTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#111";
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#c9a227";
  for (let i = -64; i < 128; i += 16) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 8, 0);
    g.lineTo(i + 72, 64);
    g.lineTo(i + 64, 64);
    g.fill();
  }
  hazardTex = new THREE.CanvasTexture(c);
  hazardTex.colorSpace = THREE.SRGBColorSpace;
  hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping;
  return hazardTex;
}

export abstract class Trap {
  group = new THREE.Group();
  pos: THREE.Vector3;
  state: TrapState = "idle";
  /** temps passé dans l'état courant */
  st = 0;
  /** nom affiché + conseil (découverte) */
  abstract readonly name: string;
  abstract readonly tip: string;
  /** sensible à l'IEM (électronique) · désamorçable au kit · destructible au laser */
  emp = false;
  kit = false;
  shootable = false;
  discovered = false;
  /** pièges reliés : se réveillent quand celui-ci se déclenche (séquences) */
  links: Trap[] = [];
  protected along: THREE.Vector3;
  protected across: THREE.Vector3;
  protected hitInCycle = false;
  private hitCd = 0;
  protected disabledT = 0;
  protected readonly td = TD();

  constructor(
    public spec: TrapSpec,
    protected scene: THREE.Scene,
  ) {
    this.pos = tileCenter(spec.x, spec.y);
    this.along = spec.axis === "x" ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    this.across = spec.axis === "x" ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    this.group.position.copy(this.pos);
    scene.add(this.group);
  }

  get kind(): TrapKind {
    return this.spec.kind;
  }
  /** encore en service (pas neutralisé définitivement) */
  get armed() {
    return !(this.state === "disabled" && this.disabledT === Infinity);
  }
  get dangerous() {
    return this.state === "active";
  }

  /** Changement d'état (unique point d'entrée : pas de timers parallèles). */
  go(s: TrapState, env: TrapEnv) {
    if (s === this.state) return;
    const prev = this.state;
    this.state = s;
    this.st = 0;
    if (s === "active") this.hitInCycle = false;
    this.enter(s, prev, env);
  }
  /** Réaction visuelle / sonore à l'entrée d'un état. */
  protected enter(_s: TrapState, _prev: TrapState, _env: TrapEnv) {}
  /** Logique propre au piège (transitions). */
  protected abstract tick(dt: number, env: TrapEnv): void;
  /** Animation (appelée à chaque image, même désactivé). */
  protected abstract visual(dt: number, env: TrapEnv): void;

  update(dt: number, env: TrapEnv) {
    this.st += dt;
    this.hitCd = Math.max(0, this.hitCd - dt);
    if (this.state === "disabled") {
      if (this.disabledT !== Infinity) {
        this.disabledT -= dt;
        if (this.disabledT <= 0) this.go("resetting", env);
      }
    } else {
      // chien de garde : rien ne reste en alerte / dangereux indéfiniment
      if ((this.state === "active" || this.state === "warning") && this.st > 8) this.go("cooldown", env);
      this.tick(dt, env);
    }
    this.visual(dt, env);
  }

  /**
   * Seul chemin vers des dégâts. Refuse hors ACTIVE ; 1 coup par activation, ou 1 coup toutes les `every` s.
   */
  protected strike(env: TrapEnv, n: number, why: string, every = 0) {
    if (this.state !== "active" || this.hitCd > 0) return false;
    if (every === 0 && this.hitInCycle) return false;
    this.hitInCycle = true;
    this.hitCd = every || 0.8;
    env.hurt(Math.max(1, Math.round(n * this.td.dmg)), why, this.pos);
    return true;
  }

  /** Réveil par un piège voisin relié (séquence). */
  poke(env: TrapEnv) {
    if (this.state === "idle") this.go("warning", env);
  }
  protected fireLinks(env: TrapEnv) {
    for (const t of this.links) t.poke(env);
  }

  /** IEM / flash : coupure temporaire (si électronique). */
  stun(t: number, env: TrapEnv) {
    if (!this.emp || !this.armed) return false;
    this.disabledT = t;
    this.state = "idle"; // force le passage par enter("disabled")
    this.go("disabled", env);
    return true;
  }
  /** Kit de désamorçage : neutralisation définitive. */
  disarm(env: TrapEnv) {
    if (!this.kit || !this.armed) return false;
    this.disabledT = Infinity;
    this.go("disabled", env);
    return true;
  }

  /** Hors service pour de bon (mine qui a sauté, caméra détruite). */
  protected retire(env: TrapEnv) {
    this.disabledT = Infinity;
    this.go("disabled", env);
  }

  /** Décalages d'un point / au centre : le long du couloir (a) et en travers (c). */
  protected offs(p: THREE.Vector3) {
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    return { a: dx * this.along.x + dz * this.along.z, c: dx * this.across.x + dz * this.across.z };
  }
  /** Le point est-il dans la bande du piège (|a| < halfA, toute la largeur du couloir) ? */
  protected inStrip(p: THREE.Vector3, halfA: number) {
    const o = this.offs(p);
    return Math.abs(o.a) < halfA && Math.abs(o.c) < TILE / 2;
  }

  /** Collision physique optionnelle (pilier, bloc écraseur). */
  collide?(p: THREE.Vector3, r: number): void;
  /** Cible pour le pistolet laser (mine, caméra) : distance le long du rayon ou null. */
  rayHit?(o: THREE.Vector3, d: THREE.Vector3): number | null;
  onShot?(env: TrapEnv): void;

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
        if (!(o.geometry.userData as { shared?: boolean }).shared) o.geometry.dispose();
        const m = o.material as THREE.Material;
        if (!(m.userData as { shared?: boolean }).shared) m.dispose();
      }
    });
  }
}

metalMat.userData.shared = true;
darkMetal.userData.shared = true;
