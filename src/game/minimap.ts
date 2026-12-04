// 🗺️ Mini-carte (canvas 2D) avec BROUILLARD DE GUERRE :
// - zones jamais vues : noir total (aucun mur, porte, robot, objet, piège ni sortie révélé) ;
// - zones explorées : visibles mais adoucies ; autour du joueur : nettes.
// Position + orientation du joueur (halo pulsant). Agrandissable (touche M / toucher la carte).
import * as THREE from "three";
import { C, Level, TILE, key } from "./level";
import type { Door } from "./doors";

export interface MapState {
  px: number;
  pz: number;
  yaw: number;
  explored: Set<string>;
  doors: Door[];
  vision: boolean; // combo "Écho" : révèle les bonnes / mauvaises portes (déjà découvertes)
  goodEffect: (d: Door) => boolean | null;
  /** portes à serrure : id → couleur du cadenas */
  locked: Map<Door, string>;
  flipped: boolean;
  time: number;
  robots: THREE.Vector3[];
  pads: THREE.Vector3[];
  items: { x: number; z: number; color: string }[];
  traps: { x: number; z: number; armed: boolean }[];
  decoys: THREE.Vector3[];
}

export function drawMinimap(cv: HTMLCanvasElement, level: Level, s: MapState) {
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const W = cv.width;
  const GRID = level.grid.length;
  const cell = W / GRID;
  const ptx = s.px / TILE;
  const ptz = s.pz / TILE;
  const seen = (x: number, z: number) => s.explored.has(key(Math.floor(x / TILE), Math.floor(z / TILE)));
  const tx = (x: number) => (x / TILE) * cell;
  ctx.save();
  ctx.clearRect(0, 0, W, W);
  if (s.flipped) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  ctx.fillStyle = "#04060b";
  ctx.fillRect(0, 0, W, W);
  const g = level.grid;
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const t = g[y][x];
      if (t === C.WALL || !s.explored.has(key(x, y))) continue;
      // près du joueur : net ; plus loin : adouci (souvenir)
      const d = Math.hypot(x + 0.5 - ptx, y + 0.5 - ptz);
      const a = d < 4 ? 1 : Math.max(0.42, 1 - (d - 4) * 0.08);
      ctx.globalAlpha = a;
      if (t === C.BREAKABLE) ctx.fillStyle = "#ff5aa0";
      else if (t === C.EXIT) ctx.fillStyle = "#c9d4e8";
      else if (level.dark.has(key(x, y))) ctx.fillStyle = "#5a6a8c";
      else ctx.fillStyle = "#c9d4e8";
      ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
    }
  ctx.globalAlpha = 1;

  // sortie : seulement une fois découverte
  const e = level.exit;
  if (s.explored.has(key(e.x, e.y))) {
    const pulse = 0.6 + 0.4 * Math.sin(s.time * 4);
    ctx.fillStyle = `rgba(60,255,120,${pulse})`;
    ctx.fillRect(e.x * cell - 2, e.y * cell - 2, cell + 4, cell + 4);
    ctx.fillStyle = "#03200c";
    ctx.font = `bold ${Math.round(cell * 0.7)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("★", e.x * cell + cell / 2, e.y * cell + cell / 2);
  }

  // portes découvertes
  for (const d of s.doors) {
    const { x, y, axis } = d.spec;
    if (!s.explored.has(key(x, y))) continue;
    let col = d.triggered ? "#7a7f8c" : "#ffcf3d";
    if (s.vision && !d.triggered) {
      const good = s.goodEffect(d);
      col = good === null ? "#d0d0d0" : good ? "#38ff7a" : "#ff3344";
    }
    ctx.fillStyle = col;
    const th = Math.max(3, cell * 0.32);
    if (axis === "x") ctx.fillRect(x * cell + cell / 2 - th / 2, y * cell, th, cell);
    else ctx.fillRect(x * cell, y * cell + cell / 2 - th / 2, cell, th);
    const lock = s.locked.get(d);
    if (lock) {
      ctx.strokeStyle = lock;
      ctx.lineWidth = 2;
      ctx.strokeRect(x * cell + 1, y * cell + 1, cell - 2, cell - 2);
    }
  }

  // pièges découverts (triangle orange ; gris si désamorcé)
  for (const t of s.traps) {
    if (!seen(t.x, t.z)) continue;
    const x = tx(t.x);
    const z = tx(t.z);
    const r = Math.max(3, cell * 0.3);
    ctx.fillStyle = t.armed ? "#ff8a1a" : "#5a5f6a";
    ctx.beginPath();
    ctx.moveTo(x, z - r);
    ctx.lineTo(x + r, z + r * 0.8);
    ctx.lineTo(x - r, z + r * 0.8);
    ctx.closePath();
    ctx.fill();
  }

  // dalles mystère (violet)
  for (const p of s.pads) {
    if (!seen(p.x, p.z)) continue;
    ctx.fillStyle = "#c070ff";
    ctx.beginPath();
    ctx.arc(tx(p.x), tx(p.z), Math.max(2, cell * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }

  // objets découverts (losange de leur couleur)
  for (const it of s.items) {
    if (!seen(it.x, it.z)) continue;
    const x = tx(it.x);
    const z = tx(it.z);
    const r = Math.max(3, cell * 0.28);
    ctx.fillStyle = it.color;
    ctx.beginPath();
    ctx.moveTo(x, z - r);
    ctx.lineTo(x + r, z);
    ctx.lineTo(x, z + r);
    ctx.lineTo(x - r, z);
    ctx.closePath();
    ctx.fill();
  }

  // leurres actifs
  for (const d of s.decoys) {
    ctx.strokeStyle = `rgba(255,207,61,${0.5 + 0.5 * Math.sin(s.time * 10)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx(d.x), tx(d.z), Math.max(4, cell * 0.4), 0, Math.PI * 2);
    ctx.stroke();
  }

  // robots en alerte, seulement dans les zones découvertes
  for (const r of s.robots) {
    if (!seen(r.x, r.z)) continue;
    ctx.fillStyle = "#ff2a4a";
    ctx.beginPath();
    ctx.arc(tx(r.x), tx(r.z), Math.max(3, cell * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }

  // joueur : halo pulsant + cône de vision + flèche
  const px = tx(s.px);
  const pz = tx(s.pz);
  const sz = Math.max(7, cell * 0.75);
  const ring = sz * (1.3 + 0.5 * ((s.time * 1.5) % 1));
  ctx.strokeStyle = `rgba(0,229,255,${1 - ((s.time * 1.5) % 1)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, pz, ring, 0, Math.PI * 2);
  ctx.stroke();
  ctx.translate(px, pz);
  ctx.rotate(-s.yaw);
  ctx.fillStyle = "rgba(0,229,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, sz * 4, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#00e5ff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -sz);
  ctx.lineTo(sz * 0.75, sz * 0.8);
  ctx.lineTo(0, sz * 0.4);
  ctx.lineTo(-sz * 0.75, sz * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = "rgba(0,229,255,0.6)";
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, W - 2);
}
