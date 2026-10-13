import * as THREE from 'three';
import { Threat } from '../threats';
import { fitCanvas, bearingOf } from './util';

const TAU = Math.PI * 2;
const MAX_RANGE = 1500; // metres shown on the scope
const SWEEP_PERIOD = 2.5; // seconds for one full turn of the radar
const BLIP_LIFETIME = SWEEP_PERIOD * 3; // old blips fade, leaving a short trail

interface Blip {
  x: number;
  z: number;
  age: number; // seconds since the sweep painted it
  threat: Threat; // which contact this blip belongs to (used for clicking)
}

// 2D radar scope (PPI = "plan position indicator").
// Top of the scope = the direction the post faces. The post is in the centre.
// Like a real radar, a target only appears when the rotating sweep passes over it,
// and the radar cannot tell a bird from a drone: every target is the same green dot.
export class RadarScope {
  private sweep = 0; // current sweep angle (radians, clockwise from straight ahead)
  private blips: Blip[] = [];
  private camDir = new THREE.Vector3();
  // Scope geometry from the last draw, needed to turn a mouse click into a blip.
  private cx = 0;
  private cy = 0;
  private scale = 1;

  constructor(private canvas: HTMLCanvasElement) {}

  // rfBearings: directions (radians) the RF detector hears signals from; drawn as orange lines.
  update(
    dt: number, threats: Threat[], camera: THREE.PerspectiveCamera, rfBearings: number[], selected: Threat | null,
  ): void {
    const prev = this.sweep;
    this.sweep = (this.sweep + (dt / SWEEP_PERIOD) * TAU) % TAU;

    // Age old blips and drop the faded ones.
    for (const b of this.blips) b.age += dt;
    this.blips = this.blips.filter((b) => b.age < BLIP_LIFETIME);

    // Paint a new blip for every target the sweep passed over this frame.
    for (const threat of threats) {
      for (const p of threat.radarReturns()) {
        if (Math.hypot(p.x, p.z) > MAX_RANGE) continue;
        if (sweptOver(bearingOf(p), prev, this.sweep)) this.blips.push({ x: p.x, z: p.z, age: 0, threat });
      }
    }

    this.draw(camera, rfBearings, selected);
  }

  // Which contact did the trainee click on? Uses the dots on screen (not the true
  // positions), so you can only pick what the radar has actually shown you.
  pick(clientX: number, clientY: number): Threat | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let best: Threat | null = null;
    let bestDist = 12; // pixels
    for (const b of this.blips) {
      if (b.threat.done) continue;
      const d = Math.hypot(this.cx + b.x * this.scale - x, this.cy + b.z * this.scale - y);
      if (d < bestDist) {
        bestDist = d;
        best = b.threat;
      }
    }
    return best;
  }

  private draw(camera: THREE.PerspectiveCamera, rfBearings: number[], selected: Threat | null): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) / 2 - 18; // scope radius in pixels
    const scale = R / MAX_RANGE; // pixels per metre
    this.cx = cx;
    this.cy = cy;
    this.scale = scale;
    // Canvas angles start at "3 o'clock"; our bearings start at "12 o'clock".
    const toCanvasAngle = (bearing: number) => bearing - Math.PI / 2;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#03140c';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.fill();

    // Camera field of view: shows which part of the sky the camera view is showing.
    camera.getWorldDirection(this.camDir);
    const camBearing = bearingOf(this.camDir);
    const halfFov = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, toCanvasAngle(camBearing - halfFov), toCanvasAngle(camBearing + halfFov));
    ctx.closePath();
    ctx.fill();

    // Range rings and labels.
    ctx.strokeStyle = 'rgba(0, 255, 140, 0.22)';
    ctx.fillStyle = 'rgba(141, 255, 190, 0.55)';
    ctx.font = '10px ui-monospace, monospace';
    ctx.lineWidth = 1;
    for (const r of [500, 1000, 1500]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, TAU);
      ctx.stroke();
      ctx.fillText(`${r / 1000} km`, cx + 3, cy - r * scale + 11);
    }

    // Bearing lines every 30°, with labels at the four main directions.
    for (let deg = 0; deg < 360; deg += 30) {
      const a = toCanvasAngle(THREE.MathUtils.degToRad(deg));
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.stroke();
      if (deg % 90 === 0) {
        const label = String(deg).padStart(3, '0');
        const lx = cx + Math.cos(a) * (R + 10);
        const ly = cy + Math.sin(a) * (R + 10);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, lx, ly);
      }
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    // RF direction lines (orange): where the RF detector hears a radio signal from.
    ctx.strokeStyle = 'rgba(255, 170, 60, 0.6)';
    ctx.setLineDash([4, 4]);
    for (const b of rfBearings) {
      const a = toCanvasAngle(b);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Sweep: a bright line with a fading "afterglow" wedge behind it.
    const steps = 24;
    const trail = 0.6; // radians of afterglow
    for (let i = 0; i < steps; i++) {
      const a1 = toCanvasAngle(this.sweep - (i / steps) * trail);
      const a0 = toCanvasAngle(this.sweep - ((i + 1) / steps) * trail);
      ctx.fillStyle = `rgba(0, 255, 140, ${0.18 * (1 - i / steps)})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    const sa = toCanvasAngle(this.sweep);
    ctx.strokeStyle = 'rgba(120, 255, 180, 0.9)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(sa) * R, cy + Math.sin(sa) * R);
    ctx.stroke();

    // Blips: bright when fresh, fading with age.
    for (const b of this.blips) {
      const fade = 1 - b.age / BLIP_LIFETIME;
      ctx.fillStyle = `rgba(160, 255, 200, ${fade})`;
      ctx.beginPath();
      ctx.arc(cx + b.x * scale, cy + b.z * scale, 1.5 + 1.5 * fade, 0, TAU);
      ctx.fill();
    }

    // Selection ring around the selected contact's dots from the latest sweep.
    const recent = selected ? this.blips.filter((b) => b.threat === selected && b.age < SWEEP_PERIOD) : [];
    if (recent.length > 0) {
      const mx = recent.reduce((s, b) => s + b.x, 0) / recent.length;
      const mz = recent.reduce((s, b) => s + b.z, 0) / recent.length;
      const spread = Math.max(...recent.map((b) => Math.hypot(b.x - mx, b.z - mz))) * scale;
      ctx.strokeStyle = '#ffe14d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx + mx * scale, cy + mz * scale, spread + 7, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 1;
    }

    // The defence post in the centre.
    ctx.fillStyle = '#8dffbe';
    ctx.fillRect(cx - 3, cy - 3, 6, 6);

    // Outer rim.
    ctx.strokeStyle = 'rgba(0, 255, 140, 0.5)';
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TAU);
    ctx.stroke();
  }
}

// Did the sweep pass over `angle` while moving from `from` to `to` this frame?
function sweptOver(angle: number, from: number, to: number): boolean {
  return to >= from ? angle > from && angle <= to : angle > from || angle <= to; // second case: wrapped past 360°
}
