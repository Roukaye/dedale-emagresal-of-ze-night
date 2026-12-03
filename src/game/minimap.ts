// 🗺️ Mini-carte (canvas 2D) : tout le labyrinthe, zones explorées plus claires, position + orientation
// du joueur (halo pulsant), portes, robots en alerte, sortie. Agrandissable (touche M).
import * as THREE from "three";
import { C, Level, TILE, key } from "./level";
import type { Door } from "./doors";

export interface MapState {
  px: number;
  pz: number;
  yaw: number;
  explored: Set<string>;
  doors: Door[];
  vision: boolean; // combo "Écho" : révèle les bonnes / mauvaises portes
  goodEffect: (d: Door) => boolean | null;
  flipped: boolean;
  time: number;
  robots: THREE.Vector3[];
  pads: THREE.Vector3[];
}

export function drawMinimap(cv: HTMLCanvasElement, level: Level, s: MapState) {
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const W = cv.width;
  const GRID = level.grid.length;
  const cell = W / GRID;
  ctx.save();
  ctx.clearRect(0, 0, W, W);
  if (s.flipped) {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  ctx.fillStyle = "#0b0f1a";
  ctx.fillRect(0, 0, W, W);
  const g = level.grid;
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) {
      const t = g[y][x];
      const ex = s.explored.has(key(x, y));
      if (t === C.WALL) continue;
      if (t === C.BREAKABLE) ctx.fillStyle = ex ? "#ff5aa0" : "#5a2140";
      else if (level.dark.has(key(x, y))) ctx.fillStyle = ex ? "#5a6a8c" : "#283048";
      else ctx.fillStyle = ex ? "#c9d4e8" : "#3a4458";
      ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5);
    }
  // sortie
  const e = level.exit;
  const pulse = 0.6 + 0.4 * Math.sin(s.time * 4);
  ctx.fillStyle = `rgba(60,255,120,${pulse})`;
  ctx.fillRect(e.x * cell - 2, e.y * cell - 2, cell + 4, cell + 4);
  ctx.fillStyle = "#03200c";
  ctx.font = `bold ${Math.round(cell * 0.7)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("★", e.x * cell + cell / 2, e.y * cell + cell / 2);

  // portes
  for (const d of s.doors) {
    const { x, y, axis } = d.spec;
    let col = d.triggered ? "#7a7f8c" : "#ffcf3d";
    if (s.vision && !d.triggered) {
      const good = s.goodEffect(d);
      col = good === null ? "#d0d0d0" : good ? "#38ff7a" : "#ff3344";
    }
    ctx.fillStyle = col;
    const th = Math.max(3, cell * 0.32);
    if (axis === "x") ctx.fillRect(x * cell + cell / 2 - th / 2, y * cell, th, cell);
    else ctx.fillRect(x * cell, y * cell + cell / 2 - th / 2, cell, th);
  }

  // dalles mystère (violet)
  for (const p of s.pads) {
    const px = (p.x / TILE) * cell;
    const pz = (p.z / TILE) * cell;
    if (!s.explored.has(key(Math.floor(p.x / TILE), Math.floor(p.z / TILE)))) continue;
    ctx.fillStyle = "#c070ff";
    ctx.beginPath();
    ctx.arc(px, pz, Math.max(2, cell * 0.22), 0, Math.PI * 2);
    ctx.fill();
  }

  // robots en alerte
  for (const r of s.robots) {
    ctx.fillStyle = "#ff2a4a";
    ctx.beginPath();
    ctx.arc((r.x / TILE) * cell, (r.z / TILE) * cell, Math.max(3, cell * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }

  // joueur : halo pulsant + cône de vision + flèche
  const px = (s.px / TILE) * cell;
  const pz = (s.pz / TILE) * cell;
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
