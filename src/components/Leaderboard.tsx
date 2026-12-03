"use client";
// 🏆 Classements (Global + un par niveau, top 7) + 📊 Mes résultats.
import { useEffect, useState } from "react";
import { DIFFS, Difficulty } from "@/game/difficulty";

export interface UserInfo {
  id: string;
  username: string;
}

type BoardKey = "all" | Difficulty;

interface BoardRow {
  player_id: string;
  username: string;
  score: number;
  time?: number;
  doors?: number;
  win?: boolean;
  games: number;
  best?: Partial<Record<Difficulty, number>>;
}
interface ScoreRow {
  id: string;
  score: number;
  time: number;
  doors: number;
  kills: number;
  win: boolean;
  difficulty: Difficulty;
  created_at: string;
}
interface Profile {
  scores: ScoreRow[];
  best: Partial<Record<Difficulty, number>>;
  stats: { games: number; wins: number; globalScore: number; globalRank: number | null; bestTime: number | null; mostDoors: number; mostKills: number };
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;
const medal = (i: number) => ["🥇", "🥈", "🥉"][i] ?? `${i + 1}`;
const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

export default function Leaderboard({ me, refreshKey = 0, initial = "all" }: { me?: UserInfo | null; refreshKey?: number; initial?: BoardKey }) {
  const [board, setBoard] = useState<BoardKey>(initial);
  const [list, setList] = useState<BoardRow[] | null>(null);
  const [err, setErr] = useState(false);

  useEffect(() => setBoard(initial), [initial]);

  useEffect(() => {
    let alive = true;
    setList(null);
    fetch(`/api/scores?limit=7&difficulty=${board}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((l: BoardRow[]) => alive && (setList(l), setErr(false)))
      .catch(() => alive && setErr(true));
    return () => {
      alive = false;
    };
  }, [refreshKey, board]);

  return (
    <div className="board">
      <h3>🏆 Top 7</h3>
      <div className="tabs lvl-tabs">
        <button className={board === "all" ? "on" : ""} onClick={() => setBoard("all")}>🌍 Global</button>
        {LEVELS.map((d) => (
          <button key={d} className={board === d ? "on" : ""} onClick={() => setBoard(d)}>
            {DIFFS[d].icon} {DIFFS[d].label}
          </button>
        ))}
      </div>
      <p className="board-sub">
        {board === "all" ? "Somme de tes meilleurs scores Facile + Moyen + Difficile : chaque niveau compte !" : `Meilleure partie de chaque joueur en ${DIFFS[board].label}`}
      </p>
      {err && <p className="empty">Classement indisponible pour le moment.</p>}
      {!err && !list && <p className="empty">Chargement…</p>}
      <ol>
        {list?.length === 0 && <li className="empty">Personne pour l&apos;instant… sois le premier !</li>}
        {list?.map((e, i) => (
          <li key={e.player_id} className={me && e.player_id === me.id ? "me" : ""}>
            <span className="rk">{medal(i)}</span>
            <span className="nm">
              {e.username}
              <small> · {e.games} partie{e.games > 1 ? "s" : ""}</small>
            </span>
            {board === "all" ? (
              <span className="meta">
                {LEVELS.map((d) => (
                  <span key={d} title={DIFFS[d].label}>
                    {DIFFS[d].icon}
                    {e.best?.[d] ?? 0}{" "}
                  </span>
                ))}
              </span>
            ) : (
              <span className="meta">{e.win ? `⏱ ${mmss(e.time ?? 0)}` : "✝"} · 🚪{e.doors}</span>
            )}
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
        <div className="glob">
          <b>{s.globalScore}</b>score global{s.globalRank ? ` · ${s.globalRank}ᵉ` : ""}
        </div>
        {LEVELS.map((d) => (
          <div key={d}>
            <b>{p.best?.[d] ?? "—"}</b>
            {DIFFS[d].icon} record {DIFFS[d].label}
          </div>
        ))}
      </div>
      <p className="board-sub">
        {s.wins}/{s.games} victoires{s.bestTime !== null ? ` · meilleur temps ${mmss(s.bestTime)}` : ""}
      </p>
      <ol className="history">
        {p.scores.length === 0 && <li className="empty">Aucune partie pour l&apos;instant.</li>}
        {p.scores.map((r) => (
          <li key={r.id} className={r.score > 0 && r.score === p.best?.[r.difficulty] ? "me" : ""}>
            <span className="rk">{DIFFS[r.difficulty]?.icon ?? "🟢"}</span>
            <span className="nm">
              {r.win ? "🏁" : "✝"} {new Date(r.created_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
            </span>
            <span className="meta">⏱ {mmss(r.time)} · 🚪{r.doors} · 🤖{r.kills}</span>
            <span className="vl">{r.score}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
