// 🤖 Robots de laser game : patrouille → repère le joueur (ligne de vue) → s'approche et tire des lasers visibles.
// Apparition "téléportée" (colonne de lumière), vol stationnaire fluide (pas de sauts), 3 tirs pour les abattre.
import { D } from "./difficulty";
import * as THREE from "three";
import { bfs, C, Level } from "./level";
import { CFG } from "./config";
import { World, tileCenter, toTile } from "./world";
import type { Door } from "./doors";
import type { Transient, TrapCtx } from "./traps";

const shellMat = new THREE.MeshStandardMaterial({ color: 0xd8dde6, metalness: 0.35, roughness: 0.28 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x1c2028, metalness: 0.7, roughness: 0.35 });

export class Robot {
  group = new THREE.Group();
  pos: THREE.Vector3;
  hp: number = D.robotHp;
  dead = false;
  alert = false;
  deathT = 0;
  private spawnT = 0;
  private path: { x: number; y: number }[] = [];
  private repath = 0;
  private fireCd = 1.5;
  private hitFlash = 0;
  private phase = Math.random() * 10;
  private visor: THREE.MeshStandardMaterial;
  private glow: THREE.MeshStandardMaterial;
  private body = new THREE.Group();
  private head = new THREE.Group();
  private gunArm = new THREE.Group();
  private beam: THREE.Mesh;
  private wanderT = 0;

  constructor(x: number, y: number, scene: THREE.Scene, public color = 0xff2a4a) {
    this.pos = tileCenter(x, y);
    this.visor = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 3, toneMapped: false });
    this.glow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 2 });
    const shell = shellMat.clone();
    this.shell = shell;

    // torse arrondi + plastron néon
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.35, 8, 16), shell);
    torso.scale.set(1, 1, 0.8);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.02), this.glow);
    plate.position.set(0, 0.1, 0.23);
    const plate2 = plate.clone();
    plate2.position.y = 0.0;
    plate2.scale.x = 0.7;
    // tête : casque + visière lumineuse + antenne
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), shell);
    helmet.scale.set(1.1, 0.9, 1);
    const visor = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 4, 12), this.visor);
    visor.rotation.z = Math.PI / 2;
    visor.position.set(0, 0.02, 0.16);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2), darkMat);
    ant.position.set(0.1, 0.25, 0);
    const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), this.visor);
    antTip.position.set(0.1, 0.36, 0);
    this.head.add(helmet, visor, ant, antTip);
    this.head.position.y = 0.52;
    // bras-canon
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.42, 12), darkMat);
    arm.rotation.x = Math.PI / 2;
    arm.position.z = 0.2;
    const tip = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 8, 16), this.glow);
    tip.position.z = 0.42;
    this.gunArm.add(arm, tip);
    this.gunArm.position.set(0.34, 0.1, 0);
    const shoulderL = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), darkMat);
    shoulderL.position.set(-0.32, 0.15, 0);
    // base flottante : anneau lumineux (pas de jambes → pas de "sauts")
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 10, 28), this.glow);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.42;
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.3, 20, 1, true), darkMat);
    skirt.position.y = -0.3;
    skirt.rotation.x = Math.PI;
    this.body.add(torso, plate, plate2, this.head, this.gunArm, shoulderL, ring, skirt);
    this.body.position.y = 1.25;
    this.body.traverse((o) => (o.castShadow = true));

    // colonne de téléportation (apparition)
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.6, 3.4, 24, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.beam.position.y = 1.7;
    this.group.add(this.body, this.beam);
    this.group.position.copy(this.pos);
    this.body.scale.setScalar(0.01);
    scene.add(this.group);
  }
  private shell: THREE.MeshStandardMaterial;

  get ready() {
    return this.spawnT > 1.2;
  }

  hit() {
    if (!this.ready) return;
    this.hp--;
    this.hitFlash = 0.25;
    this.alert = true;
    if (this.hp <= 0) this.dead = true;
  }

  /** Renvoie un tir (origine + direction) quand le robot fait feu, sinon null. */
  update(dt: number, level: Level, world: World, doors: Map<string, Door>, player: THREE.Vector3, time: number): { from: THREE.Vector3; dir: THREE.Vector3 } | null {
    // apparition
    this.spawnT += dt;
    const s = THREE.MathUtils.smoothstep(this.spawnT, 0.3, 1.2);
    this.body.scale.setScalar(Math.max(0.01, s));
    (this.beam.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.6 * (1 - (this.spawnT - 0.8) / 0.6));
    this.beam.visible = this.spawnT < 1.4;

    if (this.dead) {
      this.deathT += dt;
      this.body.rotation.z = Math.min(1.3, this.deathT * 2);
      this.body.position.y = Math.max(0.35, 1.25 - this.deathT * 2.5);
      this.visor.emissiveIntensity = Math.max(0, 3 - this.deathT * 6);
      this.glow.emissiveIntensity = this.visor.emissiveIntensity;
      return null;
    }
    if (!this.ready) return null;

    const flat = new THREE.Vector3(player.x, 0, player.z);
    const to = flat.clone().sub(this.pos);
    const dist = to.length();
    // ligne de vue : aucun mur entre le robot et le joueur
    let sees = false;
    if (dist < 16) {
      const w = world.rayWall(this.pos.x, this.pos.z, to.x / dist, to.z / dist, dist);
      sees = !w || w.dist > dist - 0.3;
    }
    if (sees) this.alert = true;
    else if (dist > 20) this.alert = false;

    // déplacement : approche jusqu'à ~5 m s'il voit le joueur, sinon suit le chemin BFS / patrouille
    this.repath -= dt;
    if (this.repath <= 0) {
      this.repath = 0.6;
      const grid = level.grid.map((row, y) =>
        row.map((t, x) => {
          const d = doors.get(`${x},${y}`);
          return d && !d.isOpen ? C.WALL : t === C.EXIT ? C.FLOOR : t;
        }),
      );
      const mx = toTile(this.pos.x);
      const my = toTile(this.pos.z);
      if (this.alert) {
        this.path = (bfs(grid, mx, my, toTile(player.x), toTile(player.z)) ?? []).slice(1);
        if (this.path.length > 16) this.path = [];
      } else if (!this.path.length && (this.wanderT -= 0.6) <= 0) {
        this.wanderT = 2;
        const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]]
          .map(([dx, dy]) => ({ x: mx + dx * 2, y: my + dy * 2 }))
          .filter((o) => grid[o.y]?.[o.x] === C.FLOOR);
        const t = opts[Math.floor(Math.random() * opts.length)];
        if (t) this.path = (bfs(grid, mx, my, t.x, t.y) ?? []).slice(1);
      }
    }
    const keep = sees && dist < CFG.ROBOT_RANGE;
    let speed = 0;
    if (this.path.length && !keep) {
      const target = tileCenter(this.path[0].x, this.path[0].y);
      if (target.distanceTo(this.pos) < 0.25) this.path.shift();
      else {
        const dir = target.sub(this.pos).normalize();
        speed = this.alert ? D.robotSpeed : D.robotSpeed * 0.45;
        this.pos.addScaledVector(dir, speed * dt);
      }
    }
    // orientation : vers le joueur s'il le voit, sinon vers sa marche
    const face = sees ? Math.atan2(to.x, to.z) : this.group.rotation.y;
    let dy = face - this.group.rotation.y;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.group.rotation.y += dy * Math.min(1, dt * 5);

    // flottement doux + inclinaison dans la marche
    this.phase += dt;
    this.group.position.set(this.pos.x, 0, this.pos.z);
    this.body.position.y = 1.25 + Math.sin(this.phase * 2.2) * 0.06;
    this.body.rotation.x = speed * 0.05;
    this.head.rotation.y = sees ? 0 : Math.sin(time * 0.8 + this.phase) * 0.6; // il "scanne" quand il patrouille
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.shell.emissive.setRGB(this.hitFlash * 4, this.hitFlash * 4, this.hitFlash * 4);
    this.visor.emissiveIntensity = this.alert ? 3 + Math.sin(time * 12) * 1 : 2;
    this.gunArm.rotation.x = sees ? -Math.atan2(1.25 + 0.1 - 1.4, dist) : 0.4;

    // tir
    this.fireCd -= dt;
    if (sees && dist < CFG.ROBOT_RANGE + 3 && this.fireCd <= 0) {
      this.fireCd = D.robotFireRate * (0.8 + Math.random() * 0.4);
      const from = new THREE.Vector3(0.34, 1.35, 0.45).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y).add(this.pos);
      const aim = new THREE.Vector3(player.x, 1.35, player.z);
      // légère imprécision → on peut esquiver en bougeant
      aim.x += (Math.random() - 0.5) * 0.5;
      aim.z += (Math.random() - 0.5) * 0.5;
      return { from, dir: aim.sub(from).normalize() };
    }
    return null;
  }

  /** Lancer de rayon simplifié : sphère englobante du corps. */
  rayHit(o: THREE.Vector3, d: THREE.Vector3): number | null {
    if (this.dead || !this.ready) return null;
    const c = new THREE.Vector3(this.pos.x, this.body.position.y + 0.1, this.pos.z);
    const t = c.clone().sub(o).dot(d);
    if (t < 0) return null;
    return o.clone().addScaledVector(d, t).distanceTo(c) < 0.45 ? t : null;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.group);
  }
}

// ───────── Tir laser des robots (projectile visible, esquivable) ─────────
const boltGeo = new THREE.CapsuleGeometry(0.035, 0.55, 4, 8).rotateX(Math.PI / 2);

export class Bolt implements Transient {
  done = false;
  mesh: THREE.Mesh;
  private life = 2.5;
  hitWall: THREE.Vector3 | null = null;

  constructor(public pos: THREE.Vector3, public dir: THREE.Vector3, scene: THREE.Scene, private world: World, color = 0xff2a4a) {
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    mat.color.multiplyScalar(4);
    this.mesh = new THREE.Mesh(boltGeo, mat);
    this.mesh.position.copy(pos);
    this.mesh.lookAt(pos.clone().add(dir));
    scene.add(this.mesh);
  }

  update(dt: number, ctx: TrapCtx) {
    this.life -= dt;
    const step = CFG.BOLT_SPEED * dt;
    this.pos.addScaledVector(this.dir, step);
    this.mesh.position.copy(this.pos);
    // touche le joueur (cylindre vertical autour de lui)
    const dx = this.pos.x - ctx.player.x;
    const dz = this.pos.z - ctx.player.z;
    if (dx * dx + dz * dz < 0.42 * 0.42 && this.pos.y > 0.3 && this.pos.y < 2) {
      ctx.damage(D.robotDmg, "Touché par un laser !");
      this.done = true;
      return;
    }
    const tx = toTile(this.pos.x);
    const ty = toTile(this.pos.z);
    if (this.world.isSolid(tx, ty) || this.life <= 0 || this.pos.y < 0 || this.pos.y > 3.4) {
      this.hitWall = this.pos.clone();
      this.done = true;
    }
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.mesh);
    (this.mesh.material as THREE.Material).dispose();
  }
}
