// 🗄️ Stockage des joueurs et des scores.
// - Production (Vercel) : Supabase via son API REST (PostgREST), clé "service role" côté serveur uniquement.
// - Développement : fichier JSON local (data/db.json) si Supabase n'est pas configuré.
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";

export interface Player {
  id: string;
  username: string;
  created_at: string;
}

export interface ScoreInput {
  score: number;
  time: number;
  doors: number;
  clicks: number;
  shots: number;
  kills: number;
  walls: number;
  combos: number;
  hp: number;
  win: boolean;
  difficulty: Diff;
}

export type Diff = "easy" | "medium" | "hard";
export const DIFF_IDS: Diff[] = ["easy", "medium", "hard"];

/** Classement global : somme des meilleurs scores de chaque niveau. */
export interface GlobalRow {
  player_id: string;
  username: string;
  score: number;
  best: Partial<Record<Diff, number>>;
  games: number;
}

export interface ScoreRow extends ScoreInput {
  id: string;
  player_id: string;
  created_at: string;
}

export interface BoardRow extends ScoreInput {
  player_id: string;
  username: string;
  created_at: string;
  games: number;
}

// L'intégration Vercel ↔ Supabase peut ajouter un préfixe (ex. STORAGE_SUPABASE_URL) : on accepte les deux.
const envEnding = (suffix: string) => process.env[suffix] ?? Object.entries(process.env).find(([k, v]) => k.endsWith(`_${suffix}`) && v)?.[1];
const SB_URL = (envEnding("SUPABASE_URL") ?? envEnding("NEXT_PUBLIC_SUPABASE_URL"))?.replace(/\/+$/, "");
const SB_KEY = envEnding("SUPABASE_SERVICE_ROLE_KEY") ?? envEnding("SUPABASE_SECRET_KEY");
export const usingSupabase = Boolean(SB_URL && SB_KEY);

/** Pseudo valide : 2 à 16 caractères, lettres / chiffres / _ - . */
export function cleanUsername(raw: unknown) {
  const u = String(raw ?? "")
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}_\-.]/gu, "")
    .slice(0, 16);
  return u.length >= 2 ? u : null;
}

// ───────────────────────── Supabase (REST) ─────────────────────────
async function sb<T>(pathAndQuery: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${SB_URL}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: SB_KEY!,
      // ancienne clé (JWT « service_role ») → Bearer ; nouvelle clé « sb_secret_… » → apikey seul
      ...(SB_KEY!.startsWith("eyJ") ? { Authorization: `Bearer ${SB_KEY}` } : {}),
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${await res.text()}`);
  const txt = await res.text();
  return (txt ? JSON.parse(txt) : null) as T;
}

// ───────────────────────── Fichier local (dev) ─────────────────────────
interface LocalDb {
  players: Player[];
  scores: ScoreRow[];
}
const FILE = process.env.VERCEL ? "/tmp/dedale-db.json" : path.join(process.cwd(), "data", "db.json");
let mem: LocalDb | null = null;
async function local(): Promise<LocalDb> {
  // relu à chaque appel : chaque route (et chaque instance serveur) voit les mêmes données
  try {
    mem = JSON.parse(await fs.readFile(FILE, "utf8")) as LocalDb;
  } catch {
    mem ??= { players: [], scores: [] };
  }
  return mem!;
}
async function persist() {
  try {
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(mem));
  } catch {
    /* lecture seule : on garde la mémoire */
  }
}

// ───────────────────────── API commune ─────────────────────────
/** Connexion par pseudo : renvoie le compte existant (insensible à la casse) ou le crée. */
export async function loginOrCreate(username: string): Promise<{ player: Player; created: boolean }> {
  const key = username.toLowerCase();
  if (usingSupabase) {
    const found = await sb<Player[]>(`players?username_key=eq.${encodeURIComponent(key)}&select=id,username,created_at`);
    if (found[0]) return { player: found[0], created: false };
    try {
      const made = await sb<Player[]>("players?select=id,username,created_at", {
        method: "POST",
        body: JSON.stringify({ username, username_key: key }),
      });
      return { player: made[0], created: true };
    } catch {
      // course : quelqu'un vient de créer le même pseudo
      const again = await sb<Player[]>(`players?username_key=eq.${encodeURIComponent(key)}&select=id,username,created_at`);
      return { player: again[0], created: false };
    }
  }
  const db = await local();
  const p = db.players.find((x) => x.username.toLowerCase() === key);
  if (p) return { player: p, created: false };
  const player = { id: randomUUID(), username, created_at: new Date().toISOString() };
  db.players.push(player);
  await persist();
  return { player, created: true };
}

export async function getPlayer(id: string): Promise<Player | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  if (usingSupabase) return (await sb<Player[]>(`players?id=eq.${id}&select=id,username,created_at`))[0] ?? null;
  return (await local()).players.find((p) => p.id === id) ?? null;
}

export async function addScore(playerId: string, s: ScoreInput): Promise<ScoreRow> {
  if (usingSupabase) return (await sb<ScoreRow[]>("scores", { method: "POST", body: JSON.stringify({ player_id: playerId, ...s }) }))[0];
  const db = await local();
  const row: ScoreRow = { id: randomUUID(), player_id: playerId, created_at: new Date().toISOString(), ...s };
  db.scores.push(row);
  await persist();
  return row;
}

export async function playerScores(playerId: string): Promise<ScoreRow[]> {
  if (usingSupabase) return sb<ScoreRow[]>(`scores?player_id=eq.${playerId}&order=created_at.desc&limit=50`);
  return (await local()).scores
    .filter((s) => s.player_id === playerId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 50);
}

/** Meilleure partie de chaque joueur pour chaque niveau (toutes lignes). */
async function bestRows(): Promise<BoardRow[]> {
  if (usingSupabase) return sb<BoardRow[]>(`leaderboard?select=*&order=score.desc&limit=5000`);
  const db = await local();
  const best = new Map<string, ScoreRow>();
  const games = new Map<string, number>();
  for (const raw of db.scores) {
    const s: ScoreRow = { ...raw, difficulty: raw.difficulty ?? "easy" };
    const k = `${s.player_id}|${s.difficulty}`;
    games.set(k, (games.get(k) ?? 0) + 1);
    const b = best.get(k);
    if (!b || s.score > b.score || (s.score === b.score && s.time < b.time)) best.set(k, s);
  }
  return [...best.entries()].map(([k, s]) => ({
    ...s,
    username: db.players.find((p) => p.id === s.player_id)?.username ?? "?",
    games: games.get(k) ?? 1,
  }));
}

/** Meilleurs scores d'un joueur par niveau. */
export async function playerBest(playerId: string): Promise<Partial<Record<Diff, number>>> {
  const out: Partial<Record<Diff, number>> = {};
  for (const r of await bestRows()) if (r.player_id === playerId) out[(r.difficulty ?? "easy") as Diff] = Math.max(out[(r.difficulty ?? "easy") as Diff] ?? 0, r.score);
  return out;
}

/** Classement d'un niveau : la MEILLEURE partie de chaque joueur, top N. */
export async function leaderboard(diff: Diff, limit = 7): Promise<BoardRow[]> {
  if (usingSupabase) return sb<BoardRow[]>(`leaderboard?difficulty=eq.${diff}&order=score.desc,time.asc&limit=${limit}`);
  return (await bestRows())
    .filter((r) => r.difficulty === diff)
    .sort((a, b) => b.score - a.score || a.time - b.time)
    .slice(0, limit);
}

/** Classement GLOBAL : somme des meilleurs scores Facile + Moyen + Difficile. */
export async function globalBoard(limit = 7): Promise<GlobalRow[]> {
  const map = new Map<string, GlobalRow>();
  for (const r of await bestRows()) {
    const g = map.get(r.player_id) ?? { player_id: r.player_id, username: r.username, score: 0, best: {}, games: 0 };
    const d = (r.difficulty ?? "easy") as Diff;
    g.best[d] = Math.max(g.best[d] ?? 0, r.score);
    g.games += r.games;
    map.set(r.player_id, g);
  }
  const rows = [...map.values()].map((g) => ({ ...g, score: DIFF_IDS.reduce((s, d) => s + (g.best[d] ?? 0), 0) }));
  return rows.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Rang (1 = meilleur) d'un score dans un niveau, et rang global d'un joueur. */
export async function rankOf(score: number, diff: Diff): Promise<number> {
  const all = await leaderboard(diff, 5000);
  return all.filter((r) => r.score > score).length + 1;
}
export async function globalRankOf(playerId: string): Promise<{ rank: number; total: number }> {
  const all = await globalBoard(100000);
  const i = all.findIndex((g) => g.player_id === playerId);
  return { rank: i + 1, total: i >= 0 ? all[i].score : 0 };
}