// 👤 Connexion par pseudo : si le pseudo existe on se reconnecte à ce compte, sinon on le crée.
import { NextResponse } from "next/server";
import { cleanUsername, loginOrCreate } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON invalide" }, { status: 400 });
  }
  const username = cleanUsername(body.username);
  if (!username) return NextResponse.json({ error: "Pseudo : 2 à 16 caractères (lettres, chiffres, _ - .)" }, { status: 400 });
  try {
    const { player, created } = await loginOrCreate(username);
    return NextResponse.json({ player, created });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Serveur indisponible, réessaie" }, { status: 503 });
  }
}
