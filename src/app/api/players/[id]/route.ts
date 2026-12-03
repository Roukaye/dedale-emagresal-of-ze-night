// 📊 Profil d'un joueur : ses parties (récentes) + ses records.
import { NextResponse } from "next/server";
import { getPlayer, playerScores } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const player = await getPlayer(id);
  if (!player) return NextResponse.json({ error: "Compte inconnu" }, { status: 404 });
  const scores = await playerScores(id);
  const best = scores.reduce<(typeof scores)[number] | null>((b, s) => (!b || s.score > b.score ? s : b), null);
  const wins = scores.filter((s) => s.win);
  return NextResponse.json({
    player,
    scores,
    stats: {
      games: scores.length,
      wins: wins.length,
      bestScore: best?.score ?? 0,
      bestTime: wins.length ? Math.min(...wins.map((s) => s.time)) : null,
      mostDoors: Math.max(0, ...scores.map((s) => s.doors)),
      mostKills: Math.max(0, ...scores.map((s) => s.kills)),
    },
  });
}
