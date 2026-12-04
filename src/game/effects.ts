// ✨ Pouvoirs des portes + combos (séquences de portes).
// L'apparence d'une porte ne dit RIEN de son effet, et chaque porte a 2 effets qui alternent toutes les 60 s.
// RÈGLE STRICTE : ouvrir une porte n'est JAMAIS punitif — aucun effet ne retire de vie, de temps,
// ne déclenche de piège ni n'alerte d'ennemi. Les portes = exploration et progression ; le danger vient
// des robots, des fantômes et des pièges. Chaque effet s'annonce par une "carte" claire au centre de l'écran.
import type { DoorEffect } from "./level";
import { CFG, PTS } from "./config";
import type { Door } from "./doors";
import type { Engine } from "./engine";
import { Burst, Portal } from "./traps";
import { TILE } from "./level";
import { D } from "./difficulty";
import { ITEM_INFO, InvKind } from "./items";

export const EFFECT_INFO: Record<DoorEffect, { label: string; good: boolean | null }> = {
  flashlight: { label: "Lampe torche", good: true },
  gun: { label: "Pistolet laser", good: true },
  shield: { label: "Bouclier", good: true },
  gunMode: { label: "Laser triple", good: true },
  heal: { label: "Soin", good: true },
  timeBonus: { label: "+30 s", good: true },
  teleport: { label: "Portail", good: true },
  flip: { label: "Tête en bas", good: null },
  sound: { label: "Son surprise", good: null },
  reveal: { label: "Révélation", good: true },
  supply: { label: "Objet", good: true },
  bonusPts: { label: "+60 points", good: true },
};

/** L'effet actif d'une porte à l'instant t (alternance). */
export function activeEffect(door: Door, elapsed: number): DoorEffect {
  return door.spec.effects[Math.floor(elapsed / CFG.EFFECT_SWAP) % 2];
}

export function applyDoorEffect(g: Engine, door: Door, effect: DoorEffect) {
  const side = door.side(g.pos); // côté du joueur
  const beyond = door.center.clone().addScaledVector(door.n, -side * TILE); // case derrière la porte
  const a = g.audio;

  switch (effect) {
    case "flashlight":
      g.giveItem("flashlight");
      g.card("🔦", "LAMPE TORCHE", "F ou L pour l'allumer — indispensable dans le noir", "good");
      break;
    case "gun":
      g.giveItem("gun");
      g.card("🔫", "PISTOLET LASER", "Clic pour tirer · les murs fissurés explosent · 3 tirs par robot", "good");
      break;
    case "shield":
      g.shield = CFG.SHIELD_HITS;
      g.addPoints(PTS.item, "Bonus");
      a?.chime();
      g.card("🛡️", "BOUCLIER", `Absorbe les ${CFG.SHIELD_HITS} prochains coups`, "good");
      break;
    case "gunMode":
      g.tripleT = 25;
      a?.chime();
      g.card("🔱", "LASER TRIPLE", "Tes tirs partent en éventail pendant 25 s", "good");
      break;
    case "heal":
      g.hp = Math.min(CFG.MAX_HP, g.hp + 35);
      g.fx.u.heal.value = 1;
      g.addPoints(PTS.heal, "Bonus");
      g.add(new Burst(beyond.clone().setY(1.2), g.scene, { count: 60, color: 0x40ff90, speed: 2, size: 0.08, life: 1.4, gravity: -1, additive: true }));
      a?.chime();
      g.card("💚", "+35 VIE", "Une énergie bienfaisante t'envahit", "good");
      break;
    case "timeBonus":
      g.timeLeft += 30;
      g.addPoints(PTS.timeBonus, "Bonus");
      a?.chime();
      g.card("⏱️", "+30 SECONDES", "Le chrono te laisse respirer", "good");
      break;
    case "teleport": {
      g.add(new Portal(door.center, door.base, g.scene));
      a?.portal();
      g.teleportIn = 1.3;
      g.card("🌀", "PORTAIL !", "Il t'aspire… et te projette plus loin sur ta route", "good");
      break;
    }
    case "flip":
      g.flipT = CFG.FLIP_TIME;
      a?.boing();
      g.addPoints(15, "Bonus");
      g.card("🙃", "TÊTE EN BAS !", `${CFG.FLIP_TIME} s au plafond : les pièges du sol ne t'atteignent plus`, "info");
      break;
    case "reveal":
      g.reveal(7);
      a?.chime();
      g.card("👁", "RÉVÉLATION", "La carte se dévoile autour de toi et montre les pièges proches (20 s)", "good");
      break;
    case "supply": {
      const pool: InvKind[] = D.ghosts ? ["uv", "emp", "decoy", "kit"] : ["emp", "decoy", "kit"];
      const free = pool.filter((k) => g.inv[k] < ITEM_INFO[k].max);
      if (free.length) {
        const k = free[(door.spec.id + g.doorsOpened) % free.length];
        g.inv[k]++;
        a?.pickup();
        g.card(ITEM_INFO[k].icon, ITEM_INFO[k].label.toUpperCase(), `${ITEM_INFO[k].desc} (objet trouvé derrière la porte)`, "good");
      } else {
        g.addPoints(40, "Bonus");
        a?.chime();
        g.card("🎒", "+40 POINTS", "Ton sac est plein : la trouvaille se change en points", "good");
      }
      break;
    }
    case "bonusPts":
      g.addPoints(60, "Bonus");
      a?.chime();
      g.card("💎", "+60 POINTS", "Un trésor de laser game !", "good");
      break;
    case "sound": {
      a?.surprise();
      g.add(new Burst(beyond.clone().setY(1.6), g.scene, { count: 120, color: [0xff3d7f, 0x3dfcff, 0xffe23d][door.spec.id % 3], speed: 4, size: 0.07, life: 2, gravity: 3, additive: true }));
      g.addPoints(10, "Bonus");
      g.card("🎺", "SURPRISE !", "Rien de grave… juste un son étrange (+10)", "info");
      break;
    }
  }
}

// ───────────────────────── Combos ─────────────────────────
export interface OpenRecord {
  style: string;
  handle: string;
  color: string;
  t: number;
}

export const COMBOS = [
  { id: "echo", name: "ÉCHO", hint: "2 portes du même type d'affilée", reward: "La carte révèle les pièges proches — 30 s" },
  { id: "serrurier", name: "SERRURIER", hint: "4 poignées différentes d'affilée", reward: "+45 s et vie pleine" },
  { id: "fureur", name: "FUREUR", hint: "4 portes en moins de 20 s", reward: "Tir rapide + points ×2 — 20 s" },
] as const;

export function checkCombos(g: Engine, hist: OpenRecord[]) {
  const n = hist.length;
  const found = (id: string) => {
    const c = COMBOS.find((k) => k.id === id)!;
    g.combosFound.add(id);
    g.addPoints(PTS.combo, "Séquences secrètes");
    g.audio?.chime();
    setTimeout(() => g.audio?.chime(), 250);
    g.fx.u.flash.value = 0.15;
    g.card("⭐", `SÉQUENCE SECRÈTE : ${c.name}`, `${c.hint} → ${c.reward}`, "combo");
    hist.length = 0;
  };
  if (n >= 4 && hist[n - 1].t - hist[n - 4].t < 20) {
    g.furyT = 20;
    return found("fureur");
  }
  if (n >= 4 && new Set(hist.slice(-4).map((h) => h.handle)).size === 4) {
    g.timeLeft += 45;
    g.hp = CFG.MAX_HP;
    g.fx.u.heal.value = 1;
    return found("serrurier");
  }
  if (n >= 2 && hist[n - 1].style === hist[n - 2].style) {
    g.visionT = 30;
    return found("echo");
  }
}
