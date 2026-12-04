// 🎲 Variante de partie. Le labyrinthe de chaque niveau reste FIXE, mais chaque partie tire une graine
// qui décide (de façon déterministe : même graine = même configuration) :
// objets à ramasser, pièges intelligents, serrures des portes, mélange des effets des portes annexes,
// patrouilles des robots, caractère des fantômes, événements et rencontre rare.
// Règles d'équité : rien de dangereux près du départ, rien sur une porte, et le chemin reste toujours praticable.
import { C, DoorEffect, Level, key, mulberry32 } from "./level";
import { D } from "./difficulty";

export type ItemKind = "emp" | "uv" | "decoy" | "kit" | "shield" | "key";
export type TrapKind = "plate" | "vent" | "wire";
export type LockKind = "timing" | "rhythm" | "key";
export type EventKind = "blackout" | "reinforce" | "supply" | "echo";
export type GhostKind = "stalker" | "shy" | "drifter";

export interface TrapSpec {
  x: number;
  y: number;
  kind: TrapKind;
  /** axe du couloir (sens de la marche) */
  axis: "x" | "y";
  /** décalage du cycle (s) et période (s) pour les pièges cycliques */
  phase: number;
  period: number;
  /** côté du mur qui porte la buse (bouche de feu) */
  side: 1 | -1;
}

export interface RunPlan {
  seed: number;
  code: string;
  items: { x: number; y: number; kind: ItemKind }[];
  traps: TrapSpec[];
  locks: Map<number, LockKind>;
  events: { t: number; kind: EventKind }[];
  golden: { x: number; y: number } | null;
  robotSeeds: number[];
  ghostKinds: GhostKind[];
  /** graine secondaire pour les tirages en cours de partie (ravitaillement, renforts) */
  liveSeed: number;
}

export const newRunSeed = () => (Math.floor(Math.random() * 0x7ffffffe) + 1) >>> 0;
export const runCode = (seed: number) => seed.toString(36).toUpperCase().padStart(6, "0").slice(-6);

const ITEM_SETS: Record<string, ItemKind[]> = {
  easy: ["emp", "decoy", "kit", "shield", "uv", "emp"],
  medium: ["emp", "decoy", "kit", "shield", "uv", "emp", "decoy", "kit"],
  hard: ["uv", "emp", "decoy", "kit", "uv", "shield", "emp", "uv", "decoy", "kit"],
};
const TRAP_SETS: Record<string, TrapKind[]> = {
  easy: ["plate", "vent", "plate"],
  medium: ["plate", "vent", "wire", "plate", "vent", "wire"],
  hard: ["plate", "vent", "wire", "plate", "vent", "plate", "wire", "vent"],
};
const LOCK_SETS: Record<string, LockKind[]> = {
  easy: ["timing", "key", "timing"],
  medium: ["timing", "key", "rhythm", "timing"],
  hard: ["timing", "rhythm", "key", "timing", "rhythm", "key"],
};
const EVENT_POOL: Record<string, EventKind[]> = {
  easy: ["supply", "echo", "blackout"],
  medium: ["blackout", "reinforce", "supply", "echo"],
  hard: ["blackout", "reinforce", "supply", "echo"],
};
/** Récompenses des portes à carte d'accès (toujours de bons effets : ça vaut le détour). */
const VAULT_REWARDS: [DoorEffect, DoorEffect][] = [
  ["shield", "heal"],
  ["gunMode", "timeBonus"],
  ["heal", "timeBonus"],
  ["timeBonus", "shield"],
];

/**
 * Construit la configuration de la partie et ajuste les portes du niveau (effets des portes annexes
 * mélangés, portes à carte = récompenses). `level` vient d'être construit : on peut le modifier.
 */
export function buildRun(level: Level, seed: number): RunPlan {
  const rnd = mulberry32(seed ^ D.seed);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const shuffle = <T,>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const g = level.grid;
  const n = g.length;
  const { start, exit, path } = level;
  const isF = (x: number, y: number) => g[y]?.[x] === C.FLOOR;
  const man = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const pathIdx = new Map(path.map((p, i) => [key(p.x, p.y), i]));

  // ── cases réservées ──
  const doorTiles = new Set(level.doors.map((d) => key(d.x, d.y)));
  const nearDoor = (x: number, y: number) => level.doors.some((d) => man(d, { x, y }) <= 1);
  const padTiles = new Set(level.pads.map((p) => key(p.x, p.y)));
  const taken = new Set<string>([...doorTiles, ...padTiles, ...level.monsterSpawns.map((m) => key(m.x, m.y))]);
  const safeZone = (x: number, y: number) => man({ x, y }, start) < 7 || man({ x, y }, exit) < 3;
  const spaced = (x: number, y: number, list: { x: number; y: number }[], d: number) => !list.some((o) => man(o, { x, y }) < d);

  const floors: { x: number; y: number }[] = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) if (isF(x, y)) floors.push({ x, y });
  const straight = (x: number, y: number): "x" | "y" | null => {
    if (isF(x - 1, y) && isF(x + 1, y) && !isF(x, y - 1) && !isF(x, y + 1)) return "x";
    if (isF(x, y - 1) && isF(x, y + 1) && !isF(x - 1, y) && !isF(x + 1, y)) return "y";
    return null;
  };
  const neighbours = (x: number, y: number) => [isF(x + 1, y), isF(x - 1, y), isF(x, y + 1), isF(x, y - 1)].filter(Boolean).length;

  // ── 1) Serrures : quelques portes seulement (la plupart restent rapides) ──
  const pathDoors = level.doors.filter((d) => d.onPath && !d.effects.some((e) => e === "flashlight" || e === "gun"));
  const sideDoors = level.doors.filter((d) => !d.onPath);
  // effets des portes annexes mélangés entre elles
  const sideFx = shuffle(sideDoors.map((d) => d.effects));
  sideDoors.forEach((d, i) => (d.effects = sideFx[i]));
  const locks = new Map<number, LockKind>();
  const freeSide = shuffle([...sideDoors]);
  const freeAny = shuffle([...pathDoors, ...sideDoors]);
  for (const kind of LOCK_SETS[D.id]) {
    if (kind === "key") {
      // carte d'accès : seulement sur une porte annexe (jamais bloquant pour finir le niveau)
      const d = freeSide.find((s) => !locks.has(s.id));
      if (!d) continue;
      locks.set(d.id, "key");
      d.effects = pick(VAULT_REWARDS);
    } else {
      const d = freeAny.find((s) => !locks.has(s.id));
      if (d) locks.set(d.id, kind);
    }
  }

  // ── 2) Objets : moitié près du chemin (accessibles), moitié dans les culs-de-sac (récompense l'exploration) ──
  const items: RunPlan["items"] = [];
  const onPath = shuffle(path.filter((p, i) => i > 6 && i < path.length - 3 && !taken.has(key(p.x, p.y)) && !safeZone(p.x, p.y)));
  const deadEnds = shuffle(floors.filter((f) => neighbours(f.x, f.y) === 1 && !pathIdx.has(key(f.x, f.y)) && !taken.has(key(f.x, f.y)) && !safeZone(f.x, f.y)));
  const offPath = shuffle(floors.filter((f) => !pathIdx.has(key(f.x, f.y)) && !taken.has(key(f.x, f.y)) && !safeZone(f.x, f.y)));
  const placeItem = (kind: ItemKind, pools: { x: number; y: number }[][], minD: number) => {
    for (const pool of pools)
      for (const c of pool) {
        if (taken.has(key(c.x, c.y)) || !spaced(c.x, c.y, items, minD)) continue;
        items.push({ x: c.x, y: c.y, kind });
        taken.add(key(c.x, c.y));
        return true;
      }
    return false;
  };
  ITEM_SETS[D.id].forEach((kind, i) => placeItem(kind, i % 2 === 0 ? [onPath, offPath] : [deadEnds, offPath, onPath], 5));
  // cartes d'accès : sur le chemin, avant le milieu du niveau (on les trouve en jouant normalement)
  const keyCount = [...locks.values()].filter((k) => k === "key").length;
  const early = onPath.filter((p) => (pathIdx.get(key(p.x, p.y)) ?? 0) < path.length * 0.55);
  for (let k = 0; k < keyCount; k++) placeItem("key", [early, onPath], 4);

  // ── 3) Pièges intelligents : couloirs droits, loin des portes, du départ et de la sortie ──
  const traps: TrapSpec[] = [];
  const trapCand = shuffle(
    floors.filter((f) => {
      const k = key(f.x, f.y);
      if (taken.has(k) || safeZone(f.x, f.y) || nearDoor(f.x, f.y) || !straight(f.x, f.y)) return false;
      const i = pathIdx.get(k);
      return i === undefined || i > 9;
    }),
  );
  const trapOnPath = trapCand.filter((c) => pathIdx.has(key(c.x, c.y)));
  const trapOff = trapCand.filter((c) => !pathIdx.has(key(c.x, c.y)));
  TRAP_SETS[D.id].forEach((kind, i) => {
    const pool = i % 2 === 0 ? [...trapOnPath, ...trapOff] : [...trapOff, ...trapOnPath];
    const c = pool.find((p) => !taken.has(key(p.x, p.y)) && spaced(p.x, p.y, traps, 5));
    if (!c) return;
    taken.add(key(c.x, c.y));
    const period = kind === "vent" ? 4 + rnd() * 1.6 : kind === "wire" ? 4.6 + rnd() * 1.4 : 0;
    traps.push({ x: c.x, y: c.y, kind, axis: straight(c.x, c.y)!, phase: rnd() * (period || 1), period, side: rnd() < 0.5 ? 1 : -1 });
  });

  // ── 4) Événements : jamais dans la première minute ni dans la dernière ──
  const pool = shuffle([...EVENT_POOL[D.id]]);
  const count = D.id === "easy" ? 2 : 3;
  const span = D.time - 150;
  const events = Array.from({ length: count }, (_, i) => ({
    t: Math.round(70 + ((i + 0.25 + rnd() * 0.5) / count) * span),
    kind: pool[i % pool.length],
  }));

  // ── 5) Rencontre rare : robot doré (fuit, ne tire pas, vaut gros) ──
  let golden: RunPlan["golden"] = null;
  if (rnd() < 0.14) {
    const far = offPath.filter((f) => !taken.has(key(f.x, f.y)) && man(f, start) > n * 0.6);
    if (far.length) golden = pick(far);
  }

  return {
    seed,
    code: runCode(seed),
    items,
    traps,
    locks,
    events,
    golden,
    robotSeeds: Array.from({ length: 24 }, () => Math.floor(rnd() * 2 ** 31)),
    ghostKinds: level.ghostSpawns.map(() => pick<GhostKind>(["stalker", "shy", "drifter"])),
    liveSeed: Math.floor(rnd() * 2 ** 31),
  };
}
