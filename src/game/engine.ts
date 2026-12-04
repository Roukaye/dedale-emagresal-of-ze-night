// 🎮 Moteur principal : boucle, entrées, joueur, collisions, portes, tir, robots, état HUD.
// TypeScript pur (aucun React) — chargé côté client uniquement.
import * as THREE from "three";
import { buildLevel, C, DoorEffect, Level, TILE, WALL_H, key, mulberry32 } from "./level";
import { CFG, PTS } from "./config";
import { World, tileCenter, toTile } from "./world";
import { Door, buildDoors } from "./doors";
import { Hands } from "./hands";
import { FX } from "./fx";
import { Audio } from "./audio";
import { drawMinimap } from "./minimap";
import { Bolt, Robot } from "./robots";
import { Beam, Burst, DamageSource, FireJet, Shockwave, Transient } from "./traps";
import { EFFECT_INFO, OpenRecord, activeEffect, applyDoorEffect, checkCombos } from "./effects";
import { D, Difficulty, PadEffect, setDifficulty } from "./difficulty";
import { Ghost, Pad } from "./hazards";
import { EventKind, ItemKind, RunPlan, buildRun, newRunSeed } from "./run";
import { Decoy, INV_KINDS, ITEM_INFO, InvKind, Pickup } from "./items";
import { makeTrap } from "./floortraps";
import type { Trap, TrapEnv, TrapSound } from "./trapbase";
import { DoorLock } from "./doorlocks";

export type MsgKind = "info" | "good" | "bad" | "combo";
export interface HudMsg {
  id: number;
  text: string;
  kind: MsgKind;
  t: number;
}
export interface HudCard {
  id: number;
  icon: string;
  title: string;
  sub: string;
  kind: MsgKind;
}
export interface HudState {
  hp: number;
  shield: number;
  battery: number;
  timeLeft: number;
  points: number;
  doors: number;
  totalDoors: number;
  clicks: number;
  shots: number;
  kills: number;
  hasFlashlight: boolean;
  flashOn: boolean;
  hasGun: boolean;
  status: { id: string; label: string; t: number; bad: boolean }[];
  hint: string | null;
  messages: HudMsg[];
  card: HudCard | null;
  mapBig: boolean;
  helpOpen: boolean;
  swapIn: number;
  lowTime: boolean;
  inDark: boolean;
  robotsNear: number;
  ghostsNear: number;
  nearDoor: boolean;
  difficulty: Difficulty;
  /** inventaire (charges) */
  inv: Record<InvKind, number>;
  /** objet à portée de ramassage */
  nearItem: { kind: ItemKind; icon: string; label: string; full: boolean } | null;
  /** code de la partie (graine) */
  runCode: string;
  /** lampe vide : en recharge jusqu'à 25 % */
  flashLocked: boolean;
}
export interface EndStats {
  win: boolean;
  reason: string;
  score: number;
  points: number;
  time: number;
  timeLeft: number;
  hp: number;
  doors: number;
  clicks: number;
  shots: number;
  kills: number;
  walls: number;
  combos: string[];
  breakdown: { label: string; pts: number }[];
  difficulty: Difficulty;
}
export interface EngineOpts {
  onHud: (s: HudState) => void;
  onEnd: (s: EndStats) => void;
  onPause: (p: boolean) => void;
  difficulty: Difficulty;
  touch: boolean;
  /** graine de partie (optionnelle : tirée au hasard sinon) — même graine = même configuration */
  seed?: number;
}

export type PointCat = "Portes" | "Bonus" | "Dalles" | "Murs détruits" | "Robots" | "Fantômes" | "Séquences secrètes" | "Pénalités";

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  level: Level;
  world: World;
  doors: Door[];
  doorMap = new Map<string, Door>();
  hands: Hands;
  fx: FX;
  audio: Audio | null = null;
  flash: THREE.SpotLight;

  // état joueur
  pos: THREE.Vector3;
  vel = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  roll = 0;
  eye: number = CFG.EYE;
  /** hauteur des pieds au-dessus du sol (saut) et vitesse verticale */
  py = 0;
  vy = 0;
  grounded = true;
  private coyote = 0;
  private jumpBuf = 0;
  private landDip = 0;
  private airTime = 0;
  hp: number = CFG.MAX_HP;
  shield = 0;
  battery = 100;
  flashOn = false;
  timeLeft: number = CFG.TIME_LIMIT;
  elapsed = 0;
  points = 0;
  pointsBy = new Map<PointCat, number>();
  clicks = 0;
  shots = 0;
  kills = 0;
  walls = 0;
  doorsOpened = 0;
  combosFound = new Set<string>();
  history: OpenRecord[] = [];

  // effets temporaires
  invertT = 0;
  invertPtsT = 0;
  flipT = 0;
  visionT = 0;
  furyT = 0;
  tripleT = 0;
  teleportIn = 0;
  shake = 0;
  private slide: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number } | null = null;

  robots: Robot[] = [];
  ghosts: Ghost[] = [];
  pads: Pad[] = [];
  transients: Transient[] = [];
  explored = new Set<string>();

  // variante de partie (graine) : objets, pièges intelligents, serrures, événements
  seed: number;
  run: RunPlan;
  items: Pickup[] = [];
  traps: Trap[] = [];
  /** types de pièges déjà présentés au joueur (notification de découverte une seule fois) */
  private seenTraps = new Set<string>();
  private alarmMsgT = 0;
  locks = new Map<Door, DoorLock>();
  decoys: Decoy[] = [];
  inv: Record<InvKind, number> = { emp: 0, uv: 0, decoy: 0, kit: 0, key: 0 };
  private nearItem: Pickup | null = null;
  private nearItemAt = -10;
  private itemCd = 0;
  private flashLock = false;
  private events: { t: number; kind: EventKind; warned: boolean; done: boolean }[] = [];
  private liveRnd: () => number;
  private exploreKey = "";

  /** commandes tactiles : joystick (x = pas de côté, y = avancer), course si poussé à fond */
  touchMove = { x: 0, y: 0, run: false };
  private fireHeld = false;

  private ghostNear = 0;
  private keys = new Set<string>();
  private hoverDoor: Door | null = null;
  private gunCd = 0;
  private bob = 0;
  private stepIdx = 0;
  private lookDX = 0;
  private lookDY = 0;
  private hudT = 0;
  private mapBig = false;
  private helpOpen = false;
  msgs: HudMsg[] = [];
  private cardNow: (HudCard & { t: number }) | null = null;
  private cardQueue: HudCard[] = [];
  private msgId = 0;
  private raf = 0;
  private clock = new THREE.Clock();
  private ray = new THREE.Raycaster();
  private proxies: THREE.Object3D[];
  private creak = 0;
  private reach = 0;
  started = false;
  paused = false;
  ended = false;
  private disposers: (() => void)[] = [];

  constructor(private container: HTMLElement, private minimap: HTMLCanvasElement, private opts: EngineOpts) {
    setDifficulty(opts.difficulty);
    this.timeLeft = D.time;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    // mobile : résolution plafonnée pour rester fluide
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.touch ? 1.25 : 1.5));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = opts.touch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = D.exposure;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x07080c);
    this.scene.fog = new THREE.FogExp2(0x0a0c12, D.fog);
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.05, 80);
    this.camera.rotation.order = "YXZ";
    this.scene.add(this.camera);

    this.level = buildLevel();
    // graine de partie : même labyrinthe, mais objets / pièges / serrures / événements différents
    this.seed = opts.seed ?? newRunSeed();
    this.run = buildRun(this.level, this.seed);
    this.liveRnd = mulberry32(this.run.liveSeed);
    this.events = this.run.events.map((e) => ({ ...e, warned: false, done: false }));
    this.world = new World(this.level, this.scene);
    this.doors = buildDoors(this.level.doors, this.scene, this.world);
    this.doors.forEach((d) => this.doorMap.set(key(d.spec.x, d.spec.y), d));
    this.proxies = this.doors.map((d) => d.proxy);
    this.doors.forEach((d, i) => {
      const k = this.run.locks.get(d.spec.id);
      if (k) this.locks.set(d, new DoorLock(d, k, this.scene, (i * 0.37) % 1.7));
    });
    // robots de patrouille (couleurs différentes = équipes de laser game) ; patrouilles tirées par la graine
    this.level.monsterSpawns.forEach((s, i) =>
      this.robots.push(new Robot(s.x, s.y, this.scene, i % 2 ? 0x2ad4ff : 0xff2a4a, { rng: mulberry32(this.run.robotSeeds[i % this.run.robotSeeds.length]) })),
    );
    if (this.run.golden) this.robots.push(new Robot(this.run.golden.x, this.run.golden.y, this.scene, 0xffc83d, { golden: true, rng: mulberry32(this.run.liveSeed ^ 77) }));
    this.level.pads.forEach((p) => this.pads.push(new Pad(p.x, p.y, p.effect, this.scene)));
    // les fantômes arrivent un par un (le temps de trouver la lampe torche) ; caractère tiré par la graine
    this.level.ghostSpawns.forEach((s, i) => this.ghosts.push(new Ghost(s.x, s.y, 35 + i * 22, this.scene, this.run.ghostKinds[i])));
    this.run.items.forEach((it) => this.items.push(new Pickup(it.x, it.y, it.kind, this.scene)));
    this.run.traps.forEach((t) => this.traps.push(makeTrap(t, this.scene)));
    // séquences : un piège qui se déclenche réveille ceux qui lui sont reliés
    this.run.traps.forEach((t, i) => (this.traps[i].links = t.links.map((j) => this.traps[j]).filter(Boolean)));

    // Lampe torche : SpotLight avec ombres, accrochée à la caméra
    this.flash = new THREE.SpotLight(0xfff0d8, 0, 26, 0.45, 0.55, 1.7);
    this.flash.castShadow = true;
    this.flash.shadow.mapSize.set(opts.touch ? 512 : 1024, opts.touch ? 512 : 1024);
    this.flash.shadow.bias = -0.0004;
    this.flash.shadow.camera.near = 0.1;
    this.flash.position.set(-0.15, -0.15, 0);
    this.flash.target.position.set(0, -0.3, -5);
    this.camera.add(this.flash, this.flash.target);

    this.hands = new Hands(w / h);
    this.fx = new FX(this.renderer, this.scene, this.camera, this.hands.scene, this.hands.camera, w, h);

    const s = this.level.path[0];
    const n1 = this.level.path[1];
    this.pos = tileCenter(s.x, s.y);
    this.yaw = Math.atan2(-(n1.x - s.x), -(n1.y - s.y));
    this.markExplored();
    this.bindInput();
    this.loop();
    if (process.env.NODE_ENV !== "production") Object.assign(window, { __game: this, __makeTrap: makeTrap, __buildRun: buildRun, __buildLevel: buildLevel, __setDifficulty: setDifficulty });
  }

  // ───────────────────────── API publique ─────────────────────────
  /** Premier clic : démarre l'audio (geste utilisateur requis) + verrouille la souris. */
  start(audio?: Audio) {
    if (!this.audio) {
      this.audio = audio ?? new Audio();
      this.audio.setMood(D.mood);
      this.audio.startAmbience();
    }
    this.audio.resume();
    this.started = true;
    this.elapsed = 0;
    this.clock.getDelta();
    this.lock();
    const how = this.opts.touch ? "Bouton ✋ près d'une porte pour l'ouvrir" : "Ouvre les portes (clic ou E)";
    this.card(D.icon, `NIVEAU ${D.label.toUpperCase()} · PARTIE #${this.run.code}`, `${how} · ${this.opts.touch ? "⤒ pour sauter" : "Espace pour sauter"} · trouve la ★ SORTIE`, "info");
    this.msg(`⚠️ Pièges de cette partie : ${this.run.theme.label}`, "info");
  }

  /** Pause manuelle (bouton ⏸ sur mobile). */
  pause() {
    if (!this.started || this.ended) return;
    this.paused = true;
    this.keys.clear();
    this.touchMove = { x: 0, y: 0, run: false };
    this.fireHeld = false;
    if (document.pointerLockElement) document.exitPointerLock();
    this.opts.onPause(true);
  }

  // ───── commandes tactiles ─────
  /** Glisser le doigt : regarder autour (dx, dy en pixels). */
  touchLook(dx: number, dy: number) {
    if (!this.started || this.paused || this.ended) return;
    const flipSign = this.flipT > 0 ? -1 : 1;
    const k = 0.0052 * this.sens;
    this.yaw -= dx * k * flipSign;
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * k * 0.8, -1.2, 1.2);
    this.lookDX += dx * 0.6;
    this.lookDY += dy * 0.6;
  }
  /** Bouton d'action : ouvre la porte proche, sinon tire. Maintenu = tir continu. */
  touchAction(down: boolean) {
    if (!this.started || this.paused || this.ended) return;
    if (!down) {
      this.fireHeld = false;
      return;
    }
    this.clicks++;
    if (this.hoverDoor) return this.useDoor();
    this.fireHeld = true;
    this.shoot();
  }
  toggleFlashlight() {
    if (this.started && !this.ended) this.toggleFlash();
  }
  /** Saut (Espace / bouton ⤒) : mémorisé une fraction de seconde (tampon) si on est encore en l'air. */
  jump() {
    if (!this.started || this.paused || this.ended) return;
    this.jumpBuf = CFG.JUMP_BUFFER;
  }
  /** Le joueur est-il en l'air ? (pour le HUD / les commandes tactiles) */
  get airborne() {
    return !this.grounded;
  }
  /** Hauteur du plafond au-dessus d'un point : linteau des portes (2,3 m) ou plafond (3,4 m). */
  private ceilingAt(p: THREE.Vector3) {
    for (const d of this.doors) {
      const dx = p.x - d.center.x;
      const dz = p.z - d.center.z;
      if (Math.abs(dx) > TILE / 2 || Math.abs(dz) > TILE / 2) continue;
      const along = Math.abs(dx * d.n.x + dz * d.n.z);
      if (along < 0.2 + CFG.RADIUS + 0.05) return CFG.DOOR_H;
    }
    return WALL_H;
  }
  toggleMap() {
    this.mapBig = !this.mapBig;
  }

  // ───── objets ─────
  /** Ramasser l'objet à portée (F / bouton RAMASSER). N'ouvre jamais de porte. */
  pickup() {
    if (!this.started || this.paused || this.ended) return false;
    const it = this.nearItem;
    if (!it || it.taken) return false;
    const info = ITEM_INFO[it.kind];
    if (it.kind === "shield") {
      if (this.shield >= CFG.SHIELD_HITS) {
        this.msg(`🛡️ Bouclier déjà plein (${CFG.SHIELD_HITS}/${CFG.SHIELD_HITS})`, "info");
        return false;
      }
      this.shield++;
    } else {
      if (this.inv[it.kind] >= info.max) {
        this.msg(`${info.icon} ${info.label} : inventaire plein (${info.max}/${info.max})`, "info");
        return false;
      }
      this.inv[it.kind]++;
    }
    it.take();
    this.nearItem = null;
    this.addPoints(10, "Bonus");
    this.audio?.pickup();
    this.add(new Burst(it.pos.clone().setY(1), this.scene, { count: 40, color: info.color, speed: 2.2, size: 0.06, life: 0.8, gravity: -1, additive: true }));
    const slot = INV_KINDS.indexOf(it.kind as InvKind) + 1;
    const use = it.kind === "shield" || it.kind === "key" ? "" : this.opts.touch ? " · touche son icône pour l'utiliser" : ` · touche ${slot} pour l'utiliser`;
    this.card(info.icon, info.label.toUpperCase(), `${info.desc}${use}`, "good");
    return true;
  }

  /** Utiliser un objet de l'inventaire (touches 1-4 ou icônes tactiles). */
  useItem(kind: InvKind) {
    if (!this.started || this.paused || this.ended || kind === "key") return;
    const info = ITEM_INFO[kind];
    if (this.inv[kind] <= 0) {
      this.msg(`${info.icon} ${info.label} : 0 — cherche les objets lumineux ◆`, "info");
      return;
    }
    if (this.itemCd > 0) return;
    const eyePos = this.camera.getWorldPosition(new THREE.Vector3());
    const look = this.camera.getWorldDirection(new THREE.Vector3());
    let used = true;
    switch (kind) {
      case "emp": {
        // IEM : paralyse les robots dans un rayon de 9 m (traverse les murs) et grille leurs tirs en vol
        const env = this.trapEnv();
        const elec = this.traps.filter((t) => t.emp && t.armed && t.state !== "disabled" && t.pos.distanceTo(this.pos) < 9);
        if (!elec.length && !this.robots.some((r) => !r.dead && r.ready && r.pos.distanceTo(this.pos) < 9)) {
          this.msg("📡 Aucun robot ni piège électronique à moins de 9 m — IEM conservée", "info");
          used = false;
          break;
        }
        // pièges électroniques coupés 8 s (lasers, sol électrique, caméras, mines, fils)
        let tn = 0;
        for (const t of elec)
          if (t.stun(8, env)) {
            tn++;
            this.add(new Burst(t.pos.clone().setY(0.6), this.scene, { count: 24, color: 0x3dfcff, speed: 2.5, size: 0.05, life: 0.6, gravity: 3, additive: true }));
          }
        let n = 0;
        for (const r of this.robots)
          if (!r.dead && r.ready && r.pos.distanceTo(this.pos) < 9) {
            r.stun(5);
            n++;
            this.add(new Burst(r.pos.clone().setY(1.3), this.scene, { count: 30, color: 0x3dfcff, speed: 3, size: 0.05, life: 0.7, gravity: 4, additive: true }));
          }
        for (const t of this.transients) if (t instanceof Bolt && t.pos.distanceTo(this.pos) < 9) t.done = true;
        this.add(new Shockwave(this.pos.clone().setY(1.2), this.scene, 9, 0x3dfcff, 0.7));
        this.fx.u.flash.value = 0.25;
        this.audio?.emp();
        const parts = [n ? `${n} robot${n > 1 ? "s" : ""} paralysé${n > 1 ? "s" : ""} 5 s` : "", tn ? `${tn} piège${tn > 1 ? "s" : ""} coupé${tn > 1 ? "s" : ""} 8 s` : ""].filter(Boolean);
        this.msg(`📡 IEM : ${parts.join(" · ")}`, "good");
        break;
      }
      case "uv": {
        // flash UV : cône devant toi (11 m) + tout ce qui te colle (3,5 m)
        let g = 0;
        for (const gh of this.ghosts) {
          if (!gh.present) continue;
          const to = gh.pos.clone().setY(1.2).sub(eyePos);
          const d = to.length();
          if ((d < 11 && to.normalize().dot(look) > 0.75) || d < 3.5) {
            if (gh.banish()) {
              g++;
              this.addPoints(PTS.kill * 0.6, "Fantômes");
              this.add(new Burst(gh.pos.clone().setY(1.2), this.scene, { count: 70, color: 0xd0a8ff, speed: 2.5, size: 0.08, life: 1.2, gravity: -1.5, additive: true }));
            }
          }
        }
        let r = 0;
        for (const ro of this.robots) {
          if (ro.dead || !ro.ready) continue;
          const to = ro.pos.clone().setY(eyePos.y).sub(eyePos);
          const d = to.length();
          if (d < 10 && to.normalize().dot(look) > 0.8 && this.los(this.pos, ro.pos)) {
            ro.stun(1.8);
            r++;
          }
        }
        // le flash aveugle aussi les caméras-sentinelles dans le cône
        const uvEnv = this.trapEnv();
        let cams = 0;
        for (const t of this.traps) {
          if (t.kind !== "sentinel" || !t.armed) continue;
          const to = t.pos.clone().setY(eyePos.y).sub(eyePos);
          const d = to.length();
          if (d < 11 && to.normalize().dot(look) > 0.75 && this.los(this.pos, t.pos) && t.stun(5, uvEnv)) cams++;
        }
        if (cams) this.msg(`📷 ${cams} caméra${cams > 1 ? "s" : ""} aveuglée${cams > 1 ? "s" : ""} 5 s`, "good");
        this.world.addTempLight(eyePos.clone().addScaledVector(look, 1.5), 0xb06bff, 40, 0.35, 0);
        this.add(new Shockwave(eyePos.clone().addScaledVector(look, 2), this.scene, 3, 0xb06bff, 0.4));
        this.fx.u.flash.value = 0.55;
        this.audio?.uvFlash();
        if (g || r || !cams) this.msg(g || r ? `✨ Flash UV : ${g ? `${g} fantôme${g > 1 ? "s" : ""} banni${g > 1 ? "s" : ""}` : ""}${g && r ? " · " : ""}${r ? `${r} robot${r > 1 ? "s" : ""} aveuglé${r > 1 ? "s" : ""}` : ""}` : "✨ Flash UV dans le vide…", g || r ? "good" : "info");
        break;
      }
      case "decoy": {
        // lancé devant toi, s'arrête contre un mur
        const fx = -Math.sin(this.yaw);
        const fz = -Math.cos(this.yaw);
        const w = this.world.rayWall(this.pos.x, this.pos.z, fx, fz, 7);
        const dist = Math.max(0.6, Math.min(6, (w ? w.dist : 7) - 0.5));
        const at = new THREE.Vector3(this.pos.x + fx * dist, 0, this.pos.z + fz * dist);
        const d = new Decoy(at, this.scene, 8);
        this.decoys.push(d);
        this.add(d);
        this.audio?.decoyBeep(1);
        this.msg("🔔 Leurre lancé : robots et fantômes vont l'écouter 8 s", "good");
        break;
      }
      case "kit": {
        let best: Trap | null = null;
        let stubborn: Trap | null = null;
        let bd = 3;
        for (const t of this.traps) {
          const d = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
          if (!t.armed || d >= bd || !this.los(this.pos, t.pos)) continue;
          if (!t.kit) {
            stubborn = t;
            continue;
          }
          bd = d;
          best = t;
        }
        if (!best) {
          this.msg(stubborn ? `🧰 ${stubborn.name} : impossible à désamorcer — ${stubborn.emp ? "essaie l'IEM 📡" : "compte sur ton timing"}` : "🧰 Aucun piège à moins de 3 m", "info");
          used = false;
          break;
        }
        best.disarm(this.trapEnv());
        this.addPoints(20, "Bonus");
        this.audio?.lockOk();
        this.add(new Burst(best.pos.clone().setY(0.6), this.scene, { count: 50, color: 0x3dff7a, speed: 2.5, size: 0.05, life: 0.9, gravity: 3, additive: true }));
        this.msg(`🧰 Désamorcé : ${best.name} ! +20`, "good");
        break;
      }
    }
    if (used) {
      this.inv[kind]--;
      this.itemCd = 0.4;
    }
  }
  /** Change le mode de commande en pleine partie (ordinateur : souris capturée ↔ commandes tactiles). */
  setTouchMode(t: boolean) {
    if (this.opts.touch === t) return;
    this.opts.touch = t;
    this.keys.clear();
    this.touchMove = { x: 0, y: 0, run: false };
    this.fireHeld = false;
    if (t && document.pointerLockElement) document.exitPointerLock();
  }
  /** Sensibilité de la vue (souris et glisser), 1 = normal. */
  sens = 1;
  private unlockAt = 0;
  togglePause() {
    if (!this.started || this.ended) return;
    if (this.paused) this.lock();
    else this.pause();
  }
  toggleHelp() {
    this.helpOpen = !this.helpOpen;
  }

  lock() {
    if (this.opts.touch) {
      // mobile : pas de verrouillage du pointeur
      this.audio?.resume();
      this.paused = false;
      this.clock.getDelta();
      this.opts.onPause(false);
      return;
    }
    const el = this.renderer.domElement;
    try {
      const p = el.requestPointerLock() as unknown as Promise<void> | undefined;
      p?.catch?.(() => {
        // ex : pas de geste utilisateur (Rejouer) ou relock trop rapide → on affiche la pause « clique pour reprendre »
        this.paused = true;
        this.opts.onPause(true);
      });
    } catch {
      /* navigateur sans pointer lock */
    }
    this.audio?.resume();
    this.paused = false;
    this.opts.onPause(false);
  }

  setMuted(m: boolean) {
    this.audio?.setMuted(m);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.disposers.forEach((f) => f());
    this.items.forEach((i) => i.dispose());
    this.traps.forEach((t) => t.dispose());
    this.locks.forEach((l) => l.dispose());
    this.transients.forEach((t) => t.dispose(this.scene));
    this.transients = [];
    if (document.pointerLockElement) document.exitPointerLock();
    this.audio?.stopAmbience();
    this.fx.composer.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  msg(text: string, kind: MsgKind = "info") {
    this.msgs.push({ id: ++this.msgId, text, kind, t: performance.now() });
    if (this.msgs.length > 4) this.msgs.shift();
  }

  /** Grande carte au centre de l'écran : ce que la porte vient de faire. */
  card(icon: string, title: string, sub: string, kind: MsgKind) {
    this.cardQueue.push({ id: ++this.msgId, icon, title, sub, kind });
  }

  addPoints(n: number, cat: PointCat) {
    if (this.furyT > 0 && n > 0) n *= 2;
    if (this.invertPtsT > 0) n = -Math.abs(n);
    this.points += n;
    this.pointsBy.set(cat, (this.pointsBy.get(cat) ?? 0) + n);
  }

  giveItem(kind: "flashlight" | "gun") {
    if (kind === "flashlight") {
      this.hands.hasFlashlight = true;
      this.flashOn = true;
      this.battery = 100;
    } else this.hands.hasGun = true;
    this.hands.equip(kind);
    this.addPoints(PTS.item, "Bonus");
    this.audio?.chime();
  }

  add(t: Transient) {
    this.transients.push(t);
  }

  nearestPathIndex() {
    let best = 0;
    let bd = Infinity;
    this.level.path.forEach((p, i) => {
      const d = tileCenter(p.x, p.y).distanceToSquared(this.pos);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    return best;
  }

  slideTo(to: THREE.Vector3, dur: number) {
    this.slide = { from: this.pos.clone(), to: to.clone(), t: 0, dur };
  }

  /** Étendue verticale du corps (m) : pieds → tête, en tenant compte du saut et de la tête en bas. */
  bodySpan() {
    const h = CFG.EYE + CFG.HEAD;
    if (this.flipT > 0) return { lo: WALL_H - this.py - h, hi: WALL_H - this.py };
    return { lo: this.py, hi: this.py + h };
  }

  /** Ligne de vue au sol entre deux points (murs pleins et fissurés). */
  los(a: THREE.Vector3, b: THREE.Vector3) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const w = this.world.rayWall(a.x, a.z, dx / d, dz / d, d);
    return !w || w.dist > d - 0.3;
  }

  /**
   * Perte de vie. RÈGLE : seuls les robots, les fantômes et les pièges peuvent blesser
   * (jamais l'obscurité, une porte ratée, un mur, le chrono…) — imposé par le type `DamageSource`.
   */
  damage(n: number, why: string, src: DamageSource) {
    if (this.ended || n <= 0) return;
    if (src !== "robot" && src !== "ghost" && src !== "trap") return;
    if (this.shield > 0) {
      this.shield--;
      this.audio?.shieldHit();
      this.fx.u.shieldHit.value = 1;
      this.msg(`🛡️ Bouclier ! (${this.shield} restant${this.shield > 1 ? "s" : ""})`, "good");
      return;
    }
    this.hp -= n;
    this.fx.u.damage.value = Math.min(0.9, this.fx.u.damage.value + n / 25);
    this.shake = Math.max(this.shake, 0.2);
    this.addPoints(PTS.hurt, "Pénalités");
    this.audio?.hurt();
    if (why) this.msg(`${why} −${n} ❤`, "bad");
    if (this.hp <= 0) this.end(false, "Ta vie est tombée à zéro…");
  }

  // ───────────────────────── Entrées ─────────────────────────
  private bindInput() {
    const on = <K extends keyof DocumentEventMap>(t: K, f: (e: DocumentEventMap[K]) => void) => {
      document.addEventListener(t, f as EventListener);
      this.disposers.push(() => document.removeEventListener(t, f as EventListener));
    };
    on("keydown", (e) => {
      if (!this.started || this.ended) return;
      if (e.code.startsWith("Arrow") || e.code === "Space") e.preventDefault();
      if (e.repeat) return;
      // P (ou Échap quand la souris n'est pas capturée) : pause / reprendre
      // (Échap qui vient de libérer la souris a déjà mis en pause : on l'ignore)
      if (e.code === "KeyP" || (e.code === "Escape" && !document.pointerLockElement && performance.now() - this.unlockAt > 400)) {
        e.preventDefault();
        return this.togglePause();
      }
      if (this.paused) return;
      this.keys.add(e.code);
      const k = e.key.toLowerCase();
      // F : ramasser si un objet est à portée (ou vient de l'être), sinon lampe · L : toujours la lampe
      if (e.code === "KeyF") {
        if (this.nearItem) this.pickup();
        else if (this.elapsed - this.nearItemAt > 0.5) this.toggleFlash();
      }
      if (e.code === "KeyL") this.toggleFlash();
      if (e.code === "Semicolon" || k === "m") this.mapBig = !this.mapBig;
      if (e.code === "KeyH") this.helpOpen = !this.helpOpen;
      if (e.code === "KeyE") this.useDoor();
      // Espace : sauter (un appui = un saut ; maintenir ne relance pas, les répétitions sont ignorées plus haut)
      if (e.code === "Space") this.jump();
      const slot = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
      const nslot = ["Numpad1", "Numpad2", "Numpad3", "Numpad4"].indexOf(e.code);
      if (slot >= 0 || nslot >= 0) this.useItem(INV_KINDS[Math.max(slot, nslot)]);
    });
    on("keyup", (e) => this.keys.delete(e.code));
    on("mousemove", (e) => {
      if (document.pointerLockElement !== this.renderer.domElement || this.paused) return;
      const flipSign = this.flipT > 0 ? -1 : 1;
      this.yaw -= e.movementX * CFG.MOUSE_SENS * this.sens * flipSign;
      this.pitch -= e.movementY * CFG.MOUSE_SENS * this.sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -1.35, 1.35);
      this.lookDX += e.movementX;
      this.lookDY += e.movementY;
    });
    const cv = this.renderer.domElement;
    const down = (e: MouseEvent) => {
      if (!this.started || this.ended || this.paused || this.opts.touch) return;
      this.clicks++;
      // clic près d'une porte = l'ouvrir ; sinon tirer
      if (this.hoverDoor && (e.button === 0 || e.button === 2)) return this.useDoor();
      if (e.button === 0) this.shoot();
    };
    cv.addEventListener("mousedown", down);
    this.disposers.push(() => cv.removeEventListener("mousedown", down));
    on("contextmenu", (e) => {
      if (this.started) e.preventDefault();
    });
    on("pointerlockchange", () => {
      const locked = document.pointerLockElement === this.renderer.domElement;
      if (!locked) this.unlockAt = performance.now();
      if (!locked && this.started && !this.ended && !this.opts.touch) {
        this.paused = true;
        this.keys.clear();
        this.opts.onPause(true);
      }
    });
    const resize = () => {
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.hands.setAspect(w / h);
      this.fx.setSize(w, h);
    };
    window.addEventListener("resize", resize);
    this.disposers.push(() => window.removeEventListener("resize", resize));
  }

  private toggleFlash() {
    if (!this.hands.hasFlashlight) {
      this.msg("Tu n'as pas encore de lampe torche…", "info");
      return;
    }
    if (!this.flashOn && this.flashLock) {
      this.msg(`🔋 Lampe en recharge… ${Math.floor(this.battery)} % (prête à 25 %)`, "info");
      return;
    }
    this.flashOn = !this.flashOn;
    this.audio?.click();
  }

  /** Clic / E / Espace : ouvre la porte proche (animation automatique) ou la referme. */
  private useDoor() {
    const d = this.hoverDoor ?? this.nearestDoor();
    if (!d) return;
    const lock = this.locks.get(d);
    if (lock && !lock.unlocked) {
      const r = lock.tryOpen(this.inv.key > 0);
      if (r === "needKey") {
        this.audio?.lockFail();
        this.msg("🔒 Verrouillée : il faut une carte d'accès 🗝️", "info");
        return;
      }
      if (r === "jammed") return;
      if (r === "progress") {
        this.audio?.lockOk();
        this.msg(`🔓 ${lock.progress}/3…`, "good");
        return;
      }
      if (r === "fail") {
        // RÈGLE : un raté ne coûte RIEN (ni vie, ni temps, ni alerte) — la porte reste juste fermée
        this.audio?.lockFail();
        this.msg(lock.kind === "rhythm" ? "🔒 Pas le bon moment — réessaie sur le voyant VERT (3 d'affilée)" : "🔒 Pas le bon moment — réessaie sur le voyant VERT", "info");
        return;
      }
      // ouverte !
      if (lock.kind === "key") {
        this.inv.key--;
        this.addPoints(40, "Portes");
        this.card("🗝️", "PORTE DÉVERROUILLÉE", "Une récompense t'attend derrière (+40)", "good");
      } else {
        this.addPoints(lock.kind === "rhythm" ? 30 : 20, "Portes");
        this.msg(`🔓 Déverrouillée ! +${lock.kind === "rhythm" ? 30 : 20}`, "good");
      }
      this.audio?.lockOk();
    }
    if (Math.abs(d.theta) > 1.0) d.omega = -Math.sign(d.theta) * CFG.DOOR_OPEN_SPEED;
    else d.omega = d.pushSign(this.pos) * CFG.DOOR_OPEN_SPEED;
    this.reach = 1;
  }

  /** Alarme : les robots à portée viennent voir (sans te voir pour autant). */
  alarm(at: THREE.Vector3, radius = 22) {
    for (const r of this.robots) if (!r.dead && r.pos.distanceTo(at) < radius) r.hear(at, 10);
  }

  /** Contexte passé aux pièges (dégâts uniquement source « trap », jamais à travers un mur). */
  private trapEnv(): TrapEnv {
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const pan = (p: THREE.Vector3) => THREE.MathUtils.clamp(p.clone().sub(this.pos).setY(0).normalize().dot(right), -1, 1);
    return {
      player: this.pos,
      body: this.bodySpan(),
      onFloor: this.flipT <= 0 && this.py < 0.08,
      decoys: this.decoys.filter((d) => d.active).map((d) => d.pos),
      robots: this.robots,
      time: this.elapsed,
      world: this.world,
      scene: this.scene,
      hurt: (n, why, from) => {
        if (this.los(from, this.pos)) this.damage(n, why, "trap");
      },
      los: (a, b) => this.los(a, b),
      alarm: (at) => {
        this.alarm(at, 22);
        if (this.alarmMsgT <= 0) {
          this.alarmMsgT = 4;
          this.msg("🚨 Alarme ! Les robots arrivent", "bad");
        }
      },
      add: (t) => this.add(t),
      sound: (k: TrapSound, at, vol = 1) => {
        const dist = at.distanceTo(this.pos);
        if (dist > 22 || !this.audio) return;
        const v = Math.max(0.15, 1 - dist / 22) * vol;
        const p = pan(at);
        const a = this.audio;
        switch (k) {
          case "ratchet":
            return a.ratchet(v, p, 4);
          case "charge":
            return a.charging(v, p, 0.7);
          case "zap":
            return a.zap();
          case "hiss":
            return a.hiss(v, p);
          case "fire":
            return a.fireWhoosh();
          case "grind":
            return a.grind(v, p, 0.9);
          case "slam":
            a.thud(v);
            if (dist < 8) this.shake = Math.max(this.shake, 0.4 * (1 - dist / 8));
            return;
          case "beep":
            return a.warnBeep(1900, v, p);
          case "boom":
            a.boom(v);
            if (dist < 10) this.shake = Math.max(this.shake, 0.6 * (1 - dist / 10));
            return;
          case "lock":
            return a.lockOn(v, p);
          case "alarm":
            return a.alarm();
          case "click":
            return a.click();
          case "laser":
            return a.robotShot(p);
          case "spikes":
            return a.spikes();
        }
      },
      notify: (text, kind) => this.msg(text, kind),
    };
  }

  /** Porte proche et à peu près devant le joueur. */
  private nearestDoor(): Door | null {
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    let best: Door | null = null;
    let bd: number = CFG.DOOR_REACH;
    for (const door of this.doors) {
      const to = door.center.clone().sub(this.pos).setY(0);
      const dist = to.length();
      if (dist < bd && (dist < 1.2 || to.normalize().dot(fwd) > 0.45)) {
        bd = dist;
        best = door;
      }
    }
    return best;
  }

  // ───────────────────────── Tir laser ─────────────────────────
  private shoot() {
    if (!this.hands.hasGun) {
      if (this.clicks % 4 === 1) this.msg("Pas encore d'arme… trouve la bonne porte !", "info");
      return;
    }
    if (this.gunCd > 0) return;
    this.gunCd = this.furyT > 0 ? 0.1 : CFG.GUN_COOLDOWN;
    this.shots++;
    this.hands.fire();
    this.audio?.laser();
    const spread = this.tripleT > 0 ? [-0.06, 0, 0.06] : [0];
    let hitSomething = false;
    for (const a of spread) hitSomething = this.fireRay(a, a === 0) || hitSomething;
  }

  /** Un rayon laser (angle = décalage horizontal pour le laser triple). Renvoie true s'il a touché. */
  private fireRay(angle: number, main: boolean) {
    const o = this.camera.getWorldPosition(new THREE.Vector3());
    const dir = this.camera.getWorldDirection(new THREE.Vector3()).applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    const hlen = Math.hypot(dir.x, dir.z);
    let best = 40;
    let hit: { kind: "wall" | "robot" | "door" | "floor" | "trap"; x?: number; y?: number; tile?: number; r?: Robot; t?: Trap } = { kind: "floor" };
    if (dir.y < -0.001) best = Math.min(best, -o.y / dir.y);
    if (dir.y > 0.001) best = Math.min(best, (WALL_H - o.y) / dir.y);
    if (hlen > 0.01) {
      const w = this.world.rayWall(o.x, o.z, dir.x / hlen, dir.z / hlen);
      if (w && w.dist / hlen < best) {
        best = w.dist / hlen;
        hit = { kind: "wall", x: w.x, y: w.y, tile: w.tile };
      }
    }
    this.ray.set(o, dir);
    this.ray.far = best;
    const dh = this.ray.intersectObjects(this.proxies, false)[0];
    if (dh && dh.distance < best) {
      best = dh.distance;
      hit = { kind: "door" };
    }
    for (const r of this.robots) {
      const t = r.rayHit(o, dir);
      if (t !== null && t < best) {
        best = t;
        hit = { kind: "robot", r };
      }
    }
    // mines et caméras se détruisent au laser
    for (const t of this.traps) {
      const d = t.shootable && t.rayHit ? t.rayHit(o, dir) : null;
      if (d !== null && d < best) {
        best = d;
        hit = { kind: "trap", t };
      }
    }
    const end = o.clone().addScaledVector(dir, best);
    const muzzle = new THREE.Vector3(0.16, -0.12, -0.5).applyMatrix4(this.camera.matrixWorld);
    this.add(new Beam(muzzle, end, this.scene, this.furyT > 0 ? 0xffaa00 : this.tripleT > 0 ? 0x3dfcff : 0xff1744));
    if (main) this.world.addTempLight(muzzle, 0xff2244, 4, 0.08, 0);

    if (hit.kind === "robot" && hit.r) {
      hit.r.hit();
      this.add(new Burst(end, this.scene, { count: 30, color: 0xfff2a0, speed: 4, size: 0.05, life: 0.6, gravity: 6, additive: true }));
      return true;
    }
    if (hit.kind === "trap" && hit.t) {
      hit.t.onShot?.(this.trapEnv());
      this.addPoints(15, "Bonus");
      this.msg(`🎯 ${hit.t.name} détruite au laser ! +15`, "good");
      return true;
    }
    if (hit.kind === "wall") {
      if (hit.tile === C.BREAKABLE && this.world.breakWall(hit.x!, hit.y!)) {
        this.walls++;
        this.addPoints(PTS.wallBreak, "Murs détruits");
        this.audio?.wallBreak();
        this.shake = 0.35;
        const c = tileCenter(hit.x!, hit.y!).setY(1.5);
        this.add(new Burst(c, this.scene, { count: 160, color: 0x8a8678, speed: 6, size: 0.12, life: 2.2, gravity: 9 }));
        this.add(new Burst(c, this.scene, { count: 40, color: 0xff3d7f, speed: 3, size: 0.06, life: 1, gravity: 1, additive: true }));
        this.msg("💥 Raccourci ouvert ! +15", "good");
      } else if (main) {
        this.timeLeft -= CFG.SOLID_WALL_PENALTY;
        this.addPoints(PTS.solidWall, "Pénalités");
        this.audio?.ricochet();
        this.add(new Burst(end, this.scene, { count: 25, color: 0xffaa55, speed: 4, size: 0.04, life: 0.5, gravity: 6, additive: true }));
        this.msg(`Mur solide… −${CFG.SOLID_WALL_PENALTY} s (vise les murs fissurés)`, "bad");
      }
      return true;
    }
    this.add(new Burst(end, this.scene, { count: 12, color: 0xff5566, speed: 2, size: 0.04, life: 0.4, gravity: 3, additive: true }));
    return false;
  }

  // ───────────────────────── Boucle ─────────────────────────
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    if (this.started && !this.paused && !this.ended) this.update(dt);
    else if (!this.started) this.idle(dt);
    this.fx.render(this.ended || this.paused ? dt * 0.2 : dt);
  };

  /** Avant le début : lente caméra "plan d'ouverture". */
  private idle(dt: number) {
    this.elapsed += dt;
    this.camera.position.set(this.pos.x, CFG.EYE, this.pos.z);
    this.camera.rotation.set(Math.sin(this.elapsed * 0.3) * 0.05, this.yaw + Math.sin(this.elapsed * 0.2) * 0.25, 0);
    this.world.update(dt, this.elapsed, this.pos, false);
    this.hands.update(dt, 0, 0, this.world.lightAt(this.pos), false, 0, 0, 0, this.elapsed);
    this.elapsed = this.elapsed % 1000;
  }

  private update(dt: number) {
    this.elapsed += dt;
    this.timeLeft -= dt;
    for (const k of ["invertT", "invertPtsT", "flipT", "visionT", "furyT", "tripleT"] as const) this[k] = Math.max(0, this[k] - dt);
    this.gunCd -= dt;
    this.itemCd = Math.max(0, this.itemCd - dt);
    if (this.fireHeld && this.gunCd <= 0 && this.hands.hasGun) this.shoot();
    this.updateEvents();
    this.reach = Math.max(0, this.reach - dt * 2.5);

    this.updatePlayer(dt);
    this.updateDoors(dt);
    this.updateEntities(dt);

    const tx = toTile(this.pos.x);
    const ty = toTile(this.pos.z);
    this.markExplored();
    const inDark = this.level.dark.has(key(tx, ty)) || this.world.blackout > 0;
    this.world.update(dt, this.elapsed, this.pos, inDark);

    // lampe torche + batterie
    if (this.flashOn && this.battery > 0) {
      this.battery = Math.max(0, this.battery - CFG.BATTERY_DRAIN * dt);
      let i = 16;
      if (this.battery < 20 && Math.random() < 0.08) i *= Math.random() * 0.5;
      if (this.battery <= 0) {
        this.flashOn = false;
        this.flashLock = true;
        this.msg("🔋 Batterie vide… recharge lampe éteinte (prête à 25 %)", "bad");
      }
      this.flash.intensity = i;
    } else {
      if (this.flashOn && this.battery <= 0) {
        this.flashOn = false;
        this.flashLock = true;
      }
      this.flash.intensity = 0;
      this.battery = Math.min(100, this.battery + CFG.BATTERY_REGEN * dt);
      if (this.flashLock && this.battery >= 25) {
        this.flashLock = false;
        if (this.hands.hasFlashlight) this.msg("🔋 Lampe rechargée (25 %)", "good");
      }
    }

    // téléportation différée (le temps de voir le portail)
    if (this.teleportIn > 0) {
      this.teleportIn -= dt;
      this.fx.u.warp.value = Math.max(0, 1 - this.teleportIn / 1.3);
      if (this.teleportIn <= 0) this.doTeleport();
    } else this.fx.u.warp.value = Math.max(0, this.fx.u.warp.value - dt * 2);

    // sortie
    if (this.level.grid[ty]?.[tx] === C.EXIT) this.end(true, "Tu as trouvé la sortie !");
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.end(false, "Le temps est écoulé…");
    }

    const lowTime = this.timeLeft < CFG.LOW_TIME;
    const alive = this.robots.filter((r) => !r.dead && r.ready);
    const near = Math.max(0, ...alive.map((r) => (r.alert ? Math.max(0, 1 - r.pos.distanceTo(this.pos) / 14) : 0)));
    this.fx.u.lowTime.value = lowTime ? 1 : 0;
    this.fx.u.hp.value = Math.max(0, this.hp / CFG.MAX_HP);
    const fireLvl = Math.max(0, ...this.transients.filter((t): t is FireJet => t instanceof FireJet).map((f) => f.intensity));
    const ghostNear = Math.max(0, ...this.ghosts.map((g) => (g.vis > 0.2 ? Math.max(0, 1 - g.pos.distanceTo(this.pos) / 12) : 0)));
    this.ghostNear = ghostNear;
    this.audio?.update(dt, {
      lowTime,
      danger: Math.max(near, ghostNear, this.hp < 35 ? 0.5 : 0),
      monsterNear: ghostNear,
      fire: fireLvl,
      creak: this.creak,
      dark: inDark,
    });

    this.hands.update(
      dt,
      this.bob,
      Math.min(1, this.vel.length() / CFG.WALK),
      this.world.lightAt(this.pos) + (this.flash.intensity > 0 ? 0.25 : 0),
      this.flash.intensity > 0,
      Math.max(this.reach, this.hoverDoor ? 0.25 : 0),
      this.lookDX,
      this.lookDY,
      this.elapsed,
    );
    this.lookDX *= 0.8;
    this.lookDY *= 0.8;

    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.emitHud(inDark, alive.filter((r) => r.alert).length);
    }
  }

  private updatePlayer(dt: number) {
    if (this.slide) {
      const s = this.slide;
      s.t += dt;
      const k = Math.min(1, s.t / s.dur);
      this.pos.lerpVectors(s.from, s.to, 1 - Math.pow(1 - k, 3));
      if (k >= 1) this.slide = null;
    } else {
      const inv = this.invertT > 0 ? -1 : 1;
      const K = this.keys;
      const T = this.touchMove;
      const fwd = THREE.MathUtils.clamp((K.has("ArrowUp") || K.has("KeyW") ? 1 : 0) - (K.has("ArrowDown") || K.has("KeyS") ? 1 : 0) + T.y, -1, 1) * inv;
      const strafe = THREE.MathUtils.clamp((K.has("KeyD") ? 1 : 0) - (K.has("KeyA") ? 1 : 0) + T.x, -1, 1) * inv;
      const turn = ((K.has("ArrowLeft") ? 1 : 0) - (K.has("ArrowRight") ? 1 : 0)) * inv;
      this.yaw += turn * CFG.TURN_SPEED * dt * (this.flipT > 0 ? -1 : 1);
      this.lookDX -= turn * 4;

      const running = K.has("ShiftLeft") || K.has("ShiftRight") || T.run;
      const speed = running ? CFG.RUN : CFG.WALK;
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
      const wish = forward.multiplyScalar(fwd).add(right.multiplyScalar(strafe));
      if (wish.lengthSq() > 1) wish.normalize();
      wish.multiplyScalar(speed);
      // en l'air : on garde l'élan, avec un contrôle réduit (pas de virage à 90° en plein vol)
      this.vel.lerp(wish, Math.min(1, dt * (this.grounded ? 10 : CFG.AIR_CONTROL)));
      this.pos.addScaledVector(this.vel, dt);
    }
    this.resolveCollisions(this.pos);
    this.updateJump(dt);

    // balancement de tête + pas (pas de pas en l'air)
    const sp = this.vel.length();
    if (sp > 0.4 && !this.slide && this.grounded) {
      this.bob += dt * sp * 2.3;
      const idx = Math.floor(this.bob / Math.PI);
      if (idx !== this.stepIdx) {
        this.stepIdx = idx;
        this.audio?.footstep(sp > CFG.WALK + 0.5);
      }
    }
    const flip = this.flipT > 0;
    this.roll += ((flip ? Math.PI : 0) - this.roll) * Math.min(1, dt * 3);
    this.eye += ((flip ? WALL_H - CFG.EYE : CFG.EYE) - this.eye) * Math.min(1, dt * 3);
    const bobY = Math.sin(this.bob * 2) * 0.035 * Math.min(1, sp / CFG.WALK);
    const bobX = Math.cos(this.bob) * 0.025 * Math.min(1, sp / CFG.WALK);
    this.shake = Math.max(0, this.shake - dt);
    const sh = this.shake * 0.12;
    // saut : la caméra suit exactement la hauteur de collision (py) ; petit tassement à la réception
    this.landDip = Math.max(0, this.landDip - dt * 0.9);
    const jumpY = (this.py - this.landDip) * (flip ? -1 : 1);
    this.camera.position.set(this.pos.x + (Math.random() - 0.5) * sh, this.eye + jumpY + bobY * (flip ? -1 : 1) + (Math.random() - 0.5) * sh, this.pos.z + (Math.random() - 0.5) * sh);
    this.camera.rotation.set(this.pitch - this.landDip * 0.35 + (Math.random() - 0.5) * sh * 0.3, this.yaw, this.roll + bobX * 0.3);
    this.camera.translateX(bobX);
    this.camera.updateMatrixWorld();
  }

  /**
   * Saut : impulsion, gravité, détection du sol, plafond (jamais à travers un linteau ou le plafond),
   * temps de coyote + tampon d'appui. Aucun dégât possible : un saut raté ou une chute ne blessent jamais.
   */
  private updateJump(dt: number) {
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    this.coyote = this.grounded ? CFG.COYOTE : Math.max(0, this.coyote - dt);
    if (this.jumpBuf > 0 && this.coyote > 0 && !this.slide && this.teleportIn <= 0) {
      this.jumpBuf = 0;
      this.coyote = 0;
      this.grounded = false;
      this.vy = CFG.JUMP_V;
      this.airTime = 0;
      this.audio?.jump();
      this.lookDY -= 30; // les mains accompagnent l'élan
    }
    if (this.grounded) return;
    this.airTime += dt;
    this.vy -= CFG.GRAVITY * dt;
    this.py += this.vy * dt;
    const flip = this.flipT > 0;
    // au plafond (tête en bas) on « saute » vers le sol : même marge de sécurité
    const headroom = flip ? WALL_H - CFG.EYE - CFG.HEAD - 0.25 : this.ceilingAt(this.pos) - CFG.EYE - CFG.HEAD;
    if (this.py > headroom) {
      this.py = Math.max(0, headroom);
      if (this.vy > 0) {
        this.vy = 0;
        this.audio?.bonk();
      }
    }
    if (this.py <= 0) {
      const impact = -this.vy;
      this.py = 0;
      this.vy = 0;
      this.grounded = true;
      if (this.airTime > 0.12) {
        this.audio?.land(Math.min(1, impact / 7));
        this.landDip = Math.min(0.12, impact * 0.017);
        this.lookDY += 20;
        if (impact > 5 && !flip) this.add(new Burst(this.pos.clone().setY(0.05), this.scene, { count: 14, color: 0x6a6458, speed: 1.2, size: 0.05, life: 0.5, gravity: 2 }));
      }
    }
  }

  /** Cercle (joueur) contre murs de la grille + montants/battants des portes. */
  resolveCollisions(p: THREE.Vector3) {
    const r = CFG.RADIUS;
    for (let it = 0; it < 3; it++) {
      const tx = toTile(p.x);
      const ty = toTile(p.z);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = tx + dx;
          const y = ty + dy;
          if (!this.world.isSolid(x, y)) continue;
          const minX = x * TILE;
          const minZ = y * TILE;
          const cx = THREE.MathUtils.clamp(p.x, minX, minX + TILE);
          const cz = THREE.MathUtils.clamp(p.z, minZ, minZ + TILE);
          const ddx = p.x - cx;
          const ddz = p.z - cz;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 < r * r) {
            if (d2 > 1e-9) {
              const d = Math.sqrt(d2);
              p.x += (ddx / d) * (r - d);
              p.z += (ddz / d) * (r - d);
            } else {
              const pen = [p.x - minX, minX + TILE - p.x, p.z - minZ, minZ + TILE - p.z];
              const i = pen.indexOf(Math.min(...pen));
              if (i === 0) p.x = minX - r;
              else if (i === 1) p.x = minX + TILE + r;
              else if (i === 2) p.z = minZ - r;
              else p.z = minZ + TILE + r;
            }
          }
        }
      for (const d of this.doors) {
        if (Math.abs(d.center.x - p.x) > 3 || Math.abs(d.center.z - p.z) > 3) continue;
        for (const s of d.segments()) pushFromSegment(p, s.a, s.b, r + s.r);
      }
      // pièges solides (pilier du laser rotatif, bloc de l'écraseur baissé)
      for (const t of this.traps) if (t.collide && Math.abs(t.pos.x - p.x) < 3 && Math.abs(t.pos.z - p.z) < 3) t.collide(p, r);
    }
  }

  private updateDoors(dt: number) {
    // porte visée (rayon au centre de l'écran), sinon porte proche devant soi
    this.ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.ray.far = CFG.DOOR_REACH;
    const hit = this.ray.intersectObjects(this.proxies, false)[0];
    this.hoverDoor = hit ? (hit.object.userData.door as Door) : this.nearestDoor();

    this.creak = 0;
    const p = this.pos;
    for (const d of this.doors) {
      const res = d.update(dt, (th) => segDist(p, d.hinge, d.tip(th)) < CFG.RADIUS + d.thickness / 2);
      if (d.center.distanceTo(p) < 12) {
        this.creak = Math.max(this.creak, res.creak * Math.max(0, 1 - d.center.distanceTo(p) / 12));
        if (res.latch) this.audio?.latch();
      }
      if (res.triggered) this.onDoorOpened(d);
    }
  }

  private onDoorOpened(d: Door) {
    this.doorsOpened++;
    this.refreshExplored();
    this.addPoints(PTS.door, "Portes");
    const eff: DoorEffect = activeEffect(d, this.elapsed);
    applyDoorEffect(this, d, eff);
    this.history.push({ style: d.spec.style, handle: d.spec.handle, color: d.spec.color, t: this.elapsed });
    checkCombos(this, this.history);
  }

  private updateEntities(dt: number) {
    // leurres actifs : les robots qui ne te voient pas et les fantômes proches vont les écouter
    this.decoys = this.decoys.filter((d) => !d.done);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const pan = (p: THREE.Vector3) => THREE.MathUtils.clamp(p.clone().sub(this.pos).setY(0).normalize().dot(right), -1, 1);
    for (const d of this.decoys) {
      if (!d.active || d.beepT > 0) continue;
      d.beepT = 0.5;
      const dist = d.pos.distanceTo(this.pos);
      if (dist < 25) this.audio?.decoyBeep(Math.max(0.15, 1 - dist / 25), pan(d.pos));
      for (const r of this.robots) if (!r.dead && !r.golden && r.pos.distanceTo(d.pos) < 18) r.hear(d.pos, 1.2);
    }
    for (const g of this.ghosts) {
      let best: THREE.Vector3 | null = null;
      for (const d of this.decoys) if (d.active && g.pos.distanceTo(d.pos) < 14) best = d.pos;
      g.lure = best;
    }
    for (const r of this.robots) {
      const shot = r.update(dt, this.level, this.world, this.doorMap, this.pos, this.elapsed);
      if (r.justCharged) {
        r.justCharged = false;
        const dist = r.pos.distanceTo(this.pos);
        this.audio?.charge(pan(r.pos), Math.max(0.3, 1 - dist / 16));
      }
      if (shot) {
        this.add(new Bolt(shot.from, shot.dir, this.scene, this.world, r.color));
        this.audio?.robotShot(pan(r.pos));
      }
      if (r.dead && !r.counted) {
        // abattu (laser, pics, flammes…)
        r.counted = true;
        this.kills++;
        const pts = r.golden ? 200 : PTS.kill;
        this.addPoints(pts, "Robots");
        this.audio?.wallBreak();
        this.add(new Burst(r.pos.clone().setY(1.2), this.scene, { count: 90, color: r.golden ? 0xffd36a : 0x9aa4b4, speed: 5, size: 0.08, life: 1.6, gravity: 9 }));
        if (r.golden) this.card("🏆", "ROBOT DORÉ ABATTU !", `Rencontre rare : +${pts}`, "combo");
        else this.msg(`🤖 Robot neutralisé ! +${pts}`, "good");
      }
    }
    // les épaves disparaissent après quelques secondes
    this.robots = this.robots.filter((r) => {
      if (r.dead && r.deathT > 4) {
        r.dispose(this.scene);
        return false;
      }
      return true;
    });
    // dalles mystère
    for (const p of this.pads) {
      p.update(this.elapsed);
      // une dalle ne se déclenche que si on pose le pied dessus (pas en sautant par-dessus)
      if (!p.used && Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < 0.8 && this.flipT <= 0 && this.py < 0.1) this.onPad(p);
    }
    // fantômes
    const look = this.camera.getWorldDirection(new THREE.Vector3());
    const flashDir = this.flash.intensity > 0 ? look : null;
    let litGhost = false;
    for (const g of this.ghosts) {
      const ev = g.update(dt, this.elapsed, this.pos, this.camera.position, flashDir, 1.35, look);
      if (g.lit) litGhost = true;
      if (ev === "touch") {
        this.audio?.scream();
        this.fx.u.flash.value = 0.5;
        this.damage(Math.round(14 * D.trapMul), "👻 Un fantôme t'a traversé !", "ghost");
        this.shake = 0.5;
      } else if (ev === "banished") {
        this.addPoints(PTS.kill * 0.6, "Fantômes");
        this.audio?.ghostBanish();
        // chasser un fantôme à la lampe coûte de l'énergie (le flash UV, lui, est instantané)
        this.battery = Math.max(0, this.battery - 12);
        this.add(new Burst(g.pos.clone().setY(1.2), this.scene, { count: 70, color: 0xb8dcff, speed: 2.5, size: 0.08, life: 1.2, gravity: -1.5, additive: true }));
        this.msg("👻 Fantôme chassé par ta lampe ! +30 (−12 % batterie)", "good");
      }
    }
    // la lampe braquée sur un fantôme s'épuise plus vite
    if (litGhost) this.battery = Math.max(0, this.battery - 4 * dt);

    // objets : le plus proche à portée (1,6 m) peut être ramassé
    let near: Pickup | null = null;
    let nd = 1.6;
    for (const it of this.items) {
      if (it.taken) continue;
      const d = Math.hypot(it.pos.x - this.pos.x, it.pos.z - this.pos.z);
      if (d < nd) {
        nd = d;
        near = it;
      }
    }
    this.nearItem = near;
    if (near) this.nearItemAt = this.elapsed;
    for (const it of this.items) if (!it.taken) it.update(this.elapsed, it === near, Math.hypot(it.pos.x - this.pos.x, it.pos.z - this.pos.z));

    // pièges intelligents
    const env = this.trapEnv();
    this.alarmMsgT = Math.max(0, this.alarmMsgT - dt);
    for (const t of this.traps) {
      t.update(dt, env);
      // découverte : à vue (< 7 m) ou dès qu'il s'anime près de toi → affiché sur la carte ;
      // la première rencontre de chaque type explique comment le passer
      if (!t.discovered) {
        const d = t.pos.distanceTo(this.pos);
        if ((d < 7 || (d < 12 && t.state === "warning")) && this.los(this.pos, t.pos)) {
          t.discovered = true;
          if (!this.seenTraps.has(t.name)) {
            this.seenTraps.add(t.name);
            this.msg(`⚠️ ${t.name} — ${t.tip}`, "info");
          }
        }
      }
    }

    // serrures : bip quand le voyant passe au vert (si on est tout près)
    for (const [door, lock] of this.locks) if (lock.update(dt) && door.center.distanceTo(this.pos) < 6) this.audio?.warnBeep(2100, 0.6, pan(door.center));

    const ctx = { player: this.pos, damage: (n: number, w: string, s: DamageSource) => this.damage(n, w, s), los: (a: THREE.Vector3, b: THREE.Vector3) => this.los(a, b), time: this.elapsed, body: this.bodySpan() };
    for (const t of this.transients) t.update(dt, ctx);
    this.transients = this.transients.filter((t) => {
      if (t.done) {
        if (t instanceof Bolt && t.hitWall) this.transients.push(new Burst(t.hitWall, this.scene, { count: 10, color: 0xff6688, speed: 2, size: 0.04, life: 0.35, gravity: 2, additive: true }));
        t.dispose(this.scene);
      }
      return !t.done;
    });
  }

  /** Dalle mystère : piège (vie / points / temps) ou bonus (bouclier / laser / soin). */
  private onPad(p: Pad) {
    const e: PadEffect = p.effect;
    const good = e === "shield" || e === "laser" || e === "heal";
    p.consume(good);
    const at = p.pos.clone().setY(0.4);
    const hard = D.id === "hard";
    if (good) this.add(new Burst(at, this.scene, { count: 60, color: 0x40ff90, speed: 2.5, size: 0.07, life: 1.2, gravity: -1.5, additive: true }));
    else this.add(new Burst(at, this.scene, { count: 80, color: e === "hurt" ? 0x66ccff : 0xff4060, speed: 4, size: 0.06, life: 0.7, gravity: 4, additive: true }));
    switch (e) {
      case "hurt": {
        const n = Math.round(15 * D.trapMul);
        this.audio?.zap();
        this.fx.u.flash.value = 0.35;
        this.card("⚡", "DALLE ÉLECTRIQUE !", `Décharge : −${n} vie`, "bad");
        this.damage(n, "", "trap");
        break;
      }
      case "points": {
        const n = hard ? 90 : 60;
        this.points -= n;
        this.pointsBy.set("Pénalités", (this.pointsBy.get("Pénalités") ?? 0) - n);
        this.audio?.buzz(0.5);
        this.card("💸", `−${n} POINTS`, "Une dalle voleuse t'a dépouillé…", "bad");
        break;
      }
      case "time": {
        const n = hard ? 20 : 15;
        this.timeLeft -= n;
        this.audio?.buzz(0.6);
        this.card("⌛", `−${n} SECONDES`, "Une dalle a mangé ton temps !", "bad");
        break;
      }
      case "shield":
        this.shield = CFG.SHIELD_HITS;
        this.audio?.chime();
        this.addPoints(15, "Dalles");
        this.card("🛡️", "BOUCLIER", `Absorbe les ${CFG.SHIELD_HITS} prochains coups`, "good");
        break;
      case "laser":
        if (!this.hands.hasGun) {
          this.giveItem("gun");
          this.card("🔫", "PISTOLET LASER", "Une dalle t'offre une arme !", "good");
        } else {
          this.tripleT = 20;
          this.audio?.chime();
          this.addPoints(15, "Dalles");
          this.card("🔱", "LASER TRIPLE", "Tes tirs partent en éventail pendant 20 s", "good");
        }
        break;
      case "heal":
        this.hp = Math.min(CFG.MAX_HP, this.hp + 30);
        this.fx.u.heal.value = 1;
        this.audio?.chime();
        this.addPoints(15, "Dalles");
        this.card("💚", "+30 VIE", "Une dalle de soin !", "good");
        break;
    }
  }

  private doTeleport() {
    // destination : une case du chemin EN AVANT (une porte n'est jamais punitive), loin des robots et des pièges
    const i = this.nearestPathIndex();
    const path = this.level.path;
    let target = path[THREE.MathUtils.clamp(i + 8, 2, path.length - 4)];
    for (let tries = 0; tries < 24; tries++) {
      const j = THREE.MathUtils.clamp(i + 6 + ((tries * 5 + this.doorsOpened) % 12), 2, path.length - 4);
      const c = path[j];
      const at = tileCenter(c.x, c.y);
      if (this.doorMap.has(key(c.x, c.y))) continue;
      if (this.robots.some((r) => !r.dead && r.pos.distanceTo(at) < 8)) continue;
      if (this.traps.some((t) => t.pos.distanceTo(at) < 7)) continue;
      target = c;
      break;
    }
    this.pos.copy(tileCenter(target.x, target.y));
    this.vel.set(0, 0, 0);
    this.py = 0;
    this.vy = 0;
    this.fx.u.flash.value = 0.8;
    this.audio?.thud(0.8);
    this.refreshExplored();
    this.msg("🌀 Le portail t'a fait AVANCER ! Regarde la carte (M)", "good");
  }

  /**
   * Brouillard de guerre : on découvre les cases autour de soi + les couloirs en ligne droite
   * (jusqu'à 6 cases, arrêtés par un mur ou une porte fermée) — exactement ce qu'on voit.
   */
  private markExplored() {
    const tx = toTile(this.pos.x);
    const ty = toTile(this.pos.z);
    const k = key(tx, ty);
    if (k === this.exploreKey) return;
    this.exploreKey = k;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) this.explored.add(key(tx + dx, ty + dy));
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      for (let i = 1; i <= 6; i++) {
        const x = tx + dx * i;
        const y = ty + dy * i;
        if (this.world.isSolid(x, y)) {
          this.explored.add(key(x, y));
          break;
        }
        this.explored.add(key(x, y));
        this.explored.add(key(x + dy, y + dx));
        this.explored.add(key(x - dy, y - dx));
        const door = this.doorMap.get(key(x, y));
        if (door && !door.isOpen) break;
      }
    }
  }

  /** Effet de porte « Révélation » : dévoile la carte dans un rayon (en cases) + pièges proches 20 s. */
  reveal(radius: number) {
    const tx = toTile(this.pos.x);
    const ty = toTile(this.pos.z);
    for (let y = ty - radius; y <= ty + radius; y++) for (let x = tx - radius; x <= tx + radius; x++) if (Math.hypot(x - tx, y - ty) <= radius) this.explored.add(key(x, y));
    this.visionT = Math.max(this.visionT, 20);
  }

  /** Forcer la mise à jour du brouillard (porte ouverte, téléportation). */
  private refreshExplored() {
    this.exploreKey = "";
    this.markExplored();
  }

  // ───────────────────────── Événements de partie ─────────────────────────
  private updateEvents() {
    for (const ev of this.events) {
      if (ev.done) continue;
      if (!ev.warned && this.elapsed >= ev.t - 3) {
        ev.warned = true;
        const warn: Record<EventKind, string> = {
          blackout: "⚡ Le courant faiblit…",
          reinforce: "📡 Signal ennemi détecté…",
          supply: "📦 Un drone de ravitaillement approche…",
          echo: "📻 Interférences sur la carte…",
        };
        this.msg(warn[ev.kind], ev.kind === "supply" || ev.kind === "echo" ? "good" : "bad");
        if (ev.kind === "blackout") this.audio?.buzz(1);
      }
      if (this.elapsed < ev.t) continue;
      ev.done = true;
      switch (ev.kind) {
        case "blackout":
          this.world.blackout = Math.max(this.world.blackout, 10);
          this.audio?.powerDown();
          this.card("🌑", "COUPURE GÉNÉRALE", this.hands.hasFlashlight ? "10 s dans le noir — allume ta lampe" : "10 s dans le noir — avance prudemment", "bad");
          break;
        case "reinforce": {
          // un robot téléporté loin de toi (jamais sur toi)
          const cands: { x: number; y: number }[] = [];
          const g = this.level.grid;
          for (let y = 1; y < g.length - 1; y++)
            for (let x = 1; x < g.length - 1; x++) {
              if (g[y][x] !== C.FLOOR || this.doorMap.has(key(x, y))) continue;
              const d = tileCenter(x, y).distanceTo(this.pos);
              if (d > 15 && d < 32) cands.push({ x, y });
            }
          if (!cands.length) break;
          const c = cands[Math.floor(this.liveRnd() * cands.length)];
          this.robots.push(new Robot(c.x, c.y, this.scene, 0xff2a4a, { rng: mulberry32(this.run.liveSeed + this.robots.length) }));
          this.audio?.teleportIn();
          this.card("🤖", "RENFORTS", "Un robot vient d'être téléporté dans le labyrinthe", "bad");
          break;
        }
        case "supply": {
          // un objet apparaît à 2-4 cases de toi, sur une case libre
          const tx = toTile(this.pos.x);
          const ty = toTile(this.pos.z);
          const prev = new Map<string, number>([[key(tx, ty), 0]]);
          const q = [{ x: tx, y: ty }];
          const ring: { x: number; y: number }[] = [];
          for (let i = 0; i < q.length; i++) {
            const c = q[i];
            const d = prev.get(key(c.x, c.y))!;
            if (d >= 2 && d <= 4 && !this.doorMap.has(key(c.x, c.y)) && !this.items.some((it) => !it.taken && toTile(it.pos.x) === c.x && toTile(it.pos.z) === c.y)) ring.push(c);
            if (d >= 4) continue;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ]) {
              const n = { x: c.x + dx, y: c.y + dy };
              const nk = key(n.x, n.y);
              if (prev.has(nk) || this.world.isSolid(n.x, n.y)) continue;
              const door = this.doorMap.get(nk);
              if (door && !door.isOpen) continue;
              prev.set(nk, d + 1);
              q.push(n);
            }
          }
          const spot = ring.length ? ring[Math.floor(this.liveRnd() * ring.length)] : { x: tx, y: ty };
          const kinds: ItemKind[] = D.ghosts ? ["uv", "emp", "decoy", "shield"] : ["emp", "decoy", "shield", "kit"];
          const kind = kinds[Math.floor(this.liveRnd() * kinds.length)];
          this.items.push(new Pickup(spot.x, spot.y, kind, this.scene));
          this.explored.add(key(spot.x, spot.y));
          this.audio?.chime();
          this.card("📦", "RAVITAILLEMENT", `${ITEM_INFO[kind].icon} ${ITEM_INFO[kind].label} largué tout près (◆ sur la carte)`, "good");
          break;
        }
        case "echo":
          this.visionT = Math.max(this.visionT, 15);
          this.card("📻", "INTERFÉRENCE", "15 s : la carte montre les bonnes (vert) et mauvaises (rouge) portes découvertes", "good");
          break;
      }
    }
  }

  private emitHud(inDark: boolean, robotsNear: number) {
    const now = performance.now();
    this.msgs = this.msgs.filter((m) => now - m.t < 3200);
    // une carte à la fois, 3,2 s chacune
    if (this.cardNow && now - this.cardNow.t > 3200) this.cardNow = null;
    if (!this.cardNow && this.cardQueue.length) this.cardNow = { ...this.cardQueue.shift()!, t: now };
    const status: HudState["status"] = [];
    if (this.invertT > 0) status.push({ id: "inv", label: "🔀 Commandes inversées", t: this.invertT, bad: true });
    if (this.invertPtsT > 0) status.push({ id: "ip", label: "➖ Points inversés", t: this.invertPtsT, bad: true });
    if (this.flipT > 0) status.push({ id: "flip", label: "🙃 Tête en bas", t: this.flipT, bad: true });
    if (this.world.blackout > 0) status.push({ id: "dark", label: "🌑 Panne", t: this.world.blackout, bad: true });
    if (this.visionT > 0) status.push({ id: "vis", label: "👁 Vision (carte)", t: this.visionT, bad: false });
    if (this.furyT > 0) status.push({ id: "fury", label: "⚡ Fureur ×2", t: this.furyT, bad: false });
    if (this.tripleT > 0) status.push({ id: "tri", label: "🔱 Laser triple", t: this.tripleT, bad: false });
    for (const r of this.robots) if (r.stunT > 0 && !r.dead) {
      status.push({ id: "stun", label: "📡 Robots paralysés", t: Math.max(...this.robots.map((x) => x.stunT)), bad: false });
      break;
    }
    if (this.decoys.some((d) => d.active)) status.push({ id: "decoy", label: "🔔 Leurre actif", t: Math.max(...this.decoys.map((d) => d.life - d.t)), bad: false });
    let hint: string | null = null;
    const touch = this.opts.touch;
    const nearDoor = !!this.hoverDoor && Math.abs(this.hoverDoor.theta) < 0.3;
    const lock = nearDoor ? this.locks.get(this.hoverDoor!) : undefined;
    const trapClose = this.inv.kit > 0 && this.traps.some((t) => t.kit && t.armed && Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z) < 3);
    if (nearDoor && lock && !lock.unlocked) hint = lock.kind === "key" && this.inv.key > 0 ? `🗝️ ${touch ? "✋" : "E"} : utiliser la carte d'accès` : lock.label;
    else if (nearDoor) hint = touch ? "🚪 Appuie sur ✋ pour ouvrir" : "🚪 Clic ou E : ouvrir la porte";
    else if (this.nearItem) hint = null; // l'invite RAMASSER s'affiche à part
    else if (trapClose) hint = touch ? "🧰 Touche 🧰 pour désamorcer le piège" : "🧰 Touche 4 : désamorcer le piège";
    else if (inDark && this.hands.hasFlashlight && !this.flashOn && touch) hint = "🔦 Il fait noir : bouton 🔦";
    else if (this.ghostNear > 0.4 && this.inv.uv > 0) hint = touch ? "👻 Flash UV ✨ ou lampe 🔦 !" : "👻 Flash UV (touche 2) ou lampe !";
    else if (this.ghostNear > 0.4 && this.hands.hasFlashlight && !this.flashOn) hint = "👻 Braque ta lampe sur le fantôme !";
    else if (inDark && this.hands.hasFlashlight && !this.flashOn) hint = "🔦 Il fait noir : appuie sur F";
    const ni = this.nearItem;
    const nearItem = ni
      ? {
          kind: ni.kind,
          icon: ITEM_INFO[ni.kind].icon,
          label: ITEM_INFO[ni.kind].label,
          full: ni.kind === "shield" ? this.shield >= CFG.SHIELD_HITS : this.inv[ni.kind] >= ITEM_INFO[ni.kind].max,
        }
      : null;
    this.opts.onHud({
      hp: Math.max(0, Math.round(this.hp)),
      shield: this.shield,
      battery: this.battery,
      timeLeft: Math.max(0, this.timeLeft),
      points: this.points,
      doors: this.doorsOpened,
      totalDoors: this.doors.length,
      clicks: this.clicks,
      shots: this.shots,
      kills: this.kills,
      hasFlashlight: this.hands.hasFlashlight,
      flashOn: this.flash.intensity > 0,
      hasGun: this.hands.hasGun,
      status,
      hint,
      messages: [...this.msgs],
      card: this.cardNow,
      mapBig: this.mapBig,
      helpOpen: this.helpOpen,
      swapIn: CFG.EFFECT_SWAP - (this.elapsed % CFG.EFFECT_SWAP),
      lowTime: this.timeLeft < CFG.LOW_TIME,
      inDark,
      robotsNear,
      ghostsNear: this.ghosts.filter((g) => g.vis > 0.3 && g.hunting).length,
      nearDoor,
      difficulty: D.id,
      inv: { ...this.inv },
      nearItem,
      runCode: this.run.code,
      flashLocked: this.flashLock,
    });
    const locked = new Map<Door, string>();
    for (const [d, l] of this.locks) if (!l.unlocked) locked.set(d, l.kind === "key" ? "#ff9a3d" : "#ff3d5a");
    drawMinimap(this.minimap, this.level, {
      px: this.pos.x,
      pz: this.pos.z,
      yaw: this.yaw,
      explored: this.explored,
      doors: this.doors,
      vision: this.visionT > 0,
      goodEffect: (d) => EFFECT_INFO[activeEffect(d, this.elapsed)].good,
      locked,
      flipped: this.flipT > 0,
      time: this.elapsed,
      // robots : seulement ceux qui te traquent ET proches (pas de radar sur tout le labyrinthe)
      robots: this.robots.filter((r) => !r.dead && r.ready && r.alert && r.pos.distanceTo(this.pos) < 18).map((r) => r.pos),
      pads: this.pads.filter((p) => !p.used).map((p) => p.pos),
      items: this.items.filter((i) => !i.taken).map((i) => ({ x: i.pos.x, z: i.pos.z, color: `#${ITEM_INFO[i.kind].color.toString(16).padStart(6, "0")}` })),
      // un piège n'apparaît qu'une fois repéré (ou pendant la vision de carte)
      traps: this.traps.filter((t) => t.discovered || this.visionT > 0).map((t) => ({ x: t.pos.x, z: t.pos.z, armed: t.armed })),
      decoys: this.decoys.filter((d) => d.active).map((d) => d.pos),
    });
  }

  private end(win: boolean, reason: string) {
    if (this.ended) return;
    this.ended = true;
    if (win) this.audio?.win();
    else this.audio?.death();
    this.fx.u.desat.value = win ? 0 : 0.85;
    if (document.pointerLockElement) document.exitPointerLock();
    const tl = Math.max(0, Math.round(this.timeLeft));
    const hp = Math.max(0, Math.round(this.hp));
    // détail du score : ce qui a été gagné en jeu + bonus de fin
    const breakdown: EndStats["breakdown"] = [];
    for (const cat of ["Portes", "Bonus", "Dalles", "Murs détruits", "Robots", "Fantômes", "Séquences secrètes", "Pénalités"] as PointCat[]) {
      const v = Math.round(this.pointsBy.get(cat) ?? 0);
      if (v) breakdown.push({ label: cat, pts: v });
    }
    if (win) {
      breakdown.push({ label: "Sortie trouvée", pts: PTS.win });
      breakdown.push({ label: `Temps restant (${tl} s × ${PTS.perSecondLeft})`, pts: tl * PTS.perSecondLeft });
      breakdown.push({ label: `Vie restante (${hp} × ${PTS.perHp})`, pts: hp * PTS.perHp });
    }
    const sub = Math.max(0, Math.round(breakdown.reduce((s, b) => s + b.pts, 0)));
    if (D.mult > 1 && sub > 0) breakdown.push({ label: `Bonus niveau ${D.label} (×${String(D.mult).replace(".", ",")})`, pts: Math.round(sub * (D.mult - 1)) });
    const score = Math.max(0, Math.round(breakdown.reduce((s, b) => s + b.pts, 0)));
    this.opts.onEnd({
      win,
      reason,
      score,
      points: this.points,
      time: Math.round(this.elapsed),
      timeLeft: tl,
      hp,
      doors: this.doorsOpened,
      clicks: this.clicks,
      shots: this.shots,
      kills: this.kills,
      walls: this.walls,
      combos: [...this.combosFound],
      breakdown,
      difficulty: D.id,
    });
  }
}

// ───────────────────────── utilitaires géométriques ─────────────────────────
function closestOnSeg(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const l2 = abx * abx + abz * abz || 1e-9;
  const t = THREE.MathUtils.clamp(((p.x - a.x) * abx + (p.z - a.z) * abz) / l2, 0, 1);
  return { x: a.x + abx * t, z: a.z + abz * t };
}
function segDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3) {
  const c = closestOnSeg(p, a, b);
  return Math.hypot(p.x - c.x, p.z - c.z);
}
function pushFromSegment(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const c = closestOnSeg(p, a, b);
  const dx = p.x - c.x;
  const dz = p.z - c.z;
  const d = Math.hypot(dx, dz);
  if (d < r && d > 1e-6) {
    p.x += (dx / d) * (r - d);
    p.z += (dz / d) * (r - d);
  }
}
