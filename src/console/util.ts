import * as THREE from 'three';

// Make a 2D canvas sharp on high-resolution screens and match its on-screen size.
// Returns the drawing context plus the size in CSS pixels.
export function fitCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } {
  const dpr = Math.min(window.devicePixelRatio, 2);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

const TAU = Math.PI * 2;

// Bearing from the post to a point, in radians, clockwise.
// 0 = straight ahead (the -Z direction the post faces), π/2 = right.
export function bearingOf(p: { x: number; z: number }): number {
  return (Math.atan2(p.x, -p.z) + TAU) % TAU;
}

// Bearing in whole degrees as a 3-digit string, military style: 007, 090, 270.
export function formatBearing(radians: number): string {
  const deg = Math.round(THREE.MathUtils.radToDeg(((radians % TAU) + TAU) % TAU)) % 360;
  return String(deg).padStart(3, '0');
}

// Straight-line distance from the defence post (at the origin) to a point, in metres.
export function rangeFromPost(p: THREE.Vector3): number {
  return p.length();
}

// Random number with a bell-curve spread (mean 0, standard deviation 1).
// Used for realistic sensor noise.
export function randomNormal(): number {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(TAU * Math.random());
}
