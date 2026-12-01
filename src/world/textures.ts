import * as THREE from 'three';
import { Rng } from '../scenario/random';

// Surface textures painted in code on small canvases (no image files needed, works offline).
// Each uses a fixed seed so it looks the same every time.

type Painter = (ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng) => void;

function paint(w: number, h: number, seed: number, painter: Painter): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  painter(ctx, w, h, new Rng(seed));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

// Sprinkle random light/dark pixels over the canvas so surfaces are not flat.
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng, strength: number): void {
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng.next() - 0.5) * strength;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

// Soft random blotches (dirt, stains, rust).
function blotches(ctx: CanvasRenderingContext2D, w: number, h: number, rng: Rng, count: number, color: string): void {
  for (let i = 0; i < count; i++) {
    const x = rng.range(0, w);
    const y = rng.range(0, h);
    const r = rng.range(4, w / 6);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

const cache = new Map<string, THREE.Texture>();
function cached(key: string, make: () => THREE.Texture): THREE.Texture {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key)!;
}

// Woven burlap of a sandbag.
export const sandbagTexture = () => cached('sandbag', () => paint(128, 128, 1, (ctx, w, h, rng) => {
  ctx.fillStyle = '#a8916a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(60, 45, 25, 0.25)';
  for (let i = 0; i < w; i += 3) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
  }
  blotches(ctx, w, h, rng, 6, 'rgba(70, 55, 35, 0.35)');
  grain(ctx, w, h, rng, 30);
}));

// HESCO barrier: beige fabric liner behind a square steel wire mesh.
export const hescoTexture = () => cached('hesco', () => paint(256, 256, 2, (ctx, w, h, rng) => {
  ctx.fillStyle = '#b3a37f';
  ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 10, 'rgba(110, 90, 60, 0.3)');
  grain(ctx, w, h, rng, 22);
  ctx.strokeStyle = '#5f625c';
  ctx.lineWidth = 3;
  for (let i = 0; i <= w; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke();
  }
  // Vertical coil joints at the edges.
  ctx.lineWidth = 2;
  for (const x of [3, w - 3]) {
    for (let y = 0; y < h; y += 8) {
      ctx.beginPath(); ctx.ellipse(x, y + 4, 3, 4, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }
}));

// Packed earth / gravel, used on top of barriers and as compound ground.
export const dirtTexture = () => cached('dirt', () => paint(256, 256, 3, (ctx, w, h, rng) => {
  ctx.fillStyle = '#7a6a50';
  ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 25, 'rgba(60, 48, 34, 0.18)');
  blotches(ctx, w, h, rng, 15, 'rgba(150, 135, 105, 0.18)');
  for (let i = 0; i < 400; i++) { // pebbles
    ctx.fillStyle = rng.pick(['#5d5446', '#9a8d74', '#6f6655', '#a89c86']);
    ctx.beginPath();
    ctx.arc(rng.range(0, w), rng.range(0, h), rng.range(0.6, 2.2), 0, Math.PI * 2);
    ctx.fill();
  }
  grain(ctx, w, h, rng, 26);
}));

// Weathered timber planks with grain.
export const woodTexture = () => cached('wood', () => paint(128, 256, 4, (ctx, w, h, rng) => {
  ctx.fillStyle = '#6b5236';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = `rgba(${rng.pick(['40,28,16', '120,95,65'])}, ${rng.range(0.15, 0.4)})`;
    ctx.lineWidth = rng.range(0.5, 2);
    const x = rng.range(0, w);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + rng.range(-6, 6), h / 3, x + rng.range(-6, 6), (2 * h) / 3, x + rng.range(-4, 4), h);
    ctx.stroke();
  }
  grain(ctx, w, h, rng, 18);
}));

// Corrugated metal sheet: ridges as light/dark stripes, with rust.
export const corrugatedTexture = () => cached('corrugated', () => paint(128, 128, 5, (ctx, w, h, rng) => {
  for (let x = 0; x < w; x++) {
    const v = 0.5 + 0.5 * Math.sin((x / w) * Math.PI * 2 * 8);
    const c = Math.round(80 + v * 45);
    ctx.fillStyle = `rgb(${c - 6}, ${c}, ${c - 18})`;
    ctx.fillRect(x, 0, 1, h);
  }
  blotches(ctx, w, h, rng, 12, 'rgba(120, 60, 25, 0.45)');
  grain(ctx, w, h, rng, 16);
}));

// Camouflage netting: leaf-like patches with holes (transparent parts).
export const camoNetTexture = () => cached('camonet', () => paint(256, 256, 6, (ctx, w, h, rng) => {
  ctx.clearRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = rng.pick(['#4b5a2e', '#3a4626', '#6b6a3e', '#5a4c32', '#2f3a20']);
    ctx.save();
    ctx.translate(rng.range(0, w), rng.range(0, h));
    ctx.rotate(rng.range(0, Math.PI));
    ctx.beginPath();
    ctx.ellipse(0, 0, rng.range(4, 11), rng.range(2, 5), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Net cords.
  ctx.strokeStyle = 'rgba(40, 40, 30, 0.8)';
  ctx.lineWidth = 1;
  for (let i = -w; i < w * 2; i += 12) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i - h, h); ctx.stroke();
  }
}));

// Olive canvas for the tent.
export const canvasClothTexture = () => cached('canvas', () => paint(128, 128, 7, (ctx, w, h, rng) => {
  ctx.fillStyle = '#6a7449';
  ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, rng, 8, 'rgba(35, 40, 22, 0.35)');
  grain(ctx, w, h, rng, 18);
}));

// Olive ammo crate with stencilled markings.
export const crateTexture = () => cached('crate', () => paint(128, 128, 8, (ctx, w, h, rng) => {
  ctx.fillStyle = '#4c5427';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#353b1a';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = 'rgba(230, 225, 200, 0.75)';
  ctx.font = 'bold 18px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('7.62 MM', w / 2, h / 2 - 4);
  ctx.font = '11px monospace';
  ctx.fillText('LOT 26-114', w / 2, h / 2 + 16);
  grain(ctx, w, h, rng, 20);
}));

// Indian national flag (tricolour with the 24-spoke Ashoka Chakra).
export const flagTexture = () => cached('flag', () => paint(300, 200, 9, (ctx, w, h) => {
  ctx.fillStyle = '#FF9933'; ctx.fillRect(0, 0, w, h / 3);
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, h / 3, w, h / 3);
  ctx.fillStyle = '#138808'; ctx.fillRect(0, (2 * h) / 3, w, h / 3);
  const cx = w / 2, cy = h / 2, r = h / 6 - 3;
  ctx.strokeStyle = '#000080';
  ctx.fillStyle = '#000080';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.stroke();
  }
}));

// Radar antenna face: grid of small radiating elements.
export const radarPanelTexture = () => cached('radarpanel', () => paint(128, 64, 10, (ctx, w, h) => {
  ctx.fillStyle = '#c9ccc4';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#9a9e95';
  for (let x = 4; x < w; x += 8) for (let y = 4; y < h; y += 8) ctx.fillRect(x, y, 4, 4);
  ctx.strokeStyle = '#7d8178';
  ctx.lineWidth = 3;
  ctx.strokeRect(1, 1, w - 2, h - 2);
}));

// Three-colour disruptive camouflage paint for military vehicles.
export const camoPaintTexture = () => cached('camopaint', () => paint(256, 256, 11, (ctx, w, h, rng) => {
  ctx.fillStyle = '#6a7449';
  ctx.fillRect(0, 0, w, h);
  // Large irregular patches: drawn 3x (shifted) so the pattern repeats without seams.
  const patch = (color: string, count: number) => {
    ctx.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const cx = rng.range(0, w);
      const cy = rng.range(0, h);
      const r = rng.range(14, 38);
      const points = Array.from({ length: 9 }, (_, k) => {
        const a = (k / 9) * Math.PI * 2;
        const rr = r * rng.range(0.55, 1.25);
        return [Math.cos(a) * rr * 1.5, Math.sin(a) * rr] as const;
      });
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
        ctx.beginPath();
        points.forEach(([px, py], k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, cx + ox + px, cy + oy + py));
        ctx.fill();
      }
    }
  };
  patch('#8a8258', 14); // sand
  patch('#3a4229', 12); // dark green
  blotches(ctx, w, h, rng, 30, 'rgba(70, 60, 40, 0.18)'); // dust and dirt
  grain(ctx, w, h, rng, 14);
}));
