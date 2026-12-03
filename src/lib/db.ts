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

const SB_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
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
      Authorization: `Bearer ${SB_KEY}`,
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
  if (mem) return mem;
  try {
    mem = JSON.parse(await fs.readFile(FILE, "utf8")) as LocalDb;
  } catch {
    mem = { players: [], scores: [] };
  }
  return mem;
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

/** Classement : la MEILLEURE partie de chaque joueur, top N. */
export async function leaderboard(limit = 7): Promise<BoardRow[]> {
  if (usingSupabase) return sb<BoardRow[]>(`leaderboard?order=score.desc,time.asc&limit=${limit}`);
  const db = await local();
  const best = new Map<string, ScoreRow>();
  const games = new Map<string, number>();
  for (const s of db.scores) {
    games.set(s.player_id, (games.get(s.player_id) ?? 0) + 1);
    const b = best.get(s.player_id);
    if (!b || s.score > b.score || (s.score === b.score && s.time < b.time)) best.set(s.player_id, s);
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score || a.time - b.time)
    .slice(0, limit)
    .map((s) => ({
      ...s,
      username: db.players.find((p) => p.id === s.player_id)?.username ?? "?",
      games: games.get(s.player_id) ?? 1,
    }));
}

/** Rang (1 = meilleur) d'un score parmi les meilleurs scores de chaque joueur. */
export async function rankOf(score: number): Promise<number> {
  const all = await leaderboard(1000);
  return all.filter((r) => r.score > score).length + 1;
}
