// Diagnostic sans secret : quel stockage est utilisé, et la base répond-elle ?
import { NextResponse } from "next/server";
import { leaderboard, usingSupabase } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await leaderboard("easy", 1);
    return NextResponse.json({ db: usingSupabase ? "supabase" : "local", ok: true });
  } catch (e) {
    return NextResponse.json({ db: usingSupabase ? "supabase" : "local", ok: false, error: String((e as Error).message).slice(0, 200) }, { status: 500 });
  }
}
