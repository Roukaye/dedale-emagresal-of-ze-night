// 🏆 Scores : GET = classement (meilleure partie de chaque joueur, top 7) · POST = enregistrer une partie.
import { NextResponse } from "next/server";
import { addScore, getPlayer, leaderboard, rankOf } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const limit = Math.min(50, Math.max(1, Number(new URL(req.url).searchParams.get("limit")) || 7));
  try {
    return NextResponse.json(await leaderboard(limit));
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
  const entry = {
    score: num(body.score, 100000),
    time: num(body.time, 3600),
    doors: num(body.doors, 100),
    clicks: num(body.clicks, 100000),
    shots: num(body.shots, 100000),
    kills: num(body.kills, 100),
    walls: num(body.walls, 100),
    combos: num(body.combos, 10),
    hp: num(body.hp, 100),
    win: Boolean(body.win),
  };
  try {
    const row = await addScore(player.id, entry);
    return NextResponse.json({ ok: true, id: row.id, rank: await rankOf(entry.score) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Enregistrement impossible" }, { status: 503 });
  }
}
