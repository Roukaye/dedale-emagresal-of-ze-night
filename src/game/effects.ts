// ✨ Pouvoirs des portes + combos (séquences de portes).
// L'apparence d'une porte ne dit RIEN de son effet, et chaque porte a 2 effets qui alternent toutes les 60 s.
// Chaque effet s'annonce par une "carte" claire au centre de l'écran (icône + titre + explication).
import type { DoorEffect } from "./level";
import { CFG, PTS } from "./config";
import type { Door } from "./doors";
import type { Engine } from "./engine";
import { Burst, FireJet, Portal, Spikes } from "./traps";
import { Robot } from "./robots";
import { tileCenter, toTile } from "./world";
import { C, TILE } from "./level";
import { D } from "./difficulty";

export const EFFECT_INFO: Record<DoorEffect, { label: string; good: boolean | null }> = {
  flashlight: { label: "Lampe torche", good: true },
  gun: { label: "Pistolet laser", good: true },
  shield: { label: "Bouclier", good: true },
  gunMode: { label: "Laser triple", good: true },
  heal: { label: "Soin", good: true },
  timeBonus: { label: "+30 s", good: true },
  spikes: { label: "Pics", good: false },
  fire: { label: "Feu", good: false },
  monster: { label: "Robot", good: false },
  teleport: { label: "Portail", good: null },
  pushback: { label: "Onde de choc", good: false },
  flip: { label: "Tête en bas", good: false },
  darkness: { label: "Panne", good: false },
  timePenalty: { label: "−20 s", good: false },
  invert: { label: "Commandes inversées", good: false },
  invertPoints: { label: "Points inversés", good: false },
  sound: { label: "Son surprise", good: null },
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
      g.card("🔦", "LAMPE TORCHE", "Appuie sur F pour l'allumer — indispensable dans le noir", "good");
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
    case "timePenalty":
      g.timeLeft -= 20;
      a?.buzz(0.6);
      g.card("⌛", "−20 SECONDES", "Le temps file plus vite…", "bad");
      break;
    case "spikes": {
      // piège télégraphié : le cercle clignote, on a le temps de s'écarter
      const at = g.pos.clone().lerp(door.center, 0.3);
      const warn = D.id === "easy" ? 0.9 : D.id === "medium" ? 0.75 : 0.65;
      const sp = new Spikes(at, 1.1, g.scene, warn);
      sp.onErupt = () => {
        a?.spikes();
        g.shake = 0.4;
      };
      g.add(sp);
      a?.warnBeep(1700);
      g.card("⚠️", "PIÈGE À PICS !", "Le sol clignote — écarte-toi du cercle !", "bad");
      break;
    }
    case "fire": {
      // étincelles + sifflement d'abord, puis les flammes : on a le temps de sortir du couloir
      const dir = door.n.clone().multiplyScalar(side);
      const warm = D.id === "easy" ? 0.8 : 0.6;
      g.add(new FireJet(door.center.clone(), dir, g.scene, 2.6, warm));
      g.world.addTempLight(door.center.clone().setY(1.3), 0xff7a1a, 8, 3.2 + warm, 1);
      a?.hiss();
      setTimeout(() => a?.fireWhoosh(), warm * 1000);
      g.card("🔥", "JET DE FLAMMES !", "Ça siffle… sors du couloir de la porte !", "bad");
      break;
    }
    case "monster": {
      // le robot se matérialise 2 cases derrière la porte (jamais collé au joueur)
      const far = door.center.clone().addScaledVector(door.n, -side * TILE * 2);
      let t = { x: toTile(far.x), y: toTile(far.z) };
      if (g.level.grid[t.y]?.[t.x] !== C.FLOOR) t = { x: toTile(beyond.x), y: toTile(beyond.z) };
      if (g.level.grid[t.y]?.[t.x] !== C.FLOOR) t = { x: door.spec.x, y: door.spec.y };
      g.robots.push(new Robot(t.x, t.y, g.scene));
      a?.teleportIn();
      g.card("🤖", "ROBOT EN APPROCHE", g.hands.hasGun ? "Abats-le : 3 tirs laser !" : "Fuis ou trouve une arme !", "bad");
      break;
    }
    case "teleport": {
      g.add(new Portal(door.center, door.base, g.scene));
      a?.portal();
      g.teleportIn = 1.3;
      g.card("🌀", "PORTAIL !", "Il t'aspire… en avant ou en arrière ?", "info");
      break;
    }
    case "pushback": {
      const i = g.nearestPathIndex();
      const target = g.level.path[Math.max(0, i - 9)];
      g.slideTo(tileCenter(target.x, target.y), 0.6);
      a?.thud(1.2);
      g.shake = 0.6;
      g.card("💥", "ONDE DE CHOC", "Elle te renvoie en arrière !", "bad");
      break;
    }
    case "flip":
      g.flipT = CFG.FLIP_TIME;
      a?.boing();
      g.card("🙃", "TÊTE EN BAS !", `Tu marches au plafond pendant ${CFG.FLIP_TIME} s`, "bad");
      break;
    case "darkness":
      g.world.blackout = 20;
      a?.powerDown();
      g.card("🌑", "PANNE DE COURANT", g.hands.hasFlashlight ? "Allume ta lampe : F" : "Avance prudemment…", "bad");
      break;
    case "invert":
      g.invertT = 12;
      a?.buzz(0.8);
      g.card("🔀", "COMMANDES INVERSÉES", "Avancer = reculer pendant 12 s", "bad");
      break;
    case "invertPoints":
      g.invertPtsT = 20;
      a?.buzz(0.6);
      g.card("➖", "POINTS INVERSÉS", "Pendant 20 s, chaque gain devient une perte !", "bad");
      break;
    case "sound": {
      a?.surprise();
      g.add(new Burst(beyond.clone().setY(1.6), g.scene, { count: 120, color: [0xff3d7f, 0x3dfcff, 0xffe23d][Math.floor(Math.random() * 3)], speed: 4, size: 0.07, life: 2, gravity: 3, additive: true }));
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
  { id: "echo", name: "ÉCHO", hint: "2 portes du même type d'affilée", reward: "La carte révèle les bonnes (vert) et mauvaises (rouge) portes — 30 s" },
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
