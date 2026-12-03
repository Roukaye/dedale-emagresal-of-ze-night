"use client";
// 🩸 HUD : vie, bouclier, chrono, score, carte, objets, effets actifs, carte d'effet, aide permanente.
import type { HudState } from "@/game/engine";
import { HelpList } from "./Help";

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function Hud({ s, mapRef }: { s: HudState | null; mapRef: React.RefObject<HTMLCanvasElement | null> }) {
  return (
    <div className="hud">
      {s && (
        <>
          <div className="hud-tl">
            <div className="bar hp">
              <span className="ico">❤</span>
              <div className="track">
                <div className="fill" style={{ width: `${s.hp}%` }} />
              </div>
              <span className="val">{s.hp}</span>
            </div>
            {s.shield > 0 && (
              <div className="shield">
                {"🛡️".repeat(s.shield)} <span>bouclier</span>
              </div>
            )}
            <div className="stats">
              <span title="Portes ouvertes">🚪 {s.doors}/{s.totalDoors}</span>
              <span title="Clics">🖱 {s.clicks}</span>
              <span title="Robots abattus">🤖 {s.kills}</span>
            </div>
          </div>

          <div className={`hud-timer ${s.lowTime ? "low" : ""}`}>
            <div className="t">{fmt(s.timeLeft)}</div>
            <div className="pts">⭐ {s.points} pts</div>
            <div className="swap">🔄 les portes changent dans {Math.ceil(s.swapIn)} s</div>
          </div>

          <div className="hud-status">
            {s.robotsNear > 0 && <div className="chip bad blink">🤖 Robot en chasse !</div>}
            {s.status.map((e) => (
              <div key={e.id} className={`chip ${e.bad ? "bad" : "good"}`}>
                {e.label} · {Math.ceil(e.t)}s
              </div>
            ))}
          </div>

          <div className="hud-items">
            <div className={`item ${s.hasFlashlight ? "" : "off"} ${s.flashOn ? "on" : ""}`}>
              <div className="k">F</div>
              <div className="n">🔦</div>
              {s.hasFlashlight ? (
                <div className="batt">
                  <div style={{ width: `${s.battery}%` }} />
                </div>
              ) : (
                <div className="sub">à trouver</div>
              )}
            </div>
            <div className={`item ${s.hasGun ? "" : "off"}`}>
              <div className="k">CLIC</div>
              <div className="n">🔫</div>
              <div className="sub">{s.hasGun ? `${s.shots} tirs` : "à trouver"}</div>
            </div>
          </div>

          <div className="crosshair" />
          {s.hint && <div className="hint">{s.hint}</div>}

          {s.card && (
            <div key={s.card.id} className={`fx-card ${s.card.kind}`}>
              <div className="fx-icon">{s.card.icon}</div>
              <div className="fx-title">{s.card.title}</div>
              <div className="fx-sub">{s.card.sub}</div>
            </div>
          )}

          <div className="msgs">
            {s.messages.slice(-3).map((m) => (
              <div key={m.id} className={`msg ${m.kind}`}>
                {m.text}
              </div>
            ))}
          </div>

          <div className={`hud-help ${s.helpOpen ? "" : "closed"}`}>
            {s.helpOpen ? <HelpList compact /> : null}
            <div className="help-k">
              <kbd>H</kbd> {s.helpOpen ? "masquer l'aide" : "aide"}
            </div>
          </div>
        </>
      )}
      <div className={`hud-map ${s?.mapBig ? "big" : ""}`} style={{ display: s ? undefined : "none" }}>
        <canvas ref={mapRef} width={500} height={500} />
        <div className="map-legend">
          <span className="lg you">▲ toi</span>
          <span className="lg door">▬ porte</span>
          <span className="lg exit">★ sortie</span>
          <span className="lg brk">■ mur fissuré</span>
          <span className="lg key">M</span>
        </div>
      </div>
    </div>
  );
}
