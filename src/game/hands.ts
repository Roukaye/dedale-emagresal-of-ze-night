// ✋ Viewmodel : les deux mains du joueur, la lampe torche et le pistolet laser.
// Rendu dans une scène séparée (2e RenderPass avec clearDepth) → ne traverse jamais les murs.
import * as THREE from "three";

const skin = new THREE.MeshStandardMaterial({ color: 0xb98a70, roughness: 0.62, metalness: 0 });
const sleeve = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.95 });
const cuff = new THREE.MeshStandardMaterial({ color: 0x0c0e10, roughness: 0.9 });

function capsule(r: number, len: number, mat: THREE.Material) {
  return new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
}

/** Une main articulée simple (paume + 5 doigts à 2 phalanges). side = 1 droite, -1 gauche */
function makeHand(side: number) {
  const root = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.42, 14), sleeve);
  arm.rotation.x = Math.PI / 2;
  arm.position.z = 0.24;
  const c = new THREE.Mesh(new THREE.CylinderGeometry(0.047, 0.047, 0.04, 14), cuff);
  c.rotation.x = Math.PI / 2;
  c.position.z = 0.04;
  const wrist = capsule(0.032, 0.03, skin);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.z = 0.0;
  // paume organique (sphère écrasée) + jointures
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), skin);
  palm.scale.set(0.04, 0.017, 0.052);
  palm.position.set(0, 0, -0.06);
  const knuckles = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.05, 4, 8), skin);
  knuckles.rotation.z = Math.PI / 2;
  knuckles.position.set(0, 0.004, -0.098);
  root.add(arm, c, wrist, palm, knuckles);

  const fingers: THREE.Group[] = [];
  const fx = [-0.027, -0.009, 0.009, 0.027];
  const fl = [0.03, 0.036, 0.034, 0.026];
  fx.forEach((x, i) => {
    const f1 = new THREE.Group();
    f1.position.set(x * side, 0, -0.103);
    const p1 = capsule(0.0085, fl[i], skin);
    p1.rotation.x = Math.PI / 2;
    p1.position.z = -fl[i] / 2;
    f1.add(p1);
    const f2 = new THREE.Group();
    f2.position.z = -fl[i] - 0.006;
    const p2 = capsule(0.0078, fl[i] * 0.8, skin);
    p2.rotation.x = Math.PI / 2;
    p2.position.z = -fl[i] * 0.4;
    f2.add(p2);
    f1.add(f2);
    root.add(f1);
    fingers.push(f1);
  });
  const thumb = new THREE.Group();
  thumb.position.set(-0.04 * side, -0.005, -0.04);
  thumb.rotation.y = 0.7 * side;
  const t1 = capsule(0.01, 0.035, skin);
  t1.rotation.x = Math.PI / 2;
  t1.position.z = -0.02;
  thumb.add(t1);
  root.add(thumb);
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = false;
  });
  return { root, fingers, thumb };
}

function curl(h: ReturnType<typeof makeHand>, amount: number) {
  h.fingers.forEach((f, i) => {
    f.rotation.x = -amount * (1.1 + i * 0.05);
    (f.children[1] as THREE.Group).rotation.x = -amount * 1.3;
  });
  h.thumb.rotation.x = -amount * 0.6;
}

export class Hands {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  private left = makeHand(-1);
  private right = makeHand(1);
  private leftRig = new THREE.Group();
  private rightRig = new THREE.Group();
  flashlight = new THREE.Group();
  gun = new THREE.Group();
  lens: THREE.MeshStandardMaterial;
  private gunGlow: THREE.MeshStandardMaterial;
  private ambient = new THREE.AmbientLight(0xffffff, 0.3);
  private key = new THREE.DirectionalLight(0xffe8d0, 0.8);
  private fill = new THREE.PointLight(0xffffff, 0, 1.2, 2);
  private muzzle = new THREE.PointLight(0xff2040, 0, 1.5, 2);
  private recoil = 0;
  private reach = 0;
  hasFlashlight = false;
  hasGun = false;
  private equipL = 0;
  private equipR = 0;

  /** Animation : la main descend puis remonte en présentant le nouvel objet. */
  equip(kind: "flashlight" | "gun") {
    if (kind === "flashlight") this.equipL = 1;
    else this.equipR = 1;
  }

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(58, aspect, 0.01, 10);
    this.scene.add(this.camera);
    this.key.position.set(0.5, 1, 0.5);
    this.scene.add(this.ambient, this.key);
    this.camera.add(this.fill, this.muzzle);
    this.fill.position.set(0, 0, -0.3);
    this.muzzle.position.set(0.18, -0.12, -0.55);

    // Lampe torche
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 14), new THREE.MeshStandardMaterial({ color: 0x4a4a4a, metalness: 0.6, roughness: 0.35, emissive: 0x0c0c0c }));
    body.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.05, 16), new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.3 }));
    head.rotation.x = Math.PI / 2;
    head.position.z = -0.1;
    this.lens = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2d0, emissiveIntensity: 0 });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.027, 16), this.lens);
    lens.position.z = -0.126;
    lens.rotation.y = Math.PI;
    this.flashlight.add(body, head, lens);
    this.flashlight.visible = false;

    // Pistolet laser (esprit laser game : blaster néon)
    const shell = new THREE.MeshStandardMaterial({ color: 0x5a606c, metalness: 0.5, roughness: 0.35, emissive: 0x101318 });
    this.gunGlow = new THREE.MeshStandardMaterial({ color: 0x220008, emissive: 0xff1744, emissiveIntensity: 2.5 });
    const g = this.gun;
    const bodyG = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.26), shell);
    bodyG.position.set(0, 0.045, -0.1);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.14, 12), shell);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.055, -0.29);
    const tipG = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.005, 6, 16), this.gunGlow);
    tipG.position.set(0, 0.055, -0.36);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.008, 0.2), this.gunGlow);
    strip.position.set(0, 0.07, -0.1);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, 0.05), shell);
    grip.position.set(0, -0.01, -0.0);
    grip.rotation.x = 0.25;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.02, 0.03), this.gunGlow);
    sight.position.set(0, 0.09, -0.04);
    g.add(bodyG, barrel, tipG, strip, grip, sight);
    g.scale.setScalar(0.75);
    g.visible = false;

    this.camera.add(this.flashlight, this.gun);
    this.leftRig.add(this.left.root);
    this.rightRig.add(this.right.root);
    this.camera.add(this.leftRig, this.rightRig);
    this.leftRig.position.set(-0.2, -0.2, -0.32);
    this.rightRig.position.set(0.2, -0.2, -0.32);
  }

  setAspect(a: number) {
    this.camera.aspect = a;
    this.camera.updateProjectionMatrix();
  }

  fire() {
    this.recoil = 1;
    this.muzzle.intensity = 0.15;
  }

  /**
   * @param bob phase du balancement de marche, @param speed 0..1
   * @param light luminosité de l'endroit (0..1.4), @param flashOn lampe allumée
   * @param drag 0..1 : la main droite tend vers la porte
   * @param look delta de visée (sway)
   */
  update(dt: number, bob: number, speed: number, light: number, flashOn: boolean, drag: number, lookX: number, lookY: number, time: number) {
    this.reach += (drag - this.reach) * Math.min(1, dt * 8);
    this.equipL = Math.max(0, this.equipL - dt * 0.9);
    this.equipR = Math.max(0, this.equipR - dt * 0.9);
    // courbe : d'abord bas (caché), remonte, petit dépassement de présentation
    const eqL = this.equipL > 0.6 ? (this.equipL - 0.6) / 0.4 : -Math.sin((this.equipL / 0.6) * Math.PI) * 0.15;
    const eqR = this.equipR > 0.6 ? (this.equipR - 0.6) / 0.4 : -Math.sin((this.equipR / 0.6) * Math.PI) * 0.15;
    this.recoil = Math.max(0, this.recoil - dt * 6);
    this.muzzle.intensity = Math.max(0, this.muzzle.intensity - dt * 4);
    const breathe = Math.sin(time * 1.6) * 0.004;
    const bx = Math.sin(bob) * 0.012 * speed;
    const by = Math.abs(Math.cos(bob)) * 0.014 * speed;
    const swayX = THREE.MathUtils.clamp(-lookX * 0.0004, -0.03, 0.03);
    const swayY = THREE.MathUtils.clamp(lookY * 0.0004, -0.03, 0.03);

    // main gauche : lampe levée si possédée, sinon main relâchée basse
    const lH = this.hasFlashlight ? 1 : 0;
    this.leftRig.position.set(-0.17 + bx + swayX, -0.17 + lH * 0.03 - by + breathe + swayY - eqL * 0.3, -0.36 - lH * 0.03);
    this.leftRig.rotation.set(0.18, 0.1 + swayX, 0.7 + lH * 0.7);
    curl(this.left, this.hasFlashlight ? 0.95 : 0.35 + Math.sin(time * 0.7) * 0.05);

    // main droite : pistolet, ou main qui tend vers la poignée
    const r = this.reach;
    const gH = this.hasGun ? 1 : 0;
    this.rightRig.position.set(
      0.17 - r * 0.08 - bx + swayX,
      -0.17 + gH * 0.03 + r * 0.07 - by + breathe + swayY + this.recoil * 0.02 - eqR * 0.3,
      -0.36 - r * 0.16 + this.recoil * 0.06,
    );
    // main droite : pouce en haut (pistolet) ; en tendant vers la porte, la paume se tourne vers l'avant
    const roll = -(0.7 + gH * 0.7) * (1 - r) - r * 0.2;
    this.rightRig.rotation.set(0.18 + this.recoil * 0.25 - r * 0.35, -0.1 + swayX + r * 0.15, roll);
    // l'arme et la lampe suivent les mains mais visent toujours le centre de l'écran
    const rp = this.rightRig.position;
    this.gun.position.set(rp.x - 0.015, rp.y + 0.05, rp.z + 0.02);
    this.gun.rotation.set(0.06 + this.recoil * 0.3, 0.07, 0);
    const lp = this.leftRig.position;
    this.flashlight.position.set(lp.x + 0.01, lp.y + 0.03, lp.z - 0.08);
    this.flashlight.rotation.set(0.03, -0.06, 0);
    curl(this.right, this.hasGun ? (r > 0.5 ? 0.6 : 0.95) : 0.3 + r * 0.6);

    this.flashlight.visible = this.hasFlashlight;
    this.gun.visible = this.hasGun && r < 0.5;
    this.lens.emissiveIntensity = flashOn ? 6 : 0;
    this.gunGlow.emissiveIntensity = 2 + Math.sin(time * 6) * 0.6 + this.recoil * 4;

    // éclairage des mains cohérent avec le décor
    const l = THREE.MathUtils.clamp(light, 0.02, 1.4);
    this.ambient.intensity = 0.03 + l * 0.18;
    this.key.intensity = l * 0.45;
    this.fill.intensity = flashOn ? 0.012 : 0;
  }
}
