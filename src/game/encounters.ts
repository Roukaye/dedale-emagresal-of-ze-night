// 🎲 Rencontres de pièges, tirées par la graine de partie (même graine = mêmes pièges).
// Chaque partie a un THÈME dominant (pics, électricité, lasers, feu, machines, discrétion) qui pèse sur
// les types de pièges ; les rencontres sont de petites séquences reliées (vague de pics, dalle piégée qui
// réveille les pics suivants, laser + sol électrique…). Rarement : une « salle au trésor » protégée par une
// combinaison de pièges, avec une récompense au bout d'un cul-de-sac.
//
// Équité : rien près du départ (< 8 cases) ni de la sortie (< 3), jamais à moins de 3 cases d'une porte,
// pièges espacés, et sur le chemin obligatoire uniquement des pièges qu'on passe avec du timing.
import { C, Level, key } from "./level";
import { D } from "./difficulty";
import type { ItemKind, TrapKind, TrapSpec } from "./run";

type Tile = { x: number; y: number };

const THEMES: { id: string; label: string; kinds: TrapKind[] }[] = [
  { id: "spikes", label: "Salle des pics", kinds: ["spikes", "fake", "spikes", "crusher"] },
  { id: "electric", label: "Haute tension", kinds: ["electric", "laser", "electric", "sentinel"] },
  { id: "lasers", label: "Réseau laser", kinds: ["laser", "rotor", "wire", "laser"] },
  { id: "fire", label: "Fournaise", kinds: ["vent", "vent", "spikes", "mine"] },
  { id: "machines", label: "Salle des machines", kinds: ["crusher", "rotor", "mine", "crusher"] },
  { id: "stealth", label: "Surveillance", kinds: ["sentinel", "wire", "mine", "laser"] },
];

/** Types autorisés par difficulté (le facile reste lisible). */
const ALLOWED: Record<string, TrapKind[]> = {
  easy: ["spikes", "laser", "electric", "vent", "fake", "wire", "mine"],
  medium: ["spikes", "laser", "electric", "vent", "fake", "wire", "mine", "crusher", "rotor", "sentinel"],
  hard: ["spikes", "laser", "electric", "vent", "fake", "wire", "mine", "crusher", "rotor", "sentinel"],
};
const COUNT: Record<string, number> = { easy: 5, medium: 7, hard: 9 };

/** Séquences sur 2–3 cases d'un couloir droit (le premier piège réveille les suivants). */
const SEQUENCES: Record<string, TrapKind[][]> = {
  easy: [["spikes", "spikes"], ["laser"], ["vent", "spikes"]],
  medium: [["spikes", "spikes", "spikes"], ["fake", "spikes"], ["laser", "vent"], ["electric", "wire"], ["crusher", "crusher"]],
  hard: [["spikes", "spikes", "spikes"], ["electric", "laser"], ["crusher", "crusher"], ["fake", "mine"], ["laser", "electric", "laser"], ["vent", "crusher"]],
};

export function buildEncounters(level: Level, rnd: () => number, taken: Set<string>, items: { x: number; y: number; kind: ItemKind }[]) {
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const g = level.grid;
  const n = g.length;
  const { start, exit, path } = level;
  const isF = (x: number, y: number) => g[y]?.[x] === C.FLOOR;
  const man = (a: Tile, b: Tile) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const pathIdx = new Map(path.map((p, i) => [key(p.x, p.y), i]));
  const straight = (x: number, y: number): "x" | "y" | null => {
    if (isF(x - 1, y) && isF(x + 1, y) && !isF(x, y - 1) && !isF(x, y + 1)) return "x";
    if (isF(x, y - 1) && isF(x, y + 1) && !isF(x - 1, y) && !isF(x + 1, y)) return "y";
    return null;
  };
  const degree = (x: number, y: number) => [isF(x + 1, y), isF(x - 1, y), isF(x, y + 1), isF(x, y - 1)].filter(Boolean).length;
  const doorDist = (x: number, y: number) => Math.min(99, ...level.doors.map((d) => man(d, { x, y })));
  const ok = (x: number, y: number) => !taken.has(key(x, y)) && isF(x, y) && man({ x, y }, start) >= 8 && man({ x, y }, exit) >= 3 && doorDist(x, y) >= 3 && (pathIdx.get(key(x, y)) ?? 99) > 9;

  const theme = pick(THEMES);
  const allowed = ALLOWED[D.id];
  const themed = theme.kinds.filter((k) => allowed.includes(k));
  const traps: TrapSpec[] = [];
  const groups: Tile[][] = [];
  const spaced = (t: Tile) => groups.every((gr) => gr.every((o) => man(o, t) >= 5));
  let gid = 0;

  const spec = (x: number, y: number, kind: TrapKind, axis: "x" | "y", extra: Partial<TrapSpec> = {}): TrapSpec => {
    const slow = D.id === "easy" ? 1.25 : D.id === "medium" ? 1 : 0.85;
    const period = kind === "spikes" ? (3.2 + rnd() * 1.1) * slow : kind === "vent" ? (4 + rnd() * 1.6) * slow : kind === "crusher" ? (3.8 + rnd() * 1.2) * slow : kind === "wire" ? 4.6 + rnd() * 1.4 : 0;
    const L = D.id === "easy" ? 1 : D.id === "medium" ? 2 : 3;
    const variant =
      kind === "spikes" ? (L >= 2 && rnd() < 0.35 ? 1 : 0) : kind === "vent" ? (rnd() < 0.35 ? 1 : 0) : kind === "rotor" ? (L >= 2 && rnd() < 0.5 ? 1 : 0) : Math.floor(rnd() * 6);
    return { x, y, kind, axis, phase: rnd() * Math.max(1, period), period, side: rnd() < 0.5 ? 1 : -1, variant, group: gid, links: [], ...extra };
  };

  /** Cases consécutives d'un couloir droit à partir de (x,y), dans l'axe. */
  const run = (t: Tile, axis: "x" | "y", len: number) => {
    const out: Tile[] = [];
    for (let i = 0; i < len; i++) {
      const c = axis === "x" ? { x: t.x + i, y: t.y } : { x: t.x, y: t.y + i };
      if (!ok(c.x, c.y) || straight(c.x, c.y) !== axis) return null;
      out.push(c);
    }
    return out;
  };

  const add = (tiles: Tile[], kinds: TrapKind[], axis: "x" | "y") => {
    const first = traps.length;
    tiles.forEach((t, i) => {
      // vague : chaque piège décalé d'une fraction de période (on passe en suivant la vague)
      const s = spec(t.x, t.y, kinds[i], axis);
      if (i > 0 && kinds[i] === kinds[0] && s.period) s.phase = (traps[first].phase + i * 0.55) % s.period;
      // dans une séquence à pression, la dalle piégée / la mine réveille les suivants
      if (kinds[i] === "spikes" && i > 0 && kinds[0] === "fake") s.variant = 1;
      traps.push(s);
      taken.add(key(t.x, t.y));
    });
    for (let i = first; i < traps.length - 1; i++) traps[i].links.push(i + 1);
    groups.push(tiles);
    gid++;
  };

  const floors: Tile[] = [];
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) if (isF(x, y)) floors.push({ x, y });
  const shuffled = <T,>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const onPath = shuffled(floors.filter((f) => pathIdx.has(key(f.x, f.y))));
  const offPath = shuffled(floors.filter((f) => !pathIdx.has(key(f.x, f.y))));

  /** Longueur de ligne de vue dans un sens (pour orienter une caméra). */
  const sight = (t: Tile, dx: number, dy: number) => {
    let k = 0;
    while (isF(t.x + dx * (k + 1), t.y + dy * (k + 1)) && k < 8) k++;
    return k;
  };

  const placeOne = (kind: TrapKind, pool: Tile[]) => {
    for (const t of pool) {
      if (!ok(t.x, t.y) || !spaced(t)) continue;
      if (kind === "rotor") {
        if (degree(t.x, t.y) < 3) continue;
        add([t], ["rotor"], "x");
        return true;
      }
      const axis = straight(t.x, t.y);
      if (!axis) continue;
      if (kind === "sentinel") {
        const [dx, dy] = axis === "x" ? [1, 0] : [0, 1];
        const fwd = sight(t, dx, dy);
        const back = sight(t, -dx, -dy);
        if (Math.max(fwd, back) < 3) continue;
        const s = spec(t.x, t.y, "sentinel", axis);
        s.variant = fwd >= back ? 1 : 0;
        traps.push(s);
        taken.add(key(t.x, t.y));
        groups.push([t]);
        gid++;
        return true;
      }
      add([t], [kind], axis);
      return true;
    }
    return false;
  };

  const placeSeq = (kinds: TrapKind[], pool: Tile[]) => {
    for (const t of pool) {
      const axis = straight(t.x, t.y);
      if (!axis) continue;
      const tiles = run(t, axis, kinds.length);
      if (!tiles || !tiles.every(spaced)) continue;
      add(tiles, kinds, axis);
      return true;
    }
    return false;
  };

  // ── rencontres ──
  const total = COUNT[D.id];
  const seqs = SEQUENCES[D.id].filter((s) => s.every((k) => allowed.includes(k)));
  const nSeq = D.id === "easy" ? 2 : D.id === "medium" ? 3 : 4;
  for (let i = 0; i < total; i++) {
    const pool = i % 2 === 0 ? [...onPath, ...offPath] : [...offPath, ...onPath];
    if (i < nSeq) {
      // séquences : de préférence celles qui collent au thème
      const fav = seqs.filter((s) => s.some((k) => themed.includes(k)));
      if (placeSeq(pick(fav.length && rnd() < 0.7 ? fav : seqs), pool)) continue;
    }
    const kind = rnd() < 0.65 && themed.length ? pick(themed) : pick(allowed);
    if (!placeOne(kind, pool)) placeOne(pick(["spikes", "vent", "laser"] as TrapKind[]), pool);
  }

  // ── rare : salle au trésor (cul-de-sac gardé par une combinaison) ──
  if (rnd() < (D.id === "easy" ? 0.25 : 0.4)) {
    const ends = shuffled(offPath.filter((f) => degree(f.x, f.y) === 1 && !taken.has(key(f.x, f.y)) && man(f, start) >= 8));
    for (const e of ends) {
      // remonter le couloir depuis le cul-de-sac
      const dir = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].find(([dx, dy]) => isF(e.x + dx, e.y + dy))!;
      const a = { x: e.x + dir[0], y: e.y + dir[1] };
      const b = { x: a.x + dir[0], y: a.y + dir[1] };
      const axis: "x" | "y" = dir[0] ? "x" : "y";
      if (![a, b].every((t) => ok(t.x, t.y) && straight(t.x, t.y) === axis && spaced(t))) continue;
      const combo: TrapKind[] = D.id === "easy" ? ["spikes", "laser"] : pick<TrapKind[]>([["fake", "electric"], ["laser", "crusher"], ["spikes", "laser"], ["mine", "vent"]]).filter((k) => allowed.includes(k));
      if (combo.length < 2) continue;
      // entrée (b) puis case devant le trésor (a)
      add([b, a], combo, axis);
      items.push({ x: e.x, y: e.y, kind: pick<ItemKind>(["shield", "emp", "uv", "kit"]) });
      taken.add(key(e.x, e.y));
      break;
    }
  }

  return { traps, theme: { id: theme.id, label: theme.label } };
}
