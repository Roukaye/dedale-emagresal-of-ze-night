// 🧱 Le décor : murs (InstancedMesh), sol, plafond, lampes qui vacillent, sortie, pool de lumières.
import * as THREE from "three";
import { C, Level, TILE, WALL_H, key } from "./level";
import { D } from "./difficulty";
import { CFG } from "./config";
import { mergeByMaterial } from "./merge";
import { ceilingTexture, concreteTexture, crackedTexture, floorTexture } from "./textures";

export const tileCenter = (x: number, y: number) => new THREE.Vector3(x * TILE + TILE / 2, 0, y * TILE + TILE / 2);
export const toTile = (v: number) => Math.floor(v / TILE);

/** Une source de lumière logique : le pool de PointLights se branche sur les plus proches. */
export interface LightSource {
  pos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  distance: number;
  flicker: number; // 0 = stable, 1 = vacille fort
  on: boolean;
  /** intensité courante (après vacillement), calculée chaque frame */
  cur: number;
  bulb?: THREE.MeshStandardMaterial;
  seed: number;
  /** durée de vie (lumières temporaires : feu, flash) */
  life?: number;
}

export class World {
  group = new THREE.Group();
  walls!: THREE.InstancedMesh;
  breakables!: THREE.InstancedMesh;
  breakIndex = new Map<string, number>();
  sources: LightSource[] = [];
  pool: THREE.PointLight[] = [];
  hemi: THREE.HemisphereLight;
  exitGroup = new THREE.Group();
  private deco = new THREE.Group();
  blackout = 0; // > 0 : panne générale (secondes)
  private exitRing!: THREE.Mesh;

  constructor(public level: Level, scene: THREE.Scene) {
    scene.add(this.group);
    this.buildWalls();
    this.buildFloorCeiling();
    this.buildLamps();
    this.buildExit();
    this.buildProps();
    this.buildNeon();
    this.buildExitArrows();
    this.group.add(this.deco);
    mergeByMaterial(this.deco);

    this.hemi = new THREE.HemisphereLight(0xb8c8ff, 0x3a3028, 0.9);
    scene.add(this.hemi);
    for (let i = 0; i < CFG.LIGHT_POOL; i++) {
      const l = new THREE.PointLight(0xffd9a0, 0, 10, 2);
      scene.add(l);
      this.pool.push(l);
    }
  }

  isSolid(x: number, y: number) {
    const t = this.level.grid[y]?.[x];
    return t === undefined || t === C.WALL || t === C.BREAKABLE;
  }

  private buildWalls() {
    const g = this.level.grid;
    const near = (x: number, y: number) => {
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const t = g[y + dy]?.[x + dx];
          if (t !== undefined && t !== C.WALL) return true;
        }
      return false;
    };
    const solid: [number, number][] = [];
    const brk: [number, number][] = [];
    for (let y = 0; y < g.length; y++)
      for (let x = 0; x < g.length; x++) {
        if (g[y][x] === C.WALL && near(x, y)) solid.push([x, y]);
        if (g[y][x] === C.BREAKABLE) brk.push([x, y]);
      }
    const geo = new THREE.BoxGeometry(TILE, WALL_H, TILE);
    const tex = concreteTexture();
    const mat = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 2.2, roughness: 0.92, metalness: 0.02 });
    this.walls = new THREE.InstancedMesh(geo, mat, solid.length);
    const m = new THREE.Matrix4();
    solid.forEach(([x, y], i) => {
      m.makeTranslation(x * TILE + TILE / 2, WALL_H / 2, y * TILE + TILE / 2);
      this.walls.setMatrixAt(i, m);
    });
    this.walls.receiveShadow = true;
    this.walls.castShadow = true;
    this.group.add(this.walls);

    const ctex = crackedTexture();
    const cmat = new THREE.MeshStandardMaterial({ map: ctex, bumpMap: ctex, bumpScale: 3, roughness: 0.95 });
    this.breakables = new THREE.InstancedMesh(geo, cmat, Math.max(1, brk.length));
    brk.forEach(([x, y], i) => {
      m.makeTranslation(x * TILE + TILE / 2, WALL_H / 2, y * TILE + TILE / 2);
      this.breakables.setMatrixAt(i, m);
      this.breakIndex.set(key(x, y), i);
    });
    this.breakables.count = brk.length;
    this.breakables.receiveShadow = true;
    this.breakables.castShadow = true;
    this.group.add(this.breakables);
  }

  /** Détruit un mur fissuré : il disparaît et devient un sol praticable. */
  breakWall(x: number, y: number) {
    const i = this.breakIndex.get(key(x, y));
    if (i === undefined) return false;
    const m = new THREE.Matrix4().makeScale(0, 0, 0);
    this.breakables.setMatrixAt(i, m);
    this.breakables.instanceMatrix.needsUpdate = true;
    this.breakIndex.delete(key(x, y));
    this.level.grid[y][x] = C.FLOOR;
    return true;
  }

  private buildFloorCeiling() {
    const GRID = this.level.grid.length;
    const size = GRID * TILE;
    const ft = floorTexture();
    ft.repeat.set(GRID, GRID);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshStandardMaterial({ map: ft, bumpMap: ft, bumpScale: 1.5, roughness: 0.55, metalness: 0.15 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(size / 2, 0, size / 2);
    floor.receiveShadow = true;
    this.group.add(floor);

    const ct = ceilingTexture();
    ct.repeat.set(GRID, GRID);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ map: ct, roughness: 1 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(size / 2, WALL_H, size / 2);
    ceil.receiveShadow = true;
    this.group.add(ceil);
  }

  private buildLamps() {
    const cableGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.6, 4);
    const cableMat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const shadeGeo = new THREE.ConeGeometry(0.28, 0.22, 16, 1, true);
    const shadeMat = new THREE.MeshStandardMaterial({ color: 0x2a2a26, metalness: 0.7, roughness: 0.5, side: THREE.DoubleSide });
    const bulbGeo = new THREE.SphereGeometry(0.07, 12, 8);
    this.level.lamps.forEach((l, i) => {
      const p = tileCenter(l.x, l.y);
      const g = new THREE.Group();
      g.position.set(p.x, WALL_H, p.z);
      const cable = new THREE.Mesh(cableGeo, cableMat);
      cable.position.y = -0.3;
      const shade = new THREE.Mesh(shadeGeo, shadeMat);
      shade.position.y = -0.65;
      const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffc070, emissiveIntensity: 4 });
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.y = -0.74;
      g.add(cable, shade, bulb);
      g.rotation.z = (Math.random() - 0.5) * 0.06;
      this.deco.add(g);
      this.sources.push({
        pos: new THREE.Vector3(p.x, WALL_H - 0.85, p.z),
        color: new THREE.Color(l.flicker ? 0xffb070 : 0xffd9a8),
        intensity: l.flicker ? 14 : 17,
        distance: 10,
        flicker: l.flicker ? 1 : 0.05,
        on: true,
        cur: 0,
        bulb: bulbMat,
        seed: i * 13.37,
      });
    });
  }

  private buildExit() {
    const { x, y } = this.level.exit;
    const p = tileCenter(x, y);
    this.exitGroup.position.copy(p);
    // Anneau / portail vert
    this.exitRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.06, 12, 48),
      new THREE.MeshStandardMaterial({ color: 0x103010, emissive: 0x22ff66, emissiveIntensity: 3 }),
    );
    this.exitRing.position.y = 1.4;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 48),
      new THREE.MeshBasicMaterial({ color: 0x66ffaa, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }),
    );
    disc.position.y = 1.4;
    // panneau EXIT lumineux
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#031a08";
    ctx.fillRect(0, 0, 256, 96);
    ctx.font = "bold 64px Arial";
    ctx.fillStyle = "#3dff7a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("EXIT", 128, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.34),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }),
    );
    sign.position.y = 2.85;
    const sign2 = sign.clone();
    sign2.rotation.y = Math.PI / 2;
    this.exitGroup.add(this.exitRing, disc, sign, sign2);
    this.group.add(this.exitGroup);
    this.sources.push({
      pos: new THREE.Vector3(p.x, 1.6, p.z),
      color: new THREE.Color(0x40ff80),
      intensity: 14,
      distance: 12,
      flicker: 0.1,
      on: true,
      cur: 0,
      seed: 999,
    });
  }

  /** Accessoires : tuyaux au plafond, flaques, taches — pour casser la répétition. */
  private buildProps() {
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3a3430, metalness: 0.8, roughness: 0.45 });
    const pipeGeo = new THREE.CylinderGeometry(0.07, 0.07, TILE, 8);
    const puddleMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.75 });
    const g = this.level.grid;
    let seed = 42;
    const r = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let y = 1; y < g.length - 1; y++)
      for (let x = 1; x < g.length - 1; x++) {
        if (g[y][x] !== C.FLOOR) continue;
        const p = tileCenter(x, y);
        // tuyaux le long des couloirs horizontaux
        if (g[y][x - 1] !== C.WALL && g[y][x + 1] !== C.WALL && r() < 0.35) {
          const pipe = new THREE.Mesh(pipeGeo, pipeMat);
          pipe.rotation.z = Math.PI / 2;
          pipe.position.set(p.x, WALL_H - 0.18, p.z - TILE / 2 + 0.25);
          this.deco.add(pipe);
        }
        if (r() < 0.12) {
          const pd = new THREE.Mesh(new THREE.CircleGeometry(0.3 + r() * 0.5, 20), puddleMat);
          pd.rotation.x = -Math.PI / 2;
          pd.scale.set(1, 0.5 + r(), 1);
          pd.position.set(p.x + (r() - 0.5) * 1.6, 0.005, p.z + (r() - 0.5) * 1.6);
          this.deco.add(pd);
        }
      }
  }

  /** Bandes néon au pied des murs (ambiance laser game). La couleur change selon la zone → repère visuel. */
  private buildNeon() {
    const g = this.level.grid;
    const zoneMats = [0x00e5ff, 0xff2bd6, 0x7dff3a, 0xffb020].map(
      (c) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: c, emissiveIntensity: 2.2, toneMapped: false }),
    );
    const neon = new THREE.Group();
    const geoX = new THREE.BoxGeometry(TILE, 0.05, 0.03);
    const geoZ = new THREE.BoxGeometry(0.03, 0.05, TILE);
    const half = g.length / 2;
    for (let y = 1; y < g.length - 1; y++)
      for (let x = 1; x < g.length - 1; x++) {
        if (g[y][x] === C.WALL || this.level.dark.has(key(x, y))) continue;
        const mat = zoneMats[(x < half ? 0 : 1) + (y < half ? 0 : 2)];
        const p = tileCenter(x, y);
        const o = TILE / 2 - 0.02;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (g[y + dy]?.[x + dx] !== C.WALL) continue;
          const m = new THREE.Mesh(dx ? geoZ : geoX, mat);
          m.position.set(p.x + dx * o, 0.14, p.z + dy * o);
          neon.add(m);
        }
      }
    this.group.add(neon);
    mergeByMaterial(neon);
    neon.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
    });
  }

  /** Flèches vertes au sol, à un carrefour sur deux du bon chemin : aide sans tout révéler. */
  private buildExitArrows() {
    if (!D.arrows) return;
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#3dff7a";
    ctx.beginPath();
    ctx.moveTo(64, 8);
    ctx.lineTo(118, 64);
    ctx.lineTo(84, 64);
    ctx.lineTo(84, 120);
    ctx.lineTo(44, 120);
    ctx.lineTo(44, 64);
    ctx.lineTo(10, 64);
    ctx.closePath();
    ctx.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.75, toneMapped: false, depthWrite: false });
    const geo = new THREE.PlaneGeometry(0.9, 0.9);
    const g = this.level.grid;
    const open = (x: number, y: number) => g[y]?.[x] !== undefined && g[y][x] !== C.WALL;
    const path = this.level.path;
    let junction = 0;
    for (let i = 1; i < path.length - 1; i++) {
      const { x, y } = path[i];
      const exits = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => open(x + dx, y + dy)).length;
      if (exits < 3 || junction++ % 2 === 1) continue;
      const n = path[i + 1];
      const arrow = new THREE.Mesh(geo, mat);
      arrow.rotation.x = -Math.PI / 2;
      // la flèche (dessinée vers le haut du canvas = -Z après rotation) pointe vers la case suivante
      arrow.rotation.z = Math.atan2(-(n.x - x), -(n.y - y));
      const p = tileCenter(x, y);
      arrow.position.set(p.x, 0.012, p.z);
      this.group.add(arrow);
    }
  }

  addTempLight(pos: THREE.Vector3, color: number, intensity: number, life: number, flicker = 0.5) {
    const s: LightSource = { pos: pos.clone(), color: new THREE.Color(color), intensity, distance: 9, flicker, on: true, cur: 0, seed: Math.random() * 100, life };
    this.sources.push(s);
    return s;
  }

  /** Met à jour le vacillement et branche les PointLights sur les sources les plus proches. */
  update(dt: number, time: number, player: THREE.Vector3, inDark: boolean) {
    if (this.blackout > 0) this.blackout -= dt;
    for (let i = this.sources.length - 1; i >= 0; i--) {
      const s = this.sources[i];
      if (s.life !== undefined) {
        s.life -= dt;
        if (s.life <= 0) {
          this.sources.splice(i, 1);
          continue;
        }
      }
      let f = 1;
      if (s.flicker > 0.2) {
        const n = Math.sin(time * 23 + s.seed) * Math.sin(time * 7.3 + s.seed * 2) + Math.sin(time * 1.7 + s.seed);
        f = n > 0.9 ? 0.08 : n < -1.2 ? 0.25 : 0.85 + Math.sin(time * 40 + s.seed) * 0.15 * s.flicker;
        if (Math.random() < 0.01 * s.flicker) f = 0;
      }
      const isLamp = !!s.bulb;
      const dead = isLamp && this.blackout > 0 ? (Math.random() < 0.02 ? 0.6 : 0) : 1;
      s.cur = s.on ? s.intensity * f * dead : 0;
      if (s.bulb) s.bulb.emissiveIntensity = (s.cur / s.intensity) * 5;
    }
    // les N plus proches
    const sorted = this.sources
      .filter((s) => s.cur > 0.01)
      .map((s) => ({ s, d: s.pos.distanceToSquared(player) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.pool.length);
    this.pool.forEach((l, i) => {
      const e = sorted[i];
      if (!e) {
        l.intensity = 0;
        return;
      }
      l.position.copy(e.s.pos);
      l.color.copy(e.s.color);
      l.distance = e.s.distance;
      // atténuation douce pour éviter le "pop" quand une lumière change d'attribution
      const fade = i >= this.pool.length - 1 ? 0.5 : 1;
      l.intensity = e.s.cur * fade;
    });
    const targetHemi = inDark ? 0.06 * Math.max(0.4, D.ambient) : this.blackout > 0 ? 0.1 * D.ambient : 0.95 * D.ambient;
    this.hemi.intensity += (targetHemi - this.hemi.intensity) * Math.min(1, dt * 3);
    this.exitRing.rotation.z += dt * 0.8;
  }

  /** Lumière ambiante approximative à une position (pour éclairer les mains). */
  lightAt(p: THREE.Vector3) {
    let sum = this.hemi.intensity * 0.6;
    for (const l of this.pool) {
      if (l.intensity <= 0) continue;
      const d = l.position.distanceTo(p);
      if (d < l.distance) sum += (l.intensity / 11) * Math.pow(1 - d / l.distance, 2) * 1.3;
    }
    return Math.min(1.4, sum);
  }

  /**
   * Lancer de rayon sur la grille (DDA). Renvoie la distance du 1er mur et sa case.
   */
  rayWall(ox: number, oz: number, dx: number, dz: number, maxDist = 40) {
    let mapX = Math.floor(ox / TILE);
    let mapY = Math.floor(oz / TILE);
    const ddx = Math.abs(1 / (dx || 1e-9)) * TILE;
    const ddz = Math.abs(1 / (dz || 1e-9)) * TILE;
    const stepX = dx < 0 ? -1 : 1;
    const stepY = dz < 0 ? -1 : 1;
    let sx = dx < 0 ? (ox / TILE - mapX) * ddx : (mapX + 1 - ox / TILE) * ddx;
    let sz = dz < 0 ? (oz / TILE - mapY) * ddz : (mapY + 1 - oz / TILE) * ddz;
    let dist = 0;
    while (dist < maxDist) {
      if (sx < sz) {
        dist = sx;
        sx += ddx;
        mapX += stepX;
      } else {
        dist = sz;
        sz += ddz;
        mapY += stepY;
      }
      if (this.isSolid(mapX, mapY)) return { dist, x: mapX, y: mapY, tile: this.level.grid[mapY]?.[mapX] ?? C.WALL };
    }
    return null;
  }
}
