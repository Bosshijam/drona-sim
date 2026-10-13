import * as THREE from 'three';
import { Threat, RfBand, RfEmitter } from '../threats';
import { fitCanvas, bearingOf, formatBearing, randomNormal } from './util';

const SENSITIVITY_DBM = -95; // weakest signal the detector can hear
const FLOOR_DBM = -105; // bottom of the spectrum display
const TOP_DBM = -40; // top of the spectrum display
const BEARING_ERROR_DEG = 10; // direction finding is never exact

const BANDS: { band: RfBand; label: string }[] = [
  { band: 433, label: '433 MHz' },
  { band: 915, label: '915 MHz' },
  { band: 2400, label: '2.4 GHz' },
  { band: 5800, label: '5.8 GHz' },
];

// A signal the detector can currently hear.
interface Detection {
  emitter: RfEmitter;
  dbm: number; // received signal strength
  bearing: number; // measured direction (radians), includes error
  centre: number; // where in the band it sits (0..1), for drawing
}

// Per-threat random values that stay fixed, so each signal has a stable bearing
// error and frequency position (instead of jumping around every frame).
interface Quirks {
  bearingError: number;
  centres: number[];
}

// RF detector: listens for drone radio links on the common bands.
// Shows a spectrum (signal peaks per band) and a list of signals with
// strength and approximate direction. It cannot hear radio-silent targets.
export class RfDetector {
  private detections: Detection[] = [];
  private quirks = new WeakMap<Threat, Quirks>();
  private listTimer = 0;

  constructor(private canvas: HTMLCanvasElement, private list: HTMLElement) {}

  // Directions of all heard signals (for the orange lines on the radar).
  get bearings(): number[] {
    return this.detections.map((d) => d.bearing);
  }

  update(dt: number, threats: Threat[]): void {
    this.detections = [];
    for (const threat of threats) {
      const emitters = threat.rfEmitters();
      if (emitters.length === 0) continue;
      const q = this.quirksFor(threat, emitters.length);
      const distKm = Math.max(Math.hypot(threat.position.x, threat.position.y, threat.position.z), 10) / 1000;

      emitters.forEach((emitter, i) => {
        const dbm = emitter.powerDbm - freeSpaceLoss(distKm, emitter.band) + randomNormal() * 1.5;
        if (dbm < SENSITIVITY_DBM) return; // too weak to hear
        const jitter = THREE.MathUtils.degToRad(randomNormal() * 1.5);
        this.detections.push({
          emitter,
          dbm,
          bearing: bearingOf(threat.position) + q.bearingError + jitter,
          centre: q.centres[i],
        });
      });
    }

    this.drawSpectrum();

    // Update the text list 4 times a second so it is readable.
    this.listTimer += dt;
    if (this.listTimer >= 0.25) {
      this.listTimer = 0;
      this.renderList();
    }
  }

  private quirksFor(threat: Threat, emitterCount: number): Quirks {
    let q = this.quirks.get(threat);
    if (!q) {
      q = {
        bearingError: THREE.MathUtils.degToRad(THREE.MathUtils.randFloatSpread(2 * BEARING_ERROR_DEG)),
        centres: Array.from({ length: emitterCount }, () => THREE.MathUtils.randFloat(0.2, 0.8)),
      };
      this.quirks.set(threat, q);
    }
    return q;
  }

  // Spectrum analyser: one small graph per band, signal strength going up.
  private drawSpectrum(): void {
    const { ctx, w, h } = fitCanvas(this.canvas);
    ctx.clearRect(0, 0, w, h);
    const gap = 6;
    const labelH = 14;
    const bandW = (w - gap * (BANDS.length - 1)) / BANDS.length;
    const plotH = h - labelH;
    const yOf = (dbm: number) => plotH * (1 - (dbm - FLOOR_DBM) / (TOP_DBM - FLOOR_DBM));

    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'center';

    BANDS.forEach(({ band, label }, i) => {
      const x0 = i * (bandW + gap);
      const inBand = this.detections.filter((d) => d.emitter.band === band);

      ctx.fillStyle = '#03140c';
      ctx.fillRect(x0, 0, bandW, plotH);

      // Detection threshold (dashed line).
      ctx.strokeStyle = 'rgba(255, 170, 60, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x0, yOf(SENSITIVITY_DBM));
      ctx.lineTo(x0 + bandW, yOf(SENSITIVITY_DBM));
      ctx.stroke();
      ctx.setLineDash([]);

      // Trace: random noise floor, with a bump for every signal in this band.
      ctx.beginPath();
      ctx.moveTo(x0, plotH);
      const points = 48;
      for (let k = 0; k <= points; k++) {
        const f = k / points; // position across the band, 0..1
        let level = -101 + Math.random() * 4; // noise
        for (const d of inBand) {
          const width = d.emitter.link === 'VIDEO' ? 0.1 : 0.04; // video signals are wide
          const peak = d.dbm - 4.34 * ((f - d.centre) / width) ** 2; // bell-shaped bump (in dB)
          level = Math.max(level, peak);
        }
        ctx.lineTo(x0 + f * bandW, yOf(Math.min(level, TOP_DBM)));
      }
      ctx.lineTo(x0 + bandW, plotH);
      ctx.closePath();
      ctx.fillStyle = inBand.length ? 'rgba(255, 190, 90, 0.55)' : 'rgba(0, 255, 140, 0.3)';
      ctx.fill();

      ctx.fillStyle = 'rgba(141, 255, 190, 0.7)';
      ctx.fillText(label, x0 + bandW / 2, h - 3);
    });
    ctx.textAlign = 'left';
  }

  private renderList(): void {
    if (this.detections.length === 0) {
      this.list.innerHTML = '<div class="rf-empty">No signals above threshold</div>';
      return;
    }
    this.list.innerHTML = [...this.detections]
      .sort((a, b) => b.dbm - a.dbm)
      .map((d) => {
        const band = BANDS.find((b) => b.band === d.emitter.band)!.label;
        return `<div class="rf-row"><span>${band}</span><span>${d.emitter.link}</span>`
          + `<span>${d.dbm.toFixed(0)} dBm</span><span>BRG ${formatBearing(d.bearing)}</span></div>`;
      })
      .join('');
  }
}

// How much a radio signal weakens over distance in open air (standard formula, in dB).
function freeSpaceLoss(distKm: number, mhz: number): number {
  return 20 * Math.log10(distKm) + 20 * Math.log10(mhz) + 32.44;
}
