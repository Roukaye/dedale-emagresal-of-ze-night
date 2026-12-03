"use client";
// 🎞️ Coquille React : compte (pseudo) → choix du niveau → jeu → pause → fin + classements.
// Le menu s'affiche tout de suite ; le moteur Three.js du niveau choisi se construit en arrière-plan.
import { useCallback, useEffect, useRef, useState } from "react";
import type { EndStats, Engine, HudState } from "@/game/engine";
import { DIFFS, Difficulty, isDifficulty } from "@/game/difficulty";
import { getAudio } from "@/game/audio";
import Hud from "./Hud";
import Leaderboard, { MyResults, UserInfo, mmss } from "./Leaderboard";
import { HelpList } from "./Help";
import TouchControls from "./TouchControls";

type Phase = "menu" | "playing" | "end";
type Tab = "how" | "mine" | "board";
const LS_USER = "dedale-user";
const LS_LEVEL = "dedale-level";
const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

/** Connexion par pseudo (crée le compte s'il n'existe pas) ; met à jour le navigateur. */
async function relogin(username: string): Promise<UserInfo | null> {
  try {
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }) });
    const j = (await r.json()) as { player?: UserInfo };
    if (!r.ok || !j.player) return null;
    const u = { id: j.player.id, username: j.player.username };
    localStorage.setItem(LS_USER, JSON.stringify(u));
    return u;
  } catch {
    return null;
  }
}

function detectTouch() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: coarse)").matches || (navigator.maxTouchPoints > 0 && window.matchMedia("(hover: none)").matches);
}

export default function GameShell() {
  const mount = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const [phase, setPhase] = useState<Phase>("menu");
  const [ready, setReady] = useState(false);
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
  const [level, setLevel] = useState<Difficulty>("easy");
  const [rank, setRank] = useState<{ rank: number; globalRank: number; globalScore: number } | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [touch, setTouch] = useState(false);
  const [portraitOk, setPortraitOk] = useState(false);
  const autoStart = useRef(false);

  // le navigateur se souvient du compte et du dernier niveau
  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem(LS_USER) ?? "null") as UserInfo | null;
      if (u?.id && u.username) {
        setUser(u);
        // resynchronise le compte avec la base (ex. compte créé avant l'arrivée de Supabase)
        void relogin(u.username).then((fresh) => fresh && fresh.id !== u.id && setUser(fresh));
      }
      const l = localStorage.getItem(LS_LEVEL);
      if (isDifficulty(l)) setLevel(l);
    } catch {
      /* ignore */
    }
    setTouch(detectTouch());
    setUserReady(true);
  }, []);

  // 🔊 déblocage du son au tout premier geste (exigé par Safari / iOS / Chrome)
  useEffect(() => {
    const unlock = () => {
      try {
        getAudio().unlock();
      } catch {
        /* pas de Web Audio */
      }
    };
    const vis = () => {
      try {
        getAudio().visibility(document.visibilityState === "visible");
      } catch {
        /* ignore */
      }
    };
    const opts = { capture: true, passive: true } as const;
    window.addEventListener("pointerdown", unlock, opts);
    window.addEventListener("touchend", unlock, opts);
    window.addEventListener("keydown", unlock, opts);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pointerdown", unlock, opts);
      window.removeEventListener("touchend", unlock, opts);
      window.removeEventListener("keydown", unlock, opts);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  // moteur du niveau choisi (reconstruit si on change de niveau ou qu'on rejoue)
  useEffect(() => {
    if (!userReady) return;
    let disposed = false;
    let eng: Engine | null = null;
    setReady(false);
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
          difficulty: level,
          touch: detectTouch(),
        });
        engine.current = eng;
        setReady(true);
      } catch (e) {
        console.error(e);
        setError("WebGL indisponible ou erreur de chargement. Mets ton navigateur à jour (Chrome, Safari, Edge, Firefox).");
      }
    })();
    return () => {
      disposed = true;
      eng?.dispose();
      engine.current = null;
    };
  }, [run, level, userReady]);

  // envoi du score à la fin (une seule fois par partie)
  const submitted = useRef<EndStats | null>(null);
  useEffect(() => {
    if (phase !== "end" || !end || !user || submitted.current === end) return;
    submitted.current = end;
    setSaveErr(null);
    const send = (playerId: string) =>
      fetch("/api/scores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...end, playerId, combos: end.combos.length }),
      });
    send(user.id)
      .then(async (r) => {
        if (r.status !== 401) return r;
        // compte inconnu côté serveur → on le recrée avec le même pseudo et on renvoie la partie
        const fresh = await relogin(user.username);
        if (!fresh) return r;
        setUser(fresh);
        return send(fresh.id);
      })
      .then(async (r) => {
        const j = (await r.json()) as { rank?: number; globalRank?: number; globalScore?: number; error?: string };
        if (!r.ok) throw new Error(j.error ?? "Erreur");
        setRank({ rank: j.rank ?? 0, globalRank: j.globalRank ?? 0, globalScore: j.globalScore ?? 0 });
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

  const chooseLevel = (d: Difficulty) => {
    if (d === level) return;
    localStorage.setItem(LS_LEVEL, d);
    setLevel(d);
  };

  const start = useCallback(() => {
    const eng = engine.current;
    if (!eng) return false;
    let audio;
    try {
      audio = getAudio();
      audio.unlock();
    } catch {
      audio = undefined;
    }
    if (touch) {
      // mobile : plein écran + paysage quand le navigateur le permet (Android)
      const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
      try {
        const p = el.requestFullscreen?.({ navigationUI: "hide" }) ?? el.webkitRequestFullscreen?.();
        void Promise.resolve(p)
          .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.("landscape"))
          .catch(() => {});
      } catch {
        /* iPhone : pas de plein écran */
      }
    }
    eng.start(audio);
    eng.setMuted(muted);
    setPhase("playing");
    return true;
  }, [muted, touch]);

  // « Rejouer » : dès que le nouveau labyrinthe est prêt, on repart
  useEffect(() => {
    // on n'efface le drapeau que si le NOUVEAU moteur a vraiment démarré
    if (ready && autoStart.current && phase === "menu" && start()) autoStart.current = false;
  }, [ready, phase, start]);

  const replay = (again: boolean) => {
    setEnd(null);
    setHud(null);
    setRank(null);
    setPaused(false);
    setReady(false);
    autoStart.current = again;
    setPhase("menu");
    setRun((r) => r + 1);
  };

  /** Depuis la pause : nouvelle partie dans le niveau choisi (le même = recommencer). */
  const switchLevel = (d: Difficulty) => {
    localStorage.setItem(LS_LEVEL, d);
    setEnd(null);
    setHud(null);
    setRank(null);
    setPaused(false);
    setReady(false);
    autoStart.current = true;
    setPhase("menu");
    setLevel(d);
    setRun((r) => r + 1);
  };

  const toggleMute = () => {
    setMuted((m) => {
      engine.current?.setMuted(!m);
      try {
        getAudio().setMuted(!m);
      } catch {
        /* ignore */
      }
      return !m;
    });
  };

  const D = DIFFS[level];
  return (
    <div className={`shell ${touch ? "is-touch" : ""} ${phase === "playing" ? "is-playing" : ""} ${paused ? "is-paused" : ""}`}>
      <div ref={mount} className="stage" key={`${run}-${level}`} />
      <Hud
        s={phase === "playing" ? hud : null}
        mapRef={mapRef}
        touch={touch}
        onHelp={() => engine.current?.toggleHelp()}
        onPause={() => engine.current?.pause()}
        onMap={() => engine.current?.toggleMap()}
      />
      {phase === "playing" && touch && !paused && <TouchControls engine={engine} hud={hud} />}

      <button className="mute" onClick={toggleMute} title="Son">
        {muted ? "🔇" : "🔊"}
      </button>

      {phase === "menu" && userReady && !autoStart.current && (
        <div className="overlay menu">
          <div className="menu-box">
            <h1 className="title">DÉDALE</h1>
            <div className="subtitle">emagresal of ze night</div>
            <p className="pitch">
              Un labyrinthe de laser game. Chaque porte peut tout changer : un bonus, un piège, un objet… et ses effets changent avec le temps ! Trouve la{" "}
              <b className="green">SORTIE</b> avant la fin du chrono.
            </p>

            {!user ? (
              <form className="login" onSubmit={login}>
                <div className="login-t">👤 Crée ton compte ou reconnecte-toi</div>
                <div className="login-row">
                  <input className="pseudo" placeholder="Ton pseudo" maxLength={16} value={nameInput} onChange={(e) => setNameInput(e.target.value)} autoFocus={!touch} />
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
                <div className="levels-t">Choisis ton niveau</div>
                <div className="levels">
                  {LEVELS.map((d) => {
                    const c = DIFFS[d];
                    return (
                      <button key={d} className={`level ${d} ${level === d ? "on" : ""}`} style={{ ["--lc" as string]: c.color }} onClick={() => chooseLevel(d)}>
                        <div className="lv-h">
                          {c.icon} {c.label}
                        </div>
                        <ul>
                          {c.desc.map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ul>
                      </button>
                    );
                  })}
                </div>
                <button className="btn-start big" onClick={start} disabled={!ready}>
                  {error ? "⚠ Erreur" : ready ? `▶ JOUER — ${D.icon} ${D.label}` : "⏳ Préparation du labyrinthe…"}
                </button>
                {error && <div className="err">{error}</div>}
                {touch && <div className="login-help">📱 Tourne ton téléphone en paysage et monte le son 🔊</div>}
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
                  <HelpList touch={touch} />
                </div>
              )}
              {tab === "mine" && user && <MyResults me={user} refreshKey={refresh} />}
              {tab === "board" && <Leaderboard me={user} refreshKey={refresh} />}
            </div>
          </div>
        </div>
      )}

      {phase === "menu" && autoStart.current && (
        <div className="overlay center">
          <div className="loading">⏳ Nouveau départ…</div>
        </div>
      )}

      {phase === "playing" && paused && (
        <div className="overlay center pause-ov">
          <div className="pause" onClick={(e) => e.stopPropagation()}>
            <h2>PAUSE</h2>
            <div className="pause-menu">
              <button className="resume" onClick={() => engine.current?.lock()}>
                ▶ Continuer
              </button>
              <div className="levels-t">Recommencer en</div>
              <div className="pause-levels">
                {LEVELS.map((d) => (
                  <button key={d} className={d === level ? "on" : ""} style={{ ["--lc" as string]: DIFFS[d].color }} onClick={() => switchLevel(d)}>
                    {DIFFS[d].icon} {DIFFS[d].label}
                  </button>
                ))}
              </div>
              <button className="alt" onClick={() => replay(false)}>
                ↩ Quitter vers le menu
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === "playing" && touch && !portraitOk && (
        <div className="rotate-hint" onClick={() => setPortraitOk(true)}>
          <div className="rot-ico">📱↻</div>
          <p>Tourne ton téléphone en mode paysage</p>
          <small>(touche pour jouer quand même)</small>
        </div>
      )}

      {phase === "end" && end && (
        <div className="overlay end">
          <div className="end-box">
            <h1 className={end.win ? "win" : "lose"}>{end.win ? "TU T'EN ES SORTI !" : "GAME OVER"}</h1>
            <p className="reason">
              {DIFFS[end.difficulty].icon} Niveau {DIFFS[end.difficulty].label} · {end.reason}
            </p>
            <div className="score">{end.score}</div>
            <div className="score-l">
              points{rank?.rank ? ` · ${rank.rank}ᵉ en ${DIFFS[end.difficulty].label}` : ""}
              {rank?.globalRank ? ` · ${rank.globalRank}ᵉ au classement global (${rank.globalScore})` : ""}
              {saveErr && <span className="err"> · {saveErr}</span>}
            </div>
            <div className="breakdown">
              {end.breakdown.map((b) => (
                <div key={b.label} className={b.pts < 0 ? "neg" : ""}>
                  <span>{b.label}</span>
                  <b>
                    {b.pts > 0 ? "+" : ""}
                    {b.pts}
                  </b>
                </div>
              ))}
            </div>
            <div className="grid-stats">
              <div><b>{mmss(end.time)}</b>temps</div>
              <div><b>{end.doors}</b>portes</div>
              <div><b>{end.kills}</b>robots</div>
              <div><b>{end.walls}</b>murs détruits</div>
              <div><b>{end.shots}</b>tirs</div>
              <div><b>{end.hp}</b>vie</div>
            </div>
            <div className="end-actions">
              <button className="btn-start" onClick={() => replay(true)}>
                ↻ REJOUER
              </button>
              <button className="btn-start ghost" onClick={() => replay(false)}>
                🎚️ Changer de niveau
              </button>
            </div>
            <div className="end-cols">
              {user && <MyResults me={user} refreshKey={refresh} />}
              <Leaderboard me={user} refreshKey={refresh} initial={end.difficulty} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
