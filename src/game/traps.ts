// 🔥 Pièges et effets visuels temporaires : pics, jet de feu, portail, rayon laser, particules.
import { D } from "./difficulty";
import * as THREE from "three";

export interface Transient {
  done: boolean;
  update(dt: number, ctx: TrapCtx): void;
  dispose(scene: THREE.Scene): void;
}

export interface TrapCtx {
  player: THREE.Vector3;
  damage(n: number, why: string): void;
  time: number;
}

// ───────── Pics qui jaillissent du sol ─────────
const spikeGeo = new THREE.ConeGeometry(0.06, 0.9, 6);
const spikeMat = new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.9, roughness: 0.2, emissive: 0x201008 });
const hazardMat = new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.85, toneMapped: false, side: THREE.DoubleSide });

export class Spikes implements Transient {
  done = false;
  mesh: THREE.InstancedMesh;
  private t = 0;
  private hitCd = 0;
  private bases: THREE.Vector3[] = [];

  constructor(public center: THREE.Vector3, public radius: number, scene: THREE.Scene) {
    const n = 46;
    this.mesh = new THREE.InstancedMesh(spikeGeo, spikeMat, n);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      this.bases.push(new THREE.Vector3(center.x + Math.cos(a) * r, 0, center.z + Math.sin(a) * r));
    }
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    // cercle d'avertissement orange (zone dangereuse bien visible)
    const blood = new THREE.Mesh(new THREE.RingGeometry(radius * 0.92, radius + 0.08, 40), hazardMat);
    blood.rotation.x = -Math.PI / 2;
    blood.position.set(center.x, 0.006, center.z);
    this.blood = blood;
    scene.add(blood);
  }
  private blood: THREE.Mesh;

  update(dt: number, ctx: TrapCtx) {
    this.t += dt;
    // sortie fulgurante, maintien 3,5 s, rétractation
    const h = this.t < 0.12 ? this.t / 0.12 : this.t < 3.6 ? 1 : Math.max(0, 1 - (this.t - 3.6) * 1.5);
    const m = new THREE.Matrix4();
    this.bases.forEach((b, i) => {
      const s = h * (0.7 + ((i * 37) % 10) / 25);
      m.compose(new THREE.Vector3(b.x, (0.45 * s) - 0.05, b.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(((i % 5) - 2) * 0.06, 0, ((i % 3) - 1) * 0.06)), new THREE.Vector3(1, Math.max(0.001, s), 1));
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    this.hitCd -= dt;
    const d = Math.hypot(ctx.player.x - this.center.x, ctx.player.z - this.center.z);
    if (h > 0.5 && d < this.radius + 0.2 && this.hitCd <= 0) {
      ctx.damage(Math.round((this.t < 0.3 ? 15 : 5) * D.trapMul), "Aïe, des pics !");
      this.hitCd = 0.8;
    }
    if (this.t > 4.4) this.done = true;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.mesh, this.blood);
  }
}

// ───────── Jet de feu ─────────
function fireTex() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,220,1)");
  g.addColorStop(0.25, "rgba(255,180,60,0.9)");
  g.addColorStop(0.6, "rgba(220,60,10,0.45)");
  g.addColorStop(1, "rgba(80,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let fTex: THREE.Texture | null = null;

export class FireJet implements Transient {
  done = false;
  private points: THREE.Points;
  private parts: { p: THREE.Vector3; v: THREE.Vector3; life: number }[] = [];
  private t = 0;
  private hitCd = 0;
  intensity = 1;

  constructor(public origin: THREE.Vector3, public dir: THREE.Vector3, scene: THREE.Scene, public duration = 2.6) {
    fTex ??= fireTex();
    const max = 500;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 3), 3));
    geo.setAttribute("size", new THREE.BufferAttribute(new Float32Array(max), 1));
    const mat = new THREE.PointsMaterial({ map: fTex, size: 0.6, opacity: 0.35, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xff8a40, sizeAttenuation: true });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  update(dt: number, ctx: TrapCtx) {
    this.t += dt;
    const emitting = this.t < this.duration;
    if (emitting)
      for (let i = 0; i < 9; i++) {
        const spread = new THREE.Vector3((Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 0.35, (Math.random() - 0.5) * 0.5);
        this.parts.push({ p: this.origin.clone().add(new THREE.Vector3(0, 1.2, 0)), v: this.dir.clone().multiplyScalar(7 + Math.random() * 3).add(spread.multiplyScalar(4)), life: 0.55 + Math.random() * 0.25 });
      }
    const pos = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    let n = 0;
    this.parts = this.parts.filter((q) => (q.life -= dt) > 0);
    for (const q of this.parts) {
      q.v.y += dt * 2.2;
      q.v.multiplyScalar(1 - dt * 1.5);
      q.p.addScaledVector(q.v, dt);
      if (n < pos.count) pos.setXYZ(n++, q.p.x, q.p.y, q.p.z);
    }
    for (let i = n; i < pos.count; i++) pos.setXYZ(i, 0, -100, 0);
    pos.needsUpdate = true;
    this.intensity = emitting ? 1 : Math.max(0, 1 - (this.t - this.duration) * 2);

    // dégâts : joueur dans le cône de flammes
    const to = new THREE.Vector3(ctx.player.x - this.origin.x, 0, ctx.player.z - this.origin.z);
    const along = to.dot(this.dir);
    const lateral = to.clone().addScaledVector(this.dir, -along).length();
    this.hitCd -= dt;
    if (emitting && along > 0 && along < 5.5 && lateral < 0.5 + along * 0.18 && this.hitCd <= 0) {
      this.hitCd = 0.25;
      ctx.damage(Math.round(4 * D.trapMul), "Tu brûles !");
    }
    if (!emitting && this.parts.length === 0) this.done = true;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.points);
    this.points.geometry.dispose();
  }
}

// ───────── Portail tourbillonnant (téléportation) ─────────
export class Portal implements Transient {
  done = false;
  mesh: THREE.Mesh;
  private t = 0;
  private mat: THREE.ShaderMaterial;

  constructor(pos: THREE.Vector3, rotY: number, scene: THREE.Scene, public life = 2.2) {
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { time: { value: 0 }, open: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `
        varying vec2 vUv; uniform float time, open;
        void main(){
          vec2 c = vUv - 0.5; c.x *= 0.62;
          float r = length(c); float a = atan(c.y, c.x);
          float swirl = sin(a * 6.0 + r * 30.0 - time * 9.0);
          float ring = smoothstep(0.42 * open, 0.0, r);
          vec3 col = mix(vec3(0.5,0.1,1.0), vec3(0.1,0.9,1.0), 0.5 + 0.5 * swirl) * ring * 2.5;
          col += vec3(1.0) * smoothstep(0.08, 0.0, r) * open;
          gl_FragColor = vec4(col, ring * (0.6 + 0.4 * swirl));
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.3), this.mat);
    this.mesh.position.set(pos.x, 1.15, pos.z);
    this.mesh.rotation.y = rotY;
    scene.add(this.mesh);
  }

  update(dt: number) {
    this.t += dt;
    this.mat.uniforms.time.value = this.t;
    this.mat.uniforms.open.value = Math.min(1, this.t * 1.5) * (this.t > this.life ? Math.max(0, 1 - (this.t - this.life) * 3) : 1);
    if (this.t > this.life + 0.4) this.done = true;
  }

  dispose(scene: THREE.Scene) {
    scene.remove(this.mesh);
    this.mat.dispose();
  }
}

// ───────── Rayon laser ─────────
export class Beam implements Transient {
  done = false;
  private mesh: THREE.Mesh;
  private t = 0;
  constructor(a: THREE.Vector3, b: THREE.Vector3, scene: THREE.Scene, color = 0xff1744) {
    const len = a.distanceTo(b);
    const geo = new THREE.CylinderGeometry(0.012, 0.012, len, 6, 1, true);
    geo.translate(0, len / 2, 0);
    geo.rotateX(Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    (this.mesh.material as THREE.MeshBasicMaterial).color.multiplyScalar(6);
    this.mesh.position.copy(a);
    this.mesh.lookAt(b);
    scene.add(this.mesh);
  }
  update(dt: number) {
    this.t += dt;
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - this.t / 0.15);
    this.mesh.scale.set(1 + this.t * 8, 1 + this.t * 8, 1);
    if (this.t > 0.15) this.done = true;
  }
  dispose(scene: THREE.Scene) {
    scene.remove(this.mesh);
    this.mesh.geometry.dispose();
  }
}

// ───────── Particules (étincelles, débris, soin) ─────────
export class Burst implements Transient {
  done = false;
  private points: THREE.Points;
  private v: THREE.Vector3[] = [];
  private t = 0;
  constructor(pos: THREE.Vector3, scene: THREE.Scene, opts: { count: number; color: number; speed: number; size: number; life: number; gravity: number; additive?: boolean }) {
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(opts.count * 3);
    for (let i = 0; i < opts.count; i++) {
      arr.set([pos.x, pos.y, pos.z], i * 3);
      this.v.push(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.2, Math.random() - 0.5).normalize().multiplyScalar(opts.speed * (0.3 + Math.random())));
    }
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: opts.color, size: opts.size, transparent: true, depthWrite: false, blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending }),
    );
    this.points.frustumCulled = false;
    this.opts = opts;
    scene.add(this.points);
  }
  private opts: { life: number; gravity: number };
  update(dt: number) {
    this.t += dt;
    const p = this.points.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < this.v.length; i++) {
      this.v[i].y -= this.opts.gravity * dt;
      let y = p.getY(i) + this.v[i].y * dt;
      if (y < 0.02) {
        y = 0.02;
        this.v[i].multiplyScalar(0.4);
        this.v[i].y = Math.abs(this.v[i].y) * 0.3;
      }
      p.setXYZ(i, p.getX(i) + this.v[i].x * dt, y, p.getZ(i) + this.v[i].z * dt);
    }
    p.needsUpdate = true;
    (this.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - this.t / this.opts.life);
    if (this.t > this.opts.life) this.done = true;
  }
  dispose(scene: THREE.Scene) {
    scene.remove(this.points);
    this.points.geometry.dispose();
  }
}
