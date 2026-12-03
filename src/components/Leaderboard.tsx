"use client";
// 🏆 Classement (meilleure partie de chaque joueur, top 7) + 📊 Mes résultats.
import { useEffect, useState } from "react";

export interface UserInfo {
  id: string;
  username: string;
}

interface BoardRow {
  player_id: string;
  username: string;
  score: number;
  time: number;
  doors: number;
  kills: number;
  win: boolean;
  games: number;
}
interface ScoreRow {
  id: string;
  score: number;
  time: number;
  doors: number;
  clicks: number;
  kills: number;
  walls: number;
  win: boolean;
  created_at: string;
}
interface Profile {
  scores: ScoreRow[];
  stats: { games: number; wins: number; bestScore: number; bestTime: number | null; mostDoors: number; mostKills: number };
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
const medal = (i: number) => ["🥇", "🥈", "🥉"][i] ?? `${i + 1}`;

export default function Leaderboard({ me, refreshKey = 0 }: { me?: UserInfo | null; refreshKey?: number }) {
  const [list, setList] = useState<BoardRow[] | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/scores?limit=7", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((l: BoardRow[]) => alive && (setList(l), setErr(false)))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  return (
    <div className="board">
      <h3>🏆 Top 7 des joueurs</h3>
      <p className="board-sub">Meilleure partie de chaque joueur</p>
      {err && <p className="empty">Classement indisponible pour le moment.</p>}
      {!err && !list && <p className="empty">Chargement…</p>}
      <ol>
        {list?.length === 0 && <li className="empty">Personne n&apos;est encore sorti… sois le premier !</li>}
        {list?.map((e, i) => (
          <li key={e.player_id} className={me && e.player_id === me.id ? "me" : ""}>
            <span className="rk">{medal(i)}</span>
            <span className="nm">
              {e.username}
              <small> · {e.games} partie{e.games > 1 ? "s" : ""}</small>
            </span>
            <span className="meta">{e.win ? `⏱ ${mmss(e.time)}` : "✝"} · 🚪{e.doors}</span>
            <span className="vl">{e.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function MyResults({ me, refreshKey = 0 }: { me: UserInfo; refreshKey?: number }) {
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch(`/api/players/${me.id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Profile) => alive && setP(d))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [me.id, refreshKey]);

  if (err) return <div className="board"><p className="empty">Résultats indisponibles.</p></div>;
  if (!p) return <div className="board"><p className="empty">Chargement…</p></div>;
  const s = p.stats;
  return (
    <div className="board">
      <h3>📊 Mes résultats — {me.username}</h3>
      <div className="records">
        <div><b>{s.bestScore}</b>meilleur score</div>
        <div><b>{s.bestTime !== null ? mmss(s.bestTime) : "—"}</b>meilleur temps</div>
        <div><b>{s.wins}/{s.games}</b>victoires</div>
        <div><b>{s.mostDoors}</b>portes max</div>
      </div>
      <ol className="history">
        {p.scores.length === 0 && <li className="empty">Aucune partie pour l&apos;instant.</li>}
        {p.scores.map((r) => (
          <li key={r.id} className={r.score === s.bestScore && s.bestScore > 0 ? "me" : ""}>
            <span className="rk">{r.win ? "🏁" : "✝"}</span>
            <span className="nm">{new Date(r.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
            <span className="meta">⏱ {mmss(r.time)} · 🚪{r.doors} · 🤖{r.kills}</span>
            <span className="vl">{r.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
