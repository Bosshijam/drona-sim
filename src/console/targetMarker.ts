import * as THREE from 'three';
import { Threat, THREAT_LABELS } from '../threats';
import { toScreen } from './picker';
import { rangeFromPost } from './util';

const PADDING_PX = 10;
const MIN_SIZE_PX = 26;

// Draws a bracket box around the selected target in the camera view, with a label.
// It is a plain HTML element moved around on top of the 3D canvas.
export class TargetMarker {
  private box: HTMLDivElement;
  private label: HTMLDivElement;
  onScreen = false; // false when the target is outside the camera view

  constructor(private view: HTMLElement) {
    this.box = document.createElement('div');
    this.box.className = 'target-marker';
    this.label = document.createElement('div');
    this.label.className = 'target-label';
    this.box.append(this.label);
    view.append(this.box);
  }

  update(threat: Threat | null, camera: THREE.PerspectiveCamera): void {
    this.onScreen = false;
    if (!threat) {
      this.box.hidden = true;
      return;
    }

    // Find the screen area covered by the target (all members for a swarm/flock).
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of threat.radarReturns()) {
      const s = toScreen(p, camera, this.view);
      if (!s) continue;
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
    }
    const w = this.view.clientWidth;
    const h = this.view.clientHeight;
    this.onScreen = minX <= w && maxX >= 0 && minY <= h && maxY >= 0;
    this.box.hidden = !this.onScreen;
    if (!this.onScreen) return;

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const bw = Math.max(maxX - minX + PADDING_PX * 2, MIN_SIZE_PX);
    const bh = Math.max(maxY - minY + PADDING_PX * 2, MIN_SIZE_PX);
    this.box.style.transform = `translate(${cx - bw / 2}px, ${cy - bh / 2}px)`;
    this.box.style.width = `${bw}px`;
    this.box.style.height = `${bh}px`;

    const cls = threat.classifiedAs ? THREAT_LABELS[threat.classifiedAs] : 'UNKNOWN';
    this.label.textContent = `${threat.id} · ${cls} · ${rangeFromPost(threat.position).toFixed(0)} m`;
    this.box.classList.toggle('classified', threat.classifiedAs !== null);
  }
}
