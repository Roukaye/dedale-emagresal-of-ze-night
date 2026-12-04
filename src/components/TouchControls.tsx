"use client";
// 📱 Commandes tactiles (téléphone / tablette) :
// - moitié gauche : joystick qui apparaît sous le pouce (pousser à fond = courir)
// - moitié droite : glisser pour regarder
// - boutons : ✋ action (ouvrir / tirer, maintenir = rafale), 🔦 lampe, 🗺️ carte
import { useEffect, useRef, useState } from "react";
import type { Engine, HudState } from "@/game/engine";
import { ITEM_INFO } from "@/game/items";

const USABLE = ["emp", "uv", "decoy", "kit"] as const;
const R = 58; // rayon du joystick (px)

const capture = (e: React.PointerEvent) => {
  try {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  } catch {
    /* pointeur déjà relâché */
  }
};

export default function TouchControls({ engine, hud }: { engine: React.RefObject<Engine | null>; hud: HudState | null }) {
  const [stick, setStick] = useState<{ ox: number; oy: number; kx: number; ky: number } | null>(null);
  const moveId = useRef<number | null>(null);
  const lookId = useRef<number | null>(null);
  const last = useRef({ x: 0, y: 0 });
  const origin = useRef({ x: 0, y: 0 });

  // sécurité : si l'app perd le focus, on relâche tout
  useEffect(() => {
    const reset = () => {
      moveId.current = lookId.current = null;
      setStick(null);
      if (engine.current) engine.current.touchMove = { x: 0, y: 0, run: false };
      engine.current?.touchAction(false);
    };
    window.addEventListener("blur", reset);
    return () => window.removeEventListener("blur", reset);
  }, [engine]);

  const onMoveDown = (e: React.PointerEvent) => {
    if (moveId.current !== null) return;
    moveId.current = e.pointerId;
    capture(e);
    origin.current = { x: e.clientX, y: e.clientY };
    setStick({ ox: e.clientX, oy: e.clientY, kx: 0, ky: 0 });
  };
  const onMoveMove = (e: React.PointerEvent) => {
    if (e.pointerId !== moveId.current) return;
    let dx = e.clientX - origin.current.x;
    let dy = e.clientY - origin.current.y;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      // le joystick suit le pouce s'il dépasse (plus confortable)
      origin.current.x += (dx / d) * (d - R);
      origin.current.y += (dy / d) * (d - R);
      dx = (dx / d) * R;
      dy = (dy / d) * R;
    }
    const m = Math.min(1, d / R);
    const dead = m < 0.12;
    if (engine.current) engine.current.touchMove = { x: dead ? 0 : dx / R, y: dead ? 0 : -dy / R, run: m > 0.93 };
    setStick({ ox: origin.current.x, oy: origin.current.y, kx: dx, ky: dy });
  };
  const onMoveUp = (e: React.PointerEvent) => {
    if (e.pointerId !== moveId.current) return;
    moveId.current = null;
    setStick(null);
    if (engine.current) engine.current.touchMove = { x: 0, y: 0, run: false };
  };

  const onLookDown = (e: React.PointerEvent) => {
    if (lookId.current !== null) return;
    lookId.current = e.pointerId;
    capture(e);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const onLookMove = (e: React.PointerEvent) => {
    if (e.pointerId !== lookId.current) return;
    engine.current?.touchLook(e.clientX - last.current.x, e.clientY - last.current.y);
    last.current = { x: e.clientX, y: e.clientY };
  };
  const onLookUp = (e: React.PointerEvent) => {
    if (e.pointerId === lookId.current) lookId.current = null;
  };

  const btn = (f: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      f();
    },
  });

  const near = hud?.nearDoor;
  return (
    <div className="touch-ui">
      <div className="tz tz-left" onPointerDown={onMoveDown} onPointerMove={onMoveMove} onPointerUp={onMoveUp} onPointerCancel={onMoveUp}>
        {stick ? (
          <>
            <div className="stick-base" style={{ left: stick.ox, top: stick.oy }} />
            <div className="stick-knob" style={{ left: stick.ox + stick.kx, top: stick.oy + stick.ky }} />
          </>
        ) : (
          <div className="stick-hint">🕹️</div>
        )}
      </div>
      <div className="tz tz-right" onPointerDown={onLookDown} onPointerMove={onLookMove} onPointerUp={onLookUp} onPointerCancel={onLookUp} />

      <div className="tbtns">
        <button
          className={`tbtn action ${near ? "door" : hud?.hasGun ? "gun" : ""}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            engine.current?.touchAction(true);
          }}
          onPointerUp={() => engine.current?.touchAction(false)}
          onPointerCancel={() => engine.current?.touchAction(false)}
          onPointerLeave={() => engine.current?.touchAction(false)}
        >
          <span>{near ? "✋" : hud?.hasGun ? "🔫" : "✋"}</span>
          <small>{near ? "OUVRIR" : hud?.hasGun ? "TIRER" : "ACTION"}</small>
        </button>
        <button className="tbtn jump" {...btn(() => engine.current?.jump())} aria-label="Sauter">
          <span>⤒</span>
          <small>SAUT</small>
        </button>
        <button className={`tbtn small flash ${hud?.hasFlashlight ? "" : "off"} ${hud?.flashOn ? "lit" : ""}`} {...btn(() => engine.current?.toggleFlashlight())}>
          🔦
        </button>
        <button className="tbtn small map" {...btn(() => engine.current?.toggleMap())}>
          🗺️
        </button>
        {hud?.nearItem && (
          <button className={`tbtn grab ${hud.nearItem.full ? "full" : ""}`} {...btn(() => engine.current?.pickup())}>
            <span>{hud.nearItem.icon}</span>
            <small>RAMASSER</small>
          </button>
        )}
      </div>
      {hud && USABLE.some((k) => hud.inv[k] > 0) && (
        <div className="titems">
          {USABLE.filter((k) => hud.inv[k] > 0).map((k) => (
            <button key={k} className="titem" {...btn(() => engine.current?.useItem(k))} aria-label={ITEM_INFO[k].label}>
              <span>{ITEM_INFO[k].icon}</span>
              <b>{hud.inv[k]}</b>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
