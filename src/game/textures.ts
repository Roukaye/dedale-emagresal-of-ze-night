// 🎨 Textures 100 % procédurales (canvas) : béton taché, carrelage sale, bois, métal rouillé.
// Aucun fichier à télécharger → chargement instantané, aucun problème de droits.
import * as THREE from "three";

type Ctx = CanvasRenderingContext2D;

function makeCanvas(size: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return [c, c.getContext("2d")!];
}

/** Petit bruit pseudo-aléatoire déterministe (même rendu à chaque partie). */
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function grain(ctx: Ctx, size: number, strength: number, r: () => number) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * strength;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

function blotches(ctx: Ctx, size: number, count: number, color: string, maxR: number, r: () => number) {
  for (let i = 0; i < count; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = maxR * (0.3 + r());
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

function finish(c: HTMLCanvasElement, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Béton verdâtre, coulures, fissures, crasse en bas. */
export function concreteTexture(seed = 7) {
  const S = 512;
  const [c, ctx] = makeCanvas(S);
  const r = rng(seed);
  ctx.fillStyle = "#83877c";
  ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, 40, "rgba(40,45,38,0.35)", 90, r);
  blotches(ctx, S, 25, "rgba(110,105,90,0.25)", 70, r);
  // coulures verticales
  for (let i = 0; i < 26; i++) {
    const x = r() * S;
    const len = 80 + r() * 300;
    const g = ctx.createLinearGradient(0, 0, 0, len);
    g.addColorStop(0, "rgba(30,25,20,0.45)");
    g.addColorStop(1, "rgba(30,25,20,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, r() * 60, 2 + r() * 6, len);
  }
  // fissures
  ctx.strokeStyle = "rgba(20,20,18,0.55)";
  for (let i = 0; i < 7; i++) {
    let x = r() * S;
    let y = r() * S;
    ctx.lineWidth = 1 + r() * 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 12; k++) {
      x += (r() - 0.5) * 30;
      y += r() * 25;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // crasse au pied du mur (le bas de la texture = le bas du mur)
  const dirt = ctx.createLinearGradient(0, S * 0.75, 0, S);
  dirt.addColorStop(0, "rgba(25,20,15,0)");
  dirt.addColorStop(1, "rgba(25,20,15,0.7)");
  ctx.fillStyle = dirt;
  ctx.fillRect(0, S * 0.75, S, S * 0.25);
  grain(ctx, S, 38, r);
  return finish(c);
}

/** Variante fissurée + traces rouges : les murs destructibles (indice… pas toujours fiable). */
export function crackedTexture() {
  const S = 512;
  const [c, ctx] = makeCanvas(S);
  const base = concreteTexture(11).image as HTMLCanvasElement;
  ctx.drawImage(base, 0, 0);
  const r = rng(99);
  ctx.strokeStyle = "rgba(10,8,6,0.85)";
  for (let i = 0; i < 5; i++) {
    let x = S / 2 + (r() - 0.5) * 80;
    let y = S / 2 + (r() - 0.5) * 80;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const a = r() * Math.PI * 2;
    for (let k = 0; k < 14; k++) {
      x += Math.cos(a + (r() - 0.5)) * 18;
      y += Math.sin(a + (r() - 0.5)) * 18;
      ctx.lineTo(x, y);
      ctx.lineWidth *= 0.9;
    }
    ctx.stroke();
  }
  blotches(ctx, S, 6, "rgba(90,10,10,0.35)", 60, r);
  return finish(c);
}

/** Carrelage sale avec joints. */
export function floorTexture() {
  const S = 512;
  const [c, ctx] = makeCanvas(S);
  const r = rng(3);
  const n = 4;
  const t = S / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = 96 + r() * 26;
      ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
      ctx.fillRect(x * t, y * t, t, t);
    }
  ctx.strokeStyle = "rgba(15,12,10,0.9)";
  ctx.lineWidth = 6;
  for (let i = 0; i <= n; i++) {
    ctx.beginPath();
    ctx.moveTo(i * t, 0);
    ctx.lineTo(i * t, S);
    ctx.moveTo(0, i * t);
    ctx.lineTo(S, i * t);
    ctx.stroke();
  }
  blotches(ctx, S, 30, "rgba(20,15,10,0.45)", 80, r);
  blotches(ctx, S, 5, "rgba(40,30,20,0.3)", 50, r);
  grain(ctx, S, 30, r);
  return finish(c);
}

export function ceilingTexture() {
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  const r = rng(5);
  ctx.fillStyle = "#45464a";
  ctx.fillRect(0, 0, S, S);
  ctx.strokeStyle = "rgba(0,0,0,0.6)";
  ctx.lineWidth = 4;
  ctx.strokeRect(0, 0, S, S);
  blotches(ctx, S, 14, "rgba(60,50,30,0.4)", 50, r); // infiltrations
  grain(ctx, S, 25, r);
  return finish(c);
}

/** Bois peint écaillé (teinte de la porte). */
export function woodTexture(tint: string, seed = 1) {
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  const r = rng(seed + 17);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const y = r() * S;
    ctx.strokeStyle = `rgba(0,0,0,${0.06 + r() * 0.12})`;
    ctx.lineWidth = 1 + r() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 10, S * 0.6, y + (r() - 0.5) * 10, S, y);
    ctx.stroke();
  }
  // peinture écaillée → bois brut
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(90,65,40,${0.4 + r() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(r() * S, r() * S, 4 + r() * 14, 2 + r() * 6, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  grain(ctx, S, 26, r);
  return finish(c);
}

/** Métal rouillé, coulures orange. */
export function metalTexture(tint: string, seed = 1) {
  const S = 256;
  const [c, ctx] = makeCanvas(S);
  const r = rng(seed + 31);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, 18, "rgba(120,60,20,0.45)", 40, r);
  for (let i = 0; i < 14; i++) {
    const x = r() * S;
    const g = ctx.createLinearGradient(0, 0, 0, S);
    g.addColorStop(0, "rgba(130,60,20,0.5)");
    g.addColorStop(1, "rgba(130,60,20,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, r() * S * 0.4, 2 + r() * 3, S * 0.6);
  }
  grain(ctx, S, 30, r);
  return finish(c);
}
