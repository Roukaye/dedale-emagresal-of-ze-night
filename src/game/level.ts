// 🗺️ NIVEAU — une seule disposition fixe (graine constante), toujours solvable.
// Toute la géométrie du jeu est dérivée d'ici : murs, portes, zones sombres, lampes, monstres.

export const TILE = 3; // mètres par case
export const WALL_H = 3.4; // hauteur des murs
import { D, PadEffect } from "./difficulty";

export const C = { FLOOR: 0, WALL: 1, BREAKABLE: 2, EXIT: 3 } as const;
export type C = (typeof C)[keyof typeof C];

/**
 * Effets des portes. RÈGLE STRICTE : ouvrir une porte n'est JAMAIS punitif
 * (ni vie, ni temps, ni piège, ni alerte d'ennemis). Seuls des effets positifs ou neutres existent ici,
 * le type empêche donc d'en ajouter un négatif par erreur.
 */
export type DoorEffect =
  | "flashlight"
  | "gun"
  | "heal"
  | "teleport" // portail : toujours EN AVANT
  | "flip" // tête en bas : au plafond, les pièges du sol ne t'atteignent plus
  | "timeBonus"
  | "shield" // bouclier qui absorbe 3 coups
  | "gunMode" // laser triple
  | "sound" // surprise sonore (+10)
  | "reveal" // la carte se dévoile autour de toi + pièges proches
  | "supply" // un objet d'inventaire
  | "bonusPts"; // +60 points

export type DoorStyle = "wood" | "metal" | "bars" | "planks" | "vault";
export type HandleStyle = "lever" | "knob" | "ring" | "bar" | "wheel";

export interface DoorSpec {
  id: number;
  x: number;
  y: number;
  /** axe du couloir : "x" = on traverse en marchant selon X */
  axis: "x" | "y";
  style: DoorStyle;
  handle: HandleStyle;
  color: string;
  /** deux effets qui alternent avec le temps (la porte "change") */
  effects: [DoorEffect, DoorEffect];
  onPath: boolean;
}

export interface Lamp {
  x: number;
  y: number;
  flicker: boolean;
}

export interface Level {
  grid: C[][];
  start: { x: number; y: number };
  exit: { x: number; y: number };
  path: { x: number; y: number }[]; // chemin solution (sans portes fermées)
  doors: DoorSpec[];
  dark: Set<string>; // cases sans aucune lumière
  lamps: Lamp[];
  monsterSpawns: { x: number; y: number }[];
  ghostSpawns: { x: number; y: number }[];
  pads: { x: number; y: number; effect: PadEffect }[];
}

export const key = (x: number, y: number) => `${x},${y}`;

export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function bfs(grid: C[][], sx: number, sy: number, tx: number, ty: number, passBreakable = false) {
  const n = grid.length;
  const prev = new Int32Array(n * n).fill(-1);
  const start = sy * n + sx;
  const goal = ty * n + tx;
  prev[start] = start;
  const q = [start];
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    if (c === goal) break;
    const cx = c % n;
    const cy = (c / n) | 0;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
      const t = grid[ny][nx];
      if (t === C.WALL || (t === C.BREAKABLE && !passBreakable)) continue;
      const id = ny * n + nx;
      if (prev[id] !== -1) continue;
      prev[id] = c;
      q.push(id);
    }
  }
  if (prev[goal] === -1) return null;
  const path: { x: number; y: number }[] = [];
  for (let c = goal; c !== start; c = prev[c]) path.push({ x: c % n, y: (c / n) | 0 });
  path.push({ x: sx, y: sy });
  return path.reverse();
}

const DOOR_COLORS = ["#6b1e1e", "#2f4a3a", "#3a3f4a", "#5a4630", "#1f2f4f", "#4a2a4f", "#2b2b2b", "#7a6a3a"];
const STYLES: DoorStyle[] = ["wood", "metal", "bars", "planks", "vault"];
const HANDLES: HandleStyle[] = ["lever", "knob", "ring", "bar", "wheel"];

export function buildLevel(): Level {
  const rnd = mulberry32(D.seed); // graine fixe par niveau → même labyrinthe à chaque partie
  const n = D.grid;
  const PATH_EFFECTS = D.pathEffects;
  const SIDE_EFFECTS = D.sideEffects;
  const area = (n / 25) ** 2;
  const grid: C[][] = Array.from({ length: n }, () => new Array<C>(n).fill(C.WALL));

  // 1) Backtracking récursif
  const stack = [{ x: 1, y: 1 }];
  grid[1][1] = C.FLOOR;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const dirs = [
      [2, 0],
      [-2, 0],
      [0, 2],
      [0, -2],
    ]
      .map((d) => ({ d, r: rnd() }))
      .sort((a, b) => a.r - b.r)
      .map((o) => o.d)
      .filter(([dx, dy]) => {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        return nx > 0 && ny > 0 && nx < n - 1 && ny < n - 1 && grid[ny][nx] === C.WALL;
      });
    if (!dirs.length) {
      stack.pop();
      continue;
    }
    const [dx, dy] = dirs[0];
    grid[cur.y + dy / 2][cur.x + dx / 2] = C.FLOOR;
    grid[cur.y + dy][cur.x + dx] = C.FLOOR;
    stack.push({ x: cur.x + dx, y: cur.y + dy });
  }

  // 2) Boucles + murs destructibles (raccourcis au laser)
  const thin: { x: number; y: number }[] = [];
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      if (grid[y][x] !== C.WALL) continue;
      const h = grid[y][x - 1] === C.FLOOR && grid[y][x + 1] === C.FLOOR;
      const v = grid[y - 1][x] === C.FLOOR && grid[y + 1][x] === C.FLOOR;
      if (h || v) thin.push({ x, y });
    }
  thin.sort(() => rnd() - 0.5);
  const loops = Math.round(8 * area);
  const breakables = Math.round(14 * area);
  thin.slice(0, loops).forEach((c) => (grid[c.y][c.x] = C.FLOOR));
  thin.slice(loops, loops + breakables).forEach((c) => (grid[c.y][c.x] = C.BREAKABLE));

  const start = { x: 1, y: 1 };
  const exit = { x: n - 2, y: n - 2 };
  grid[exit.y][exit.x] = C.EXIT;
  const path = bfs(grid, start.x, start.y, exit.x, exit.y)!;

  // 3) Portes : couloirs droits
  const isF = (x: number, y: number) => grid[y]?.[x] === C.FLOOR;
  const straight = (x: number, y: number): "x" | "y" | null => {
    if (isF(x - 1, y) && isF(x + 1, y) && !isF(x, y - 1) && !isF(x, y + 1)) return "x";
    if (isF(x, y - 1) && isF(x, y + 1) && !isF(x - 1, y) && !isF(x + 1, y)) return "y";
    return null;
  };
  const used = new Set<string>();
  const farFromUsed = (x: number, y: number, d: number) =>
    ![...used].some((k) => {
      const [ux, uy] = k.split(",").map(Number);
      return Math.abs(ux - x) + Math.abs(uy - y) < d;
    });
  const doors: DoorSpec[] = [];
  const makeDoor = (x: number, y: number, axis: "x" | "y", effects: [DoorEffect, DoorEffect], onPath: boolean) => {
    used.add(key(x, y));
    doors.push({
      id: doors.length,
      x,
      y,
      axis,
      effects,
      onPath,
      style: STYLES[Math.floor(rnd() * STYLES.length)],
      handle: HANDLES[Math.floor(rnd() * HANDLES.length)],
      color: DOOR_COLORS[Math.floor(rnd() * DOOR_COLORS.length)],
    });
  };

  // portes sur le chemin, réparties régulièrement (pas trop près du départ / de la sortie)
  const pathCandidates = path
    .map((p, i) => ({ ...p, i, axis: straight(p.x, p.y) }))
    .filter((p) => p.axis && p.i > 3 && p.i < path.length - 3);
  const wanted = PATH_EFFECTS.length;
  for (let k = 0; k < wanted; k++) {
    const target = Math.floor(((k + 0.5) / wanted) * pathCandidates.length);
    for (let off = 0; off < pathCandidates.length; off++) {
      const c = pathCandidates[(target + off) % pathCandidates.length];
      if (farFromUsed(c.x, c.y, 4)) {
        makeDoor(c.x, c.y, c.axis!, PATH_EFFECTS[k], true);
        break;
      }
    }
  }
  // la 1re porte du chemin doit être la lampe torche : on trie par position sur le chemin
  const order = new Map(path.map((p, i) => [key(p.x, p.y), i]));
  const pathDoors = doors.filter((d) => d.onPath).sort((a, b) => order.get(key(a.x, a.y))! - order.get(key(b.x, b.y))!);
  pathDoors.forEach((d, i) => (d.effects = PATH_EFFECTS[i]));

  // portes hors chemin
  const onPathSet = new Set(path.map((p) => key(p.x, p.y)));
  const side: { x: number; y: number; axis: "x" | "y" }[] = [];
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      const a = straight(x, y);
      if (a && !onPathSet.has(key(x, y)) && Math.abs(x - 1) + Math.abs(y - 1) > 4) side.push({ x, y, axis: a });
    }
  side.sort(() => rnd() - 0.5);
  let s = 0;
  for (const c of side) {
    if (s >= SIDE_EFFECTS.length) break;
    if (!farFromUsed(c.x, c.y, 4)) continue;
    makeDoor(c.x, c.y, c.axis, SIDE_EFFECTS[s++], false);
  }

  // 4) Zones sombres : deux tronçons du chemin après la lampe torche + une zone hors chemin
  const dark = new Set<string>();
  const firstDoorIdx = order.get(key(pathDoors[0].x, pathDoors[0].y)) ?? 10;
  const zone = (from: number, len: number) => {
    for (let i = from; i < Math.min(path.length - 2, from + len); i++) {
      const p = path[i];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if (grid[p.y + dy]?.[p.x + dx] !== C.WALL) dark.add(key(p.x + dx, p.y + dy));
    }
  };
  if (D.darkZones <= 2) {
    zone(firstDoorIdx + Math.floor(path.length * 0.12), 12);
    zone(Math.floor(path.length * 0.62), 14);
  } else {
    // zones réparties après la lampe torche
    const from = firstDoorIdx + 4;
    const span = path.length - 4 - from;
    for (let k = 0; k < D.darkZones; k++) zone(from + Math.floor((k / D.darkZones) * span), Math.floor(span / D.darkZones) - 3);
  }

  // 5) Lampes au plafond (certaines vacillent), jamais dans le noir
  const lamps: Lamp[] = [];
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      if (grid[y][x] !== C.FLOOR || dark.has(key(x, y)) || used.has(key(x, y))) continue;
      if ((x + y * 3) % 5 === 0 && rnd() < D.lampChance) lamps.push({ x, y, flicker: rnd() < (D.mood === "horror" ? 0.6 : D.mood === "tense" ? 0.45 : 0.35) });
    }

  // 6) Robots de patrouille : loin du départ, hors chemin, espacés entre eux
  const floors: { x: number; y: number }[] = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) if (grid[y][x] === C.FLOOR) floors.push({ x, y });
  const spread = (list: { x: number; y: number }[], count: number, minD: number, taken: { x: number; y: number }[] = []) => {
    const out: { x: number; y: number }[] = [];
    for (const f of list) {
      if (out.length >= count) break;
      if ([...out, ...taken].some((o) => Math.abs(o.x - f.x) + Math.abs(o.y - f.y) < minD)) continue;
      out.push(f);
    }
    return out;
  };
  const shuffled = floors.filter((f) => !used.has(key(f.x, f.y))).sort(() => rnd() - 0.5);
  const monsterSpawns = spread(
    shuffled.filter((f) => f.x + f.y > n * 0.8 && !onPathSet.has(key(f.x, f.y))),
    D.robots,
    6,
  );

  // 7) Fantômes (Difficile) : apparaissent toujours aux mêmes endroits, loin du départ
  const ghostSpawns = spread(
    shuffled.filter((f) => f.x + f.y > n * 0.7 && dark.has(key(f.x, f.y))).concat(shuffled.filter((f) => f.x + f.y > n)),
    D.ghosts,
    8,
    monsterSpawns,
  );

  // 8) Dalles mystère au sol (Moyen / Difficile) : moitié sur le chemin, moitié à côté
  const pads: Level["pads"] = [];
  if (D.pads.length) {
    const near = (x: number, y: number) => Math.abs(x - start.x) + Math.abs(y - start.y) < 6 || Math.abs(x - exit.x) + Math.abs(y - exit.y) < 3;
    const onPath = path.filter((p, i) => i > 6 && i % 3 === 0 && !used.has(key(p.x, p.y)) && !near(p.x, p.y));
    const offPath = shuffled.filter((f) => !onPathSet.has(key(f.x, f.y)) && !near(f.x, f.y));
    const half = Math.ceil(D.pads.length / 2);
    const pick = [
      ...spread(
        onPath.filter((_, i) => i % Math.max(1, Math.floor(onPath.length / half)) === 0),
        half,
        4,
      ),
    ];
    pick.push(...spread(offPath, D.pads.length - pick.length, 5, pick));
    pick.forEach((p, i) => {
      pads.push({ x: p.x, y: p.y, effect: D.pads[i % D.pads.length] });
      used.add(key(p.x, p.y));
    });
  }

  return { grid, start, exit, path, doors, dark, lamps, monsterSpawns, ghostSpawns, pads };
}