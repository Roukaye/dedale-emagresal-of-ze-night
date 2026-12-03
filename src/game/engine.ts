// 🎮 Moteur principal : boucle, entrées, joueur, collisions, portes, tir, robots, état HUD.
// TypeScript pur (aucun React) — chargé côté client uniquement.
import * as THREE from "three";
import { buildLevel, C, DoorEffect, Level, TILE, WALL_H, key } from "./level";
import { CFG, PTS } from "./config";
import { World, tileCenter, toTile } from "./world";
import { Door, buildDoors } from "./doors";
import { Hands } from "./hands";
import { FX } from "./fx";
import { Audio } from "./audio";
import { drawMinimap } from "./minimap";
import { Bolt, Robot } from "./robots";
import { Beam, Burst, FireJet, Transient } from "./traps";
import { EFFECT_INFO, OpenRecord, activeEffect, applyDoorEffect, checkCombos } from "./effects";
import { D, Difficulty, PadEffect, setDifficulty } from "./difficulty";
import { Ghost, Pad } from "./hazards";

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
    this.world = new World(this.level, this.scene);
    this.doors = buildDoors(this.level.doors, this.scene, this.world);
    this.doors.forEach((d) => this.doorMap.set(key(d.spec.x, d.spec.y), d));
    this.proxies = this.doors.map((d) => d.proxy);
    // robots de patrouille (couleurs différentes = équipes de laser game)
    this.level.monsterSpawns.forEach((s, i) => this.robots.push(new Robot(s.x, s.y, this.scene, i % 2 ? 0x2ad4ff : 0xff2a4a)));
    this.level.pads.forEach((p) => this.pads.push(new Pad(p.x, p.y, p.effect, this.scene)));
    // les fantômes arrivent un par un (le temps de trouver la lampe torche)
    this.level.ghostSpawns.forEach((s, i) => this.ghosts.push(new Ghost(s.x, s.y, 35 + i * 22, this.scene)));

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
    if (process.env.NODE_ENV !== "production") (window as unknown as { __game: Engine }).__game = this;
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
    this.card(D.icon, `NIVEAU ${D.label.toUpperCase()}`, `${how} · trouve la ★ SORTIE sur la carte`, "info");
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
  toggleMap() {
    this.mapBig = !this.mapBig;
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

  damage(n: number, why: string) {
    if (this.ended) return;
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
      if (e.code === "KeyF") this.toggleFlash();
      if (e.code === "Semicolon" || k === "m") this.mapBig = !this.mapBig;
      if (e.code === "KeyH") this.helpOpen = !this.helpOpen;
      if (e.code === "KeyE" || e.code === "Space") this.useDoor();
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
    this.flashOn = !this.flashOn;
    this.audio?.click();
  }

  /** Clic / E / Espace : ouvre la porte proche (animation automatique) ou la referme. */
  private useDoor() {
    const d = this.hoverDoor ?? this.nearestDoor();
    if (!d) return;
    if (Math.abs(d.theta) > 1.0) d.omega = -Math.sign(d.theta) * CFG.DOOR_OPEN_SPEED;
    else d.omega = d.pushSign(this.pos) * CFG.DOOR_OPEN_SPEED;
    this.reach = 1;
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
    let hit: { kind: "wall" | "robot" | "door" | "floor"; x?: number; y?: number; tile?: number; r?: Robot } = { kind: "floor" };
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
    const end = o.clone().addScaledVector(dir, best);
    const muzzle = new THREE.Vector3(0.16, -0.12, -0.5).applyMatrix4(this.camera.matrixWorld);
    this.add(new Beam(muzzle, end, this.scene, this.furyT > 0 ? 0xffaa00 : this.tripleT > 0 ? 0x3dfcff : 0xff1744));
    if (main) this.world.addTempLight(muzzle, 0xff2244, 4, 0.08, 0);

    if (hit.kind === "robot" && hit.r) {
      hit.r.hit();
      this.add(new Burst(end, this.scene, { count: 30, color: 0xfff2a0, speed: 4, size: 0.05, life: 0.6, gravity: 6, additive: true }));
      if (hit.r.dead) {
        this.kills++;
        this.addPoints(PTS.kill, "Robots");
        this.audio?.wallBreak();
        this.add(new Burst(end, this.scene, { count: 90, color: 0x9aa4b4, speed: 5, size: 0.08, life: 1.6, gravity: 9 }));
        this.msg("🤖 Robot neutralisé ! +50", "good");
      }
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
    if (this.fireHeld && this.gunCd <= 0 && this.hands.hasGun) this.shoot();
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
        this.msg("Batterie vide… elle se recharge lampe éteinte", "bad");
      }
      this.flash.intensity = i;
    } else {
      this.flash.intensity = 0;
      this.battery = Math.min(100, this.battery + CFG.BATTERY_REGEN * dt);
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
      this.vel.lerp(wish, Math.min(1, dt * 10));
      this.pos.addScaledVector(this.vel, dt);
    }
    this.resolveCollisions(this.pos);

    // balancement de tête + pas
    const sp = this.vel.length();
    if (sp > 0.4 && !this.slide) {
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
    this.camera.position.set(this.pos.x + (Math.random() - 0.5) * sh, this.eye + bobY * (flip ? -1 : 1) + (Math.random() - 0.5) * sh, this.pos.z + (Math.random() - 0.5) * sh);
    this.camera.rotation.set(this.pitch + (Math.random() - 0.5) * sh * 0.3, this.yaw, this.roll + bobX * 0.3);
    this.camera.translateX(bobX);
    this.camera.updateMatrixWorld();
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
    this.addPoints(PTS.door, "Portes");
    const eff: DoorEffect = activeEffect(d, this.elapsed);
    applyDoorEffect(this, d, eff);
    this.history.push({ style: d.spec.style, handle: d.spec.handle, color: d.spec.color, t: this.elapsed });
    checkCombos(this, this.history);
  }

  private updateEntities(dt: number) {
    for (const r of this.robots) {
      const shot = r.update(dt, this.level, this.world, this.doorMap, this.pos, this.elapsed);
      if (shot) {
        this.add(new Bolt(shot.from, shot.dir, this.scene, this.world, r.color));
        const rel = r.pos.clone().sub(this.pos);
        const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        this.audio?.robotShot(THREE.MathUtils.clamp(rel.normalize().dot(right), -1, 1));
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
      if (!p.used && Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) < 0.8 && this.flipT <= 0) this.onPad(p);
    }
    // fantômes
    const flashDir = this.flash.intensity > 0 ? this.camera.getWorldDirection(new THREE.Vector3()) : null;
    for (const g of this.ghosts) {
      const ev = g.update(dt, this.elapsed, this.pos, this.camera.position, flashDir, 1.35);
      if (ev === "touch") {
        this.audio?.scream();
        this.fx.u.flash.value = 0.5;
        this.damage(Math.round(14 * D.trapMul), "👻 Un fantôme t'a traversé !");
        this.shake = 0.5;
      } else if (ev === "banished") {
        this.addPoints(PTS.kill * 0.6, "Fantômes");
        this.audio?.ghostBanish();
        this.add(new Burst(g.pos.clone().setY(1.2), this.scene, { count: 70, color: 0xb8dcff, speed: 2.5, size: 0.08, life: 1.2, gravity: -1.5, additive: true }));
        this.msg("👻 Fantôme chassé par ta lampe ! +30", "good");
      }
    }
    const ctx = { player: this.pos, damage: (n: number, w: string) => this.damage(n, w), time: this.elapsed };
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
        this.damage(n, "");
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
    // destination : une case du chemin, en avant (souvent) ou en arrière (parfois), loin des robots
    const i = this.nearestPathIndex();
    const path = this.level.path;
    const forward = Math.random() < 0.6;
    let target = path[THREE.MathUtils.clamp(i + (forward ? 10 : -10), 2, path.length - 4)];
    for (let tries = 0; tries < 20; tries++) {
      const off = forward ? 6 + Math.floor(Math.random() * 12) : -(6 + Math.floor(Math.random() * 12));
      const j = THREE.MathUtils.clamp(i + off, 2, path.length - 4);
      const c = path[j];
      if (this.doorMap.has(key(c.x, c.y))) continue;
      if (this.robots.some((r) => !r.dead && r.pos.distanceTo(tileCenter(c.x, c.y)) < 8)) continue;
      target = c;
      break;
    }
    const before = i;
    this.pos.copy(tileCenter(target.x, target.y));
    this.vel.set(0, 0, 0);
    this.fx.u.flash.value = 0.8;
    this.audio?.thud(0.8);
    const after = this.nearestPathIndex();
    if (after > before) this.msg("🌀 Le portail t'a fait AVANCER ! Regarde la carte (M)", "good");
    else this.msg("🌀 Oups… le portail t'a renvoyé EN ARRIÈRE", "bad");
  }

  private markExplored() {
    const tx = toTile(this.pos.x);
    const ty = toTile(this.pos.z);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) this.explored.add(key(tx + dx, ty + dy));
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
    let hint: string | null = null;
    const nearDoor = !!this.hoverDoor && Math.abs(this.hoverDoor.theta) < 0.3;
    if (nearDoor) hint = this.opts.touch ? "🚪 Appuie sur ✋ pour ouvrir" : "🚪 Clic ou E : ouvrir la porte";
    else if (inDark && this.hands.hasFlashlight && !this.flashOn && this.opts.touch) hint = "🔦 Il fait noir : bouton 🔦";
    else if (this.ghostNear > 0.4 && this.hands.hasFlashlight && !this.flashOn) hint = "👻 Braque ta lampe sur le fantôme !";
    else if (inDark && this.hands.hasFlashlight && !this.flashOn) hint = "🔦 Il fait noir : appuie sur F";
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
    });
    drawMinimap(this.minimap, this.level, {
      px: this.pos.x,
      pz: this.pos.z,
      yaw: this.yaw,
      explored: this.explored,
      doors: this.doors,
      vision: this.visionT > 0,
      goodEffect: (d) => EFFECT_INFO[activeEffect(d, this.elapsed)].good,
      flipped: this.flipT > 0,
      time: this.elapsed,
      robots: this.robots.filter((r) => !r.dead && r.ready && r.alert).map((r) => r.pos),
      pads: this.pads.filter((p) => !p.used).map((p) => p.pos),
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
