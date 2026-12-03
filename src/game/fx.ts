// 🎬 Post-processing cinéma : bloom, grain de pellicule, vignette, aberration chromatique,
// flash rouge (dégâts), pulsation rouge (fin du temps), flash vert (soin), désaturation (mort).
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

const CinematicShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    time: { value: 0 },
    damage: { value: 0 },
    heal: { value: 0 },
    flash: { value: 0 },
    lowTime: { value: 0 },
    hp: { value: 1 },
    desat: { value: 0 },
    chroma: { value: 0.0015 },
    warp: { value: 0 },
    shieldHit: { value: 0 },
    tint: { value: new THREE.Color(1, 1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time, damage, heal, flash, lowTime, hp, desat, chroma, warp, shieldHit;
    uniform vec3 tint;
    varying vec2 vUv;
    float rand(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      // distorsion (portail / téléportation)
      float r = length(c);
      if (warp > 0.0) {
        float a = warp * 3.0 * (1.0 - r);
        uv = 0.5 + mat2(cos(a), -sin(a), sin(a), cos(a)) * c * (1.0 - warp * 0.3);
      }
      float ca = chroma + damage * 0.01 + warp * 0.02;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c * ca).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - c * ca).b;
      col *= tint;

      // désaturation (mort) + légère teinte froide "film"
      float l = dot(col, vec3(0.299,0.587,0.114));
      col = mix(col, vec3(l), desat);
      col = mix(col, col * vec3(0.92,1.0,1.06), 0.35);

      // vignette (plus forte quand la vie baisse)
      float vig = smoothstep(0.95, 0.3 - (1.0 - hp) * 0.15, r);
      col *= mix(0.45, 1.0, vig);

      // rouge : dégâts + fin du temps (pulsation)
      float pulse = lowTime * (0.5 + 0.5 * sin(time * 6.0));
      float edge = smoothstep(0.2, 0.75, r);
      col = mix(col, vec3(0.75,0.12,0.05), clamp(damage * 0.35 * (0.3 + edge), 0.0, 0.5));
      col += vec3(0.1, 0.45, 1.0) * shieldHit * edge * 0.8;
      col = mix(col, vec3(0.5,0.0,0.02), clamp(pulse * edge * 0.75 + lowTime * 0.08, 0.0, 0.8));
      col += vec3(0.0, 0.35, 0.12) * heal * edge;
      col += vec3(1.0) * flash;

      // grain de pellicule + scanline très subtile
      float g = rand(uv * vec2(1920.0,1080.0) + fract(time * 13.0)) - 0.5;
      col += g * 0.035;
      col *= 0.97 + 0.03 * sin(uv.y * 900.0 + time * 10.0);
      // flicker de projection
      col *= 0.985 + 0.015 * rand(vec2(time, 1.0));
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};

export class FX {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  cine: ShaderPass;
  u: typeof CinematicShader.uniforms;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, vmScene: THREE.Scene, vmCam: THREE.Camera, w: number, h: number) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    const vm = new RenderPass(vmScene, vmCam);
    vm.clear = false;
    vm.clearDepth = true;
    this.composer.addPass(vm);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.85, 0.55, 0.62);
    this.composer.addPass(this.bloom);
    this.cine = new ShaderPass(CinematicShader);
    this.composer.addPass(this.cine);
    this.composer.addPass(new OutputPass());
    this.u = this.cine.uniforms as unknown as typeof CinematicShader.uniforms;
  }

  setSize(w: number, h: number) {
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w, h);
  }

  render(dt: number) {
    this.u.time.value += dt;
    this.u.damage.value = Math.max(0, this.u.damage.value - dt * 1.6);
    this.u.heal.value = Math.max(0, this.u.heal.value - dt * 1.2);
    this.u.flash.value = Math.max(0, this.u.flash.value - dt * 2.5);
    this.u.shieldHit.value = Math.max(0, this.u.shieldHit.value - dt * 2);
    this.composer.render(dt);
  }
}
