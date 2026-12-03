// 🎚️ Niveaux de difficulté : Facile / Moyen / Difficile.
// Chaque niveau a SON labyrinthe fixe (même graine à chaque partie), sa taille, son chrono,
// ses robots, ses pièges, son obscurité, son ambiance sonore… et un multiplicateur de score.
import type { DoorEffect } from "./level";

export type Difficulty = "easy" | "medium" | "hard";
export type PadEffect = "hurt" | "points" | "time" | "shield" | "laser" | "heal";
export type Mood = "fun" | "tense" | "horror";

export interface DiffCfg {
  id: Difficulty;
  label: string;
  icon: string;
  color: string;
  grid: number; // cases par côté (impair)
  seed: number;
  time: number; // secondes
  mult: number; // multiplicateur de score final
  robots: number; // robots de patrouille
  robotHp: number;
  robotSpeed: number;
  robotFireRate: number;
  robotDmg: number;
  trapMul: number; // multiplicateur de dégâts des pièges (pics, feu, pads)
  darkZones: number;
  ambient: number; // lumière d'ambiance (1 = normal)
  lampChance: number;
  fog: number;
  exposure: number;
  ghosts: number;
  pads: PadEffect[]; // dalles-pièges / bonus au sol
  mood: Mood;
  pathEffects: [DoorEffect, DoorEffect][];
  sideEffects: [DoorEffect, DoorEffect][];
  arrows: boolean; // flèches d'aide au sol
  desc: string[];
}

export const DIFFS: Record<Difficulty, DiffCfg> = {
  easy: {
    id: "easy",
    label: "Facile",
    icon: "🟢",
    color: "#3dff7a",
    grid: 25,
    seed: 20261203,
    time: 420,
    mult: 1,
    robots: 2,
    robotHp: 3,
    robotSpeed: 2.3,
    robotFireRate: 1.7,
    robotDmg: 8,
    trapMul: 1,
    darkZones: 2,
    ambient: 1,
    lampChance: 0.55,
    fog: 0.042,
    exposure: 1.45,
    ghosts: 0,
    pads: [],
    mood: "fun",
    arrows: true,
    pathEffects: [
      ["flashlight", "flashlight"],
      ["sound", "heal"],
      ["spikes", "timeBonus"],
      ["gun", "gun"],
      ["flip", "heal"],
      ["fire", "invert"],
      ["darkness", "timeBonus"],
      ["monster", "heal"],
      ["shield", "spikes"],
    ],
    sideEffects: [
      ["heal", "fire"],
      ["teleport", "teleport"],
      ["timeBonus", "monster"],
      ["invert", "heal"],
      ["teleport", "gunMode"],
      ["heal", "invertPoints"],
      ["timePenalty", "timeBonus"],
      ["spikes", "heal"],
      ["monster", "timeBonus"],
      ["flip", "teleport"],
      ["darkness", "pushback"],
      ["shield", "sound"],
    ],
    desc: ["Labyrinthe 25×25 · 7:00", "2 robots · pièges légers", "Flèches d'aide au sol", "Ambiance fun et lumineuse", "Score ×1"],
  },
  medium: {
    id: "medium",
    label: "Moyen",
    icon: "🟠",
    color: "#ffb13d",
    grid: 31,
    seed: 77031,
    time: 390,
    mult: 1.5,
    robots: 5,
    robotHp: 3,
    robotSpeed: 2.6,
    robotFireRate: 1.4,
    robotDmg: 10,
    trapMul: 1.4,
    darkZones: 3,
    ambient: 0.62,
    lampChance: 0.45,
    fog: 0.05,
    exposure: 1.3,
    ghosts: 0,
    pads: ["hurt", "points", "shield", "time", "heal", "hurt", "laser", "points", "hurt", "time", "heal", "shield"],
    mood: "tense",
    arrows: true,
    pathEffects: [
      ["flashlight", "flashlight"],
      ["spikes", "heal"],
      ["fire", "timeBonus"],
      ["gun", "gun"],
      ["monster", "shield"],
      ["darkness", "heal"],
      ["fire", "invert"],
      ["spikes", "timePenalty"],
      ["monster", "heal"],
      ["flip", "gunMode"],
      ["teleport", "fire"],
    ],
    sideEffects: [
      ["heal", "fire"],
      ["teleport", "teleport"],
      ["timeBonus", "monster"],
      ["invert", "spikes"],
      ["teleport", "gunMode"],
      ["heal", "invertPoints"],
      ["timePenalty", "timeBonus"],
      ["spikes", "heal"],
      ["monster", "monster"],
      ["flip", "teleport"],
      ["darkness", "pushback"],
      ["shield", "fire"],
      ["teleport", "spikes"],
      ["heal", "monster"],
    ],
    desc: ["Labyrinthe 31×31 · 6:30", "5 robots plus rapides", "Dalles-pièges : vie, points, temps", "Dalles-bonus : bouclier, laser, soin", "Plus sombre · Score ×1,5"],
  },
  hard: {
    id: "hard",
    label: "Difficile",
    icon: "🔴",
    color: "#ff2b5a",
    grid: 35,
    seed: 6660613,
    time: 360,
    mult: 2.2,
    robots: 7,
    robotHp: 4,
    robotSpeed: 2.9,
    robotFireRate: 1.15,
    robotDmg: 12,
    trapMul: 1.8,
    darkZones: 5,
    ambient: 0.32,
    lampChance: 0.36,
    fog: 0.062,
    exposure: 1.2,
    ghosts: 5,
    pads: ["hurt", "points", "time", "hurt", "shield", "hurt", "heal", "points", "time", "hurt", "laser", "hurt", "heal", "time"],
    mood: "horror",
    arrows: false,
    pathEffects: [
      ["flashlight", "flashlight"],
      ["spikes", "fire"],
      ["monster", "heal"],
      ["gun", "gun"],
      ["darkness", "fire"],
      ["monster", "spikes"],
      ["invertPoints", "heal"],
      ["fire", "flip"],
      ["monster", "timePenalty"],
      ["spikes", "shield"],
      ["darkness", "monster"],
      ["teleport", "heal"],
    ],
    sideEffects: [
      ["heal", "fire"],
      ["teleport", "teleport"],
      ["timePenalty", "monster"],
      ["invert", "spikes"],
      ["teleport", "gunMode"],
      ["fire", "invertPoints"],
      ["timePenalty", "timeBonus"],
      ["spikes", "heal"],
      ["monster", "monster"],
      ["flip", "teleport"],
      ["darkness", "pushback"],
      ["shield", "fire"],
      ["teleport", "spikes"],
      ["heal", "monster"],
      ["darkness", "darkness"],
      ["timeBonus", "fire"],
    ],
    desc: ["Labyrinthe 35×35 · 6:00", "7 robots blindés + 👻 fantômes", "Pièges très douloureux", "Presque noir · sons d'horreur", "Pas de flèches · Score ×2,2"],
  },
};

/** Difficulté de la partie en cours (lue par tous les modules du jeu). */
export let D: DiffCfg = DIFFS.easy;
export function setDifficulty(d: Difficulty) {
  D = DIFFS[d] ?? DIFFS.easy;
}
export const isDifficulty = (x: unknown): x is Difficulty => x === "easy" || x === "medium" || x === "hard";
