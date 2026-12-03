"use client";
// 🎞️ Coquille React : compte (pseudo) → menu → jeu → pause → fin + classements.
// Le moteur Three.js est importé dynamiquement côté client (pas de SSR).
import { useCallback, useEffect, useRef, useState } from "react";
import type { EndStats, Engine, HudState } from "@/game/engine";
import Hud from "./Hud";
import Leaderboard, { MyResults, UserInfo, mmss } from "./Leaderboard";
import { HelpList } from "./Help";

type Phase = "loading" | "menu" | "playing" | "end";
type Tab = "how" | "mine" | "board";
const LS_USER = "dedale-user";

export default function GameShell() {
  const mount = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<HudState | null>(null);
  const [end, setEnd] = useState<EndStats | null>(null);
  const [user, setUser] = useState<UserInfo | null>(null);
  const [userReady, setUserReady] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [loginMsg, setLoginMsg] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);
  const [tab, setTab] = useState<Tab>("how");
  const [muted, setMuted] = useState(false);
  const [run, setRun] = useState(0);
  const [rank, setRank] = useState<number | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // le navigateur se souvient du compte
  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem(LS_USER) ?? "null") as UserInfo | null;
      if (u?.id && u.username) setUser(u);
    } catch {
      /* ignore */
    }
    setUserReady(true);
  }, []);

  useEffect(() => {
    let disposed = false;
    let eng: Engine | null = null;
    (async () => {
      try {
        const { Engine } = await import("@/game/engine");
        if (disposed || !mount.current || !mapRef.current) return;
        eng = new Engine(mount.current, mapRef.current, {
          onHud: setHud,
          onEnd: (s) => {
            setEnd(s);
            setPhase("end");
          },
          onPause: setPaused,
        });
        engine.current = eng;
        setPhase("menu");
      } catch (e) {
        console.error(e);
        setError("WebGL indisponible ou erreur de chargement. Essaie Chrome / Edge à jour.");
      }
    })();
    return () => {
      disposed = true;
      eng?.dispose();
      engine.current = null;
    };
  }, [run]);

  // envoi du score à la fin (une seule fois par partie)
  const submitted = useRef<EndStats | null>(null);
  useEffect(() => {
    if (phase !== "end" || !end || !user || submitted.current === end) return;
    submitted.current = end;
    setSaveErr(null);
    fetch("/api/scores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId: user.id, ...end, combos: end.combos.length }),
    })
      .then(async (r) => {
        const j = (await r.json()) as { rank?: number; error?: string };
        if (!r.ok) throw new Error(j.error ?? "Erreur");
        setRank(j.rank ?? null);
        setRefresh((x) => x + 1);
      })
      .catch((e: Error) => setSaveErr(e.message || "Score non enregistré"));
  }, [phase, end, user]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginMsg(null);
    try {
      const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: nameInput }) });
      const j = (await r.json()) as { player?: UserInfo; created?: boolean; error?: string };
      if (!r.ok || !j.player) throw new Error(j.error ?? "Erreur");
      const u = { id: j.player.id, username: j.player.username };
      localStorage.setItem(LS_USER, JSON.stringify(u));
      setUser(u);
      setLoginMsg(j.created ? `Compte créé. Bienvenue ${u.username} !` : `Content de te revoir, ${u.username} !`);
    } catch (err) {
      setLoginMsg((err as Error).message);
    } finally {
      setLoginBusy(false);
    }
  };

  const logout = () => {
    localStorage.removeItem(LS_USER);
    setUser(null);
    setNameInput("");
    setLoginMsg(null);
  };

  const start = useCallback(() => {
    engine.current?.start();
    engine.current?.setMuted(muted);
    setPhase("playing");
  }, [muted]);

  const replay = () => {
    setEnd(null);
    setHud(null);
    setRank(null);
    setPaused(false);
    setPhase("loading");
    setRun((r) => r + 1);
  };

  const toggleMute = () => {
    setMuted((m) => {
      engine.current?.setMuted(!m);
      return !m;
    });
  };

  return (
    <div className="shell">
      <div ref={mount} className="stage" key={run} />
      <Hud s={phase === "playing" ? hud : null} mapRef={mapRef} />

      <button className="mute" onClick={toggleMute} title="Son">
        {muted ? "🔇" : "🔊"}
      </button>

      {phase === "loading" && (
        <div className="overlay center">
          <div className="loading">{error ?? "Le dédale se construit…"}</div>
        </div>
      )}

      {phase === "menu" && userReady && (
        <div className="overlay menu">
          <div className="menu-box">
            <h1 className="title">DÉDALE</h1>
            <div className="subtitle">emagresal of ze night</div>
            <p className="pitch">
              Un labyrinthe de laser game hanté. Chaque porte peut tout changer : un bonus, un piège, un objet… et ses effets changent avec le temps !
              Trouve la <b className="green">SORTIE</b> avant la fin du chrono.
            </p>

            {!user ? (
              <form className="login" onSubmit={login}>
                <div className="login-t">👤 Crée ton compte ou reconnecte-toi</div>
                <div className="login-row">
                  <input className="pseudo" placeholder="Ton pseudo" maxLength={16} value={nameInput} onChange={(e) => setNameInput(e.target.value)} autoFocus />
                  <button className="btn-start" type="submit" disabled={loginBusy || nameInput.trim().length < 2}>
                    {loginBusy ? "…" : "ENTRER"}
                  </button>
                </div>
                <div className="login-help">Nouveau pseudo = nouveau compte · Pseudo existant = tu retrouves ton compte et tes scores</div>
                {loginMsg && <div className="login-msg">{loginMsg}</div>}
              </form>
            ) : (
              <>
                <div className="who">
                  👤 <b>{user.username}</b> <button className="link" onClick={logout}>Changer de compte</button>
                </div>
                {loginMsg && <div className="login-msg">{loginMsg}</div>}
                <button className="btn-start big" onClick={start}>
                  ▶ JOUER
                </button>
              </>
            )}

            <div className="tabs main-tabs">
              <button className={tab === "how" ? "on" : ""} onClick={() => setTab("how")}>Comment jouer</button>
              {user && <button className={tab === "mine" ? "on" : ""} onClick={() => setTab("mine")}>Mes résultats</button>}
              <button className={tab === "board" ? "on" : ""} onClick={() => setTab("board")}>Classement</button>
            </div>
            <div className="tab-body">
              {tab === "how" && (
                <div className="board">
                  <HelpList />
                </div>
              )}
              {tab === "mine" && user && <MyResults me={user} refreshKey={refresh} />}
              {tab === "board" && <Leaderboard me={user} refreshKey={refresh} />}
            </div>
          </div>
        </div>
      )}

      {phase === "playing" && paused && (
        <div className="overlay center" onClick={() => engine.current?.lock()}>
          <div className="pause">
            <h2>PAUSE</h2>
            <p>Clique pour reprendre</p>
          </div>
        </div>
      )}

      {phase === "end" && end && (
        <div className="overlay end">
          <div className="end-box">
            <h1 className={end.win ? "win" : "lose"}>{end.win ? "TU T'EN ES SORTI !" : "GAME OVER"}</h1>
            <p className="reason">{end.reason}</p>
            <div className="score">{end.score}</div>
            <div className="score-l">
              points{rank ? ` · ${rank}ᵉ au classement` : ""}
              {saveErr && <span className="err"> · {saveErr}</span>}
            </div>
            <div className="breakdown">
              {end.breakdown.map((b) => (
                <div key={b.label} className={b.pts < 0 ? "neg" : ""}>
                  <span>{b.label}</span>
                  <b>{b.pts > 0 ? "+" : ""}{b.pts}</b>
                </div>
              ))}
            </div>
            <div className="grid-stats">
              <div><b>{mmss(end.time)}</b>temps</div>
              <div><b>{end.doors}</b>portes</div>
              <div><b>{end.clicks}</b>clics</div>
              <div><b>{end.shots}</b>tirs</div>
              <div><b>{end.walls}</b>murs détruits</div>
              <div><b>{end.kills}</b>robots</div>
              <div><b>{end.hp}</b>vie</div>
              <div><b>{end.combos.length}/3</b>combos</div>
            </div>
            <button className="btn-start" onClick={replay}>
              ↻ REJOUER
            </button>
            <div className="end-cols">
              {user && <MyResults me={user} refreshKey={refresh} />}
              <Leaderboard me={user} refreshKey={refresh} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
