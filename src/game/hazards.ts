// 🟪 Dalles mystère (Moyen / Difficile) et 👻 fantômes (Difficile).
// Une dalle ne révèle pas son effet : piège (vie, points, temps) ou bonus (bouclier, laser, soin).
// Les fantômes traversent les murs, approchent lentement et fuient la lampe torche.
import * as THREE from "three";
import type { PadEffect } from "./difficulty";
import type { GhostKind } from "./run";
import { tileCenter } from "./world";

function glyphTexture(text: string, color: string) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.font = "bold 96px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.fillStyle = color;
  ctx.fillText(text, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let padShared: { ring: THREE.RingGeometry; disc: THREE.CircleGeometry; q: THREE.Texture } | null = null;

export class Pad {
  used = false;
  group = new THREE.Group();
  pos: THREE.Vector3;
  private ringMat: THREE.MeshBasicMaterial;
  private discMat: THREE.MeshStandardMaterial;
  private glyph: THREE.Sprite;
  private phase = Math.random() * 10;

  constructor(x: number, y: number, public effect: PadEffect, scene: THREE.Scene) {
    padShared ??= {
      ring: new THREE.RingGeometry(0.62, 0.8, 40),
      disc: new THREE.CircleGeometry(0.62, 40),
      q: glyphTexture("?", "#d9a8ff"),
    };
    this.pos = tileCenter(x, y);
    this.discMat = new THREE.MeshStandardMaterial({ color: 0x2a2140, metalness: 0.7, roughness: 0.35, emissive: 0x3a1460, emissiveIntensity: 0.6 });
    const disc = new THREE.Mesh(padShared.disc, this.discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.015;
    disc.receiveShadow = true;
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xc070ff, transparent: true, opacity: 0.9, toneMapped: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(padShared.ring, this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.glyph = new THREE.Sprite(new THREE.SpriteMaterial({ map: padShared.q, transparent: true, depthWrite: false, toneMapped: false }));
    this.glyph.scale.set(0.55, 0.55, 1);
    this.glyph.position.y = 0.75;
    this.group.add(disc, ring, this.glyph);
    this.group.position.copy(this.pos);
    scene.add(this.group);
  }

  update(time: number) {
    if (this.used) return;
    const k = 0.6 + 0.4 * Math.sin(time * 3 + this.phase);
    this.ringMat.opacity = 0.55 + 0.4 * k;
    this.ringMat.color.setHSL(0.78 + 0.08 * Math.sin(time * 0.7 + this.phase), 1, 0.6);
    this.glyph.position.y = 0.75 + Math.sin(time * 2 + this.phase) * 0.08;
  }

  consume(good: boolean) {
    this.used = true;
    this.glyph.visible = false;
    this.ringMat.color.set(good ? 0x2a6a3a : 0x6a2a2a);
    this.ringMat.opacity = 0.35;
    this.discMat.emissiveIntensity = 0.05;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.group);
    this.ringMat.dispose();
    this.discMat.dispose();
    this.glyph.material.dispose();
  }
}

// ───────────────────────── Fantômes ─────────────────────────
let ghostGeo: { body: THREE.CylinderGeometry; head: THREE.SphereGeometry; eye: THREE.SphereGeometry } | null = null;

export type GhostEvent = "touch" | "banished" | null;

export class Ghost {
  group = new THREE.Group();
  pos: THREE.Vector3;
  home: THREE.Vector3;
  active = false;
  /** visibilité 0..1 (apparition / disparition en fondu, jamais de "pop") */
  vis = 0;
  private gone = 0; // > 0 : disparu (secondes avant de revenir)
  private exposure = 0;
  private mat: THREE.MeshBasicMaterial;
  private body: THREE.Mesh;
  private phase: number;
  hunting = false;
  /** éclairé par la lampe en ce moment (la lampe s'épuise plus vite) */
  lit = false;
  /** bruit qui l'attire (leurre) */
  lure: THREE.Vector3 | null = null;

  /**
   * @param kind caractère tiré par la graine de partie :
   *  stalker = te traque · shy = n'avance que quand tu lui tournes le dos · drifter = erre, ne chasse que de près
   */
  constructor(x: number, y: number, public delay: number, scene: THREE.Scene, public kind: GhostKind = "stalker") {
    this.phase = (x * 7.3 + y * 3.1) % 10;
    ghostGeo ??= (() => {
      const body = new THREE.CylinderGeometry(0.28, 0.6, 1.5, 18, 6, true);
      // ourlet ondulé en bas du drap
      const p = body.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        if (y < -0.7) {
          const a = Math.atan2(p.getZ(i), p.getX(i));
          p.setY(i, y + Math.sin(a * 7) * 0.09);
        }
      }
      body.computeVertexNormals();
      return { body, head: new THREE.SphereGeometry(0.33, 18, 14), eye: new THREE.SphereGeometry(0.06, 8, 6) };
    })();
    this.home = tileCenter(x, y);
    this.pos = this.home.clone();
    this.mat = new THREE.MeshBasicMaterial({ color: 0xb8dcff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.body = new THREE.Mesh(ghostGeo.body, this.mat);
    this.body.position.y = 0;
    const head = new THREE.Mesh(ghostGeo.head, this.mat);
    head.position.y = 0.85;
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0 });
    const e1 = new THREE.Mesh(ghostGeo.eye, eyeMat);
    const e2 = new THREE.Mesh(ghostGeo.eye, eyeMat);
    e1.position.set(-0.11, 0.9, -0.28);
    e2.position.set(0.11, 0.9, -0.28);
    e1.scale.set(1, 1.6, 0.6);
    e2.scale.set(1, 1.6, 0.6);
    this.group.add(this.body, head, e1, e2);
    this.group.userData.eyeMat = eyeMat;
    this.group.position.copy(this.pos);
    this.group.visible = false;
    scene.add(this.group);
  }

  /**
   * @param flash direction de la lampe (null si éteinte)
   */
  /** Flash UV : disparaît d'un coup (revient plus tard, loin de toi). */
  banish() {
    if (!this.active || this.gone > 0) return false;
    this.exposure = 0;
    this.gone = 25;
    this.lit = false;
    return true;
  }

  get present() {
    return this.active && this.gone <= 0 && this.vis > 0.05;
  }

  /**
   * @param flash direction de la lampe (null si éteinte)
   * @param look direction du regard (pour le fantôme timide)
   */
  update(dt: number, time: number, player: THREE.Vector3, eye: THREE.Vector3, flash: THREE.Vector3 | null, speed: number, look?: THREE.Vector3): GhostEvent {
    if (!this.active) {
      if (time < this.delay) return null;
      this.active = true;
    }
    let ev: GhostEvent = null;
    this.lit = false;
    if (this.gone > 0) {
      this.gone -= dt;
      this.vis = Math.max(0, this.vis - dt * 2);
      // il ne réapparaît que loin du joueur
      if (this.gone <= 0 && this.home.distanceTo(player) < 14) this.gone = 2;
      if (this.gone <= 0) this.pos.copy(this.home);
    } else {
      this.vis = Math.min(1, this.vis + dt * 0.5);
      const to = player.clone().sub(this.pos).setY(0);
      const dist = to.length();
      const range = this.kind === "drifter" ? 10 : 18;
      this.hunting = dist < range;
      // lampe torche braquée dessus → il recule et s'efface
      let lit = false;
      if (flash && dist < 13) {
        const d = this.pos.clone().setY(1.2).sub(eye).normalize();
        lit = d.dot(flash) > 0.9;
      }
      this.lit = lit;
      // un leurre plus proche que toi l'attire
      const lureTo = this.lure ? this.lure.clone().sub(this.pos).setY(0) : null;
      const chaseLure = !!lureTo && lureTo.length() < dist && lureTo.length() > 0.4;
      if (lit) {
        this.exposure += dt;
        this.pos.addScaledVector(to.normalize(), -2.4 * dt);
        if (this.exposure > 1.4) {
          this.exposure = 0;
          this.gone = 25;
          ev = "banished";
        }
      } else {
        this.exposure = Math.max(0, this.exposure - dt * 0.5);
        let k = this.kind === "drifter" ? 0.85 : 1;
        if (this.kind === "shy" && look) {
          // timide : se fige quand tu le regardes, fonce quand tu lui tournes le dos
          const seen = this.pos.clone().sub(eye).setY(0).normalize().dot(new THREE.Vector3(look.x, 0, look.z).normalize()) > 0.55;
          k = seen ? 0.05 : 1.3;
        }
        if (chaseLure) this.pos.addScaledVector(lureTo!.normalize(), speed * dt * 0.9);
        else if (this.hunting && dist > 0.01) this.pos.addScaledVector(to.normalize(), speed * k * dt * (0.6 + 0.4 * this.vis));
        else {
          // dérive lente autour de sa maison
          this.pos.x += Math.sin(time * 0.4 + this.phase) * dt * 0.6;
          this.pos.z += Math.cos(time * 0.33 + this.phase) * dt * 0.6;
        }
        if (dist < 0.85 && this.vis > 0.6) {
          this.gone = 14;
          ev = "touch";
        }
      }
      // regarde le joueur
      this.group.rotation.y = Math.atan2(-(player.x - this.pos.x), -(player.z - this.pos.z));
    }
    const flick = this.exposure > 0 ? 0.4 + Math.random() * 0.6 : 1;
    this.mat.opacity = 0.42 * this.vis * flick;
    (this.group.userData.eyeMat as THREE.MeshBasicMaterial).opacity = 0.85 * this.vis * flick;
    this.group.visible = this.vis > 0.01;
    this.group.position.set(this.pos.x, 1.05 + Math.sin(time * 1.6 + this.phase) * 0.12, this.pos.z);
    this.body.rotation.y = Math.sin(time * 2 + this.phase) * 0.15;
    return ev;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.group);
    this.mat.dispose();
  }
}
