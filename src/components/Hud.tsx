"use client";
// 🩸 HUD : vie, bouclier, chrono, score, carte, objets, effets actifs, carte d'effet, aide permanente.
import type { HudState } from "@/game/engine";
import { HelpList } from "./Help";
import { DIFFS } from "@/game/difficulty";
import { ITEM_INFO } from "@/game/items";

/** Objets utilisables (touches 1 à 4). */
const USABLE = ["emp", "uv", "decoy", "kit"] as const;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function Hud({
  s,
  mapRef,
  touch,
  onHelp,
  onPause,
  onMap,
  onSettings,
  onFullscreen,
  isFs,
  onPickup,
}: {
  onPickup?: () => void;
  s: HudState | null;
  mapRef: React.RefObject<HTMLCanvasElement | null>;
  touch: boolean;
  onHelp: () => void;
  onPause: () => void;
  onMap: () => void;
  onSettings?: () => void;
  onFullscreen?: () => void;
  isFs?: boolean;
}) {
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
            <div className="hud-btns">
              <button className="lvl-badge" style={{ color: DIFFS[s.difficulty].color }} onClick={onPause} onPointerDown={(e) => e.stopPropagation()} title="Changer de niveau">
                {DIFFS[s.difficulty].icon} {DIFFS[s.difficulty].label}
              </button>
              <button className="hbtn" onClick={onHelp} onPointerDown={(e) => e.stopPropagation()}>
                ❓ <span>Aide{touch ? "" : " (H)"}</span>
              </button>
              {touch ? (
                <button className="hbtn" onClick={onPause} onPointerDown={(e) => e.stopPropagation()}>
                  ⏸
                </button>
              ) : (
                <button className="hbtn" onClick={onPause} onPointerDown={(e) => e.stopPropagation()} title="Pause (Échap ou P)">
                  ⏸ <span>Pause (Échap)</span>
                </button>
              )}
              {onFullscreen && (
                <button className="hbtn" onClick={onFullscreen} onPointerDown={(e) => e.stopPropagation()} title={isFs ? "Quitter le plein écran (G)" : "Plein écran (G)"}>
                  {isFs ? "⤡" : "⛶"}
                  {!touch && <span>(G)</span>}
                </button>
              )}
              {onSettings && (
                <button className="hbtn" onClick={onSettings} onPointerDown={(e) => e.stopPropagation()} title="Paramètres (O)">
                  ⚙{!touch && <span>(O)</span>}
                </button>
              )}
            </div>
          </div>

          <div className={`hud-timer ${s.lowTime ? "low" : ""}`}>
            <div className="t">{fmt(s.timeLeft)}</div>
            <div className="pts">⭐ {s.points} pts</div>
            <div className="swap">🔄 les portes changent dans {Math.ceil(s.swapIn)} s</div>
          </div>

          <div className="hud-status">
            {s.robotsNear > 0 && <div className="chip bad blink">🤖 Robot en chasse !</div>}
            {s.ghostsNear > 0 && <div className="chip bad blink">👻 Fantôme proche — lampe !</div>}
            {s.status.map((e) => (
              <div key={e.id} className={`chip ${e.bad ? "bad" : "good"}`}>
                {e.label} · {Math.ceil(e.t)}s
              </div>
            ))}
          </div>

          <div className="hud-items">
            <div className={`item ${s.hasFlashlight ? "" : "off"} ${s.flashOn ? "on" : ""}`}>
              {!touch && <div className="k">F · L</div>}
              <div className="n">🔦</div>
              {s.hasFlashlight ? (
                <div className={`batt ${s.flashLocked ? "locked" : ""}`}>
                  <div style={{ width: `${s.battery}%` }} />
                </div>
              ) : (
                <div className="sub">à trouver</div>
              )}
            </div>
            <div className={`item ${s.hasGun ? "" : "off"}`}>
              {!touch && <div className="k">CLIC</div>}
              <div className="n">🔫</div>
              <div className="sub">{s.hasGun ? `${s.shots} tirs` : "à trouver"}</div>
            </div>
            <div className="inv">
              {USABLE.map((k, i) => (
                <div key={k} className={`inv-slot ${s.inv[k] ? "" : "empty"}`} title={`${ITEM_INFO[k].label} — ${ITEM_INFO[k].desc}`}>
                  <span className="k">{i + 1}</span>
                  <span className="n">{ITEM_INFO[k].icon}</span>
                  <span className="c">{s.inv[k]}</span>
                </div>
              ))}
              {s.inv.key > 0 && (
                <div className="inv-slot" title={ITEM_INFO.key.desc}>
                  <span className="n">🗝️</span>
                  <span className="c">{s.inv.key}</span>
                </div>
              )}
            </div>
          </div>
          {touch && s.inv.key > 0 && <div className="key-badge">🗝️ ×{s.inv.key}</div>}

          <div className="crosshair" />
          {s.nearItem ? (
            <button
              className={`pickup-prompt ${s.nearItem.full ? "full" : ""}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                onPickup?.();
              }}
            >
              {!touch && <kbd>F</kbd>}
              <span className="pi">{s.nearItem.icon}</span>
              <span>
                <b>RAMASSER</b> {s.nearItem.label}
                {s.nearItem.full && <small> · plein</small>}
              </span>
            </button>
          ) : (
            s.hint && <div className="hint">{s.hint}</div>
          )}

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

          {s.helpOpen && (
            <div className="hud-help" onPointerDown={(e) => e.stopPropagation()}>
              <button className="help-x" onClick={onHelp}>✕</button>
              <HelpList compact touch={touch} />
            </div>
          )}
        </>
      )}
      <div className={`hud-map ${s?.mapBig ? "big" : ""}`} style={{ display: s ? undefined : "none" }} onClick={touch ? onMap : undefined}>
        <canvas ref={mapRef} width={500} height={500} />
        <div className="map-legend">
          <span className="lg you">▲ toi</span>
          <span className="lg door">▬ porte</span>
          <span className="lg exit">★ sortie</span>
          <span className="lg brk">■ mur fissuré</span>
          <span className="lg itm">◆ objet</span>
          <span className="lg trp">▲ piège</span>
          {!touch && <span className="lg key">M</span>}
        </div>
      </div>
    </div>
  );
}
