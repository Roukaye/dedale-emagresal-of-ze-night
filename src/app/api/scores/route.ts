// 🏆 Scores
// GET ?difficulty=easy|medium|hard → top 7 du niveau (meilleure partie de chaque joueur)
// GET ?difficulty=all (défaut)     → classement GLOBAL (somme des meilleurs scores des 3 niveaux)
// POST                              → enregistrer une partie
import { NextResponse } from "next/server";
import { DIFF_IDS, Diff, addScore, getPlayer, globalBoard, globalRankOf, leaderboard, rankOf } from "@/lib/db";

export const dynamic = "force-dynamic";

const isDiff = (x: unknown): x is Diff => DIFF_IDS.includes(x as Diff);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const limit = Math.min(50, Math.max(1, Number(q.get("limit")) || 7));
  const d = q.get("difficulty");
  try {
    return NextResponse.json(isDiff(d) ? await leaderboard(d, limit) : await globalBoard(limit));
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Classement indisponible" }, { status: 503 });
  }
}

const num = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 });
  }
  const player = await getPlayer(String(body.playerId ?? ""));
  if (!player) return NextResponse.json({ error: "Compte inconnu — reconnecte-toi" }, { status: 401 });
  if (!isDiff(body.difficulty)) return NextResponse.json({ error: "Niveau invalide" }, { status: 400 });
  const entry = {
    score: num(body.score, 200000),
    time: num(body.time, 3600),
    doors: num(body.doors, 100),
    clicks: num(body.clicks, 100000),
    shots: num(body.shots, 100000),
    kills: num(body.kills, 100),
    walls: num(body.walls, 100),
    combos: num(body.combos, 10),
    hp: num(body.hp, 100),
    win: Boolean(body.win),
    difficulty: body.difficulty,
  };
  try {
    const row = await addScore(player.id, entry);
    const g = await globalRankOf(player.id);
    return NextResponse.json({ ok: true, id: row.id, rank: await rankOf(entry.score, entry.difficulty), globalRank: g.rank, globalScore: g.total });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Enregistrement impossible" }, { status: 503 });
  }
}
