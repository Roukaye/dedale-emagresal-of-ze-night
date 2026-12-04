// ⚙️ Constantes de gameplay — tout ce qu'on règle se trouve ici.

export const CFG = {
  TIME_LIMIT: 420, // 7 minutes
  LOW_TIME: 60, // alarme + rouge pulsé
  MAX_HP: 100,

  EYE: 1.65,
  RADIUS: 0.3,
  WALK: 3.4,
  RUN: 5.4, // Shift (pas d'endurance : course illimitée)
  TURN_SPEED: 2.3, // rad/s (flèches gauche/droite)
  MOUSE_SENS: 0.0021,

  // saut : nerveux, pas flottant (apex ≈ 0,8 m, ≈ 0,5 s en l'air)
  GRAVITY: 26,
  JUMP_V: 6.4,
  AIR_CONTROL: 3, // réactivité de la direction en l'air (au sol : 10)
  COYOTE: 0.1, // secondes pour sauter juste après avoir quitté le sol
  JUMP_BUFFER: 0.13, // un appui juste avant l'atterrissage est mémorisé
  HEAD: 0.12, // haut du crâne au-dessus des yeux

  DOOR_W: 1.3,
  DOOR_H: 2.3,
  DOOR_REACH: 2.8, // distance max pour ouvrir une porte (clic / E)
  DOOR_MAX: 1.75, // angle max (rad)
  DOOR_TRIGGER: 0.5, // angle qui déclenche l'effet
  DOOR_FRICTION: 2.2,
  DOOR_OPEN_SPEED: 3.4, // vitesse d'ouverture automatique (rad/s)
  EFFECT_SWAP: 60, // les effets des portes alternent toutes les 60 s

  BATTERY_DRAIN: 0.6, // %/s lampe allumée
  BATTERY_REGEN: 0.5, // %/s lampe éteinte

  GUN_COOLDOWN: 0.3,
  SOLID_WALL_PENALTY: 5, // secondes perdues en tirant sur un mur solide

  ROBOT_HP: 3,
  ROBOT_SPEED: 2.3,
  ROBOT_RANGE: 6, // distance à laquelle il s'arrête pour tirer
  ROBOT_FIRE_RATE: 1.7, // secondes entre deux tirs
  ROBOT_DMG: 8,
  BOLT_SPEED: 13,
  SHIELD_HITS: 3,
  FLIP_TIME: 12,
  LIGHT_POOL: 6,
} as const;

/** Points gagnés / perdus (le score en direct). */
export const PTS = {
  door: 20,
  heal: 10,
  timeBonus: 15,
  item: 25,
  wallBreak: 15,
  solidWall: -10,
  kill: 50,
  combo: 75,
  hurt: -5,
  win: 500,
  perSecondLeft: 10,
  perHp: 5,
} as const;
