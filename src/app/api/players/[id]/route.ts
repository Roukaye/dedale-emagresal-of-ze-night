// 📊 Profil d'un joueur : ses parties (récentes), ses records par niveau et son rang global.
import { NextResponse } from "next/server";
import { getPlayer, globalRankOf, playerBest, playerScores } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const player = await getPlayer(id);
  if (!player) return NextResponse.json({ error: "Compte inconnu" }, { status: 404 });
  const scores = (await playerScores(id)).map((s) => ({ ...s, difficulty: s.difficulty ?? "easy" }));
  const wins = scores.filter((s) => s.win);
  const best = await playerBest(id);
  const g = await globalRankOf(id);
  return NextResponse.json({
    player,
    scores,
    best,
    stats: {
      games: scores.length,
      wins: wins.length,
      globalScore: g.total,
      globalRank: g.rank || null,
      bestTime: wins.length ? Math.min(...wins.map((s) => s.time)) : null,
      mostDoors: Math.max(0, ...scores.map((s) => s.doors)),
      mostKills: Math.max(0, ...scores.map((s) => s.kills)),
    },
  });
}
