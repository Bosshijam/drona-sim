import { Threat, ThreatKind, THREAT_LABELS } from '../threats';
import { terrainHeight } from '../world/terrain';
import { bearingOf, formatBearing, rangeFromPost } from './util';

const KINDS: ThreatKind[] = ['fpv', 'loiter', 'quad', 'swarm', 'bird'];

// TEST MODE: show right/wrong straight after classifying. Real scoring comes in Feature 5.
const SHOW_ANSWER = true;

// Console panel for the selected target: live readout + buttons to classify it.
export class ClassifyPanel {
  selected: Threat | null = null;
  private empty: HTMLElement;
  private info: HTMLElement;
  private readout: HTMLElement;
  private feedback: HTMLElement;
  private buttons: HTMLButtonElement[] = [];
  private timer = 0;

  constructor(root: HTMLElement) {
    this.empty = root.querySelector('.tgt-none')!;
    this.info = root.querySelector('.tgt-info')!;
    this.readout = root.querySelector('.tgt-readout')!;
    this.feedback = root.querySelector('.tgt-feedback')!;

    // One button per threat type.
    const buttonRow = root.querySelector('.class-buttons')!;
    for (const kind of KINDS) {
      const b = document.createElement('button');
      b.textContent = THREAT_LABELS[kind];
      b.addEventListener('click', () => this.classify(kind));
      buttonRow.append(b);
      this.buttons.push(b);
    }
    this.render(false);
  }

  select(threat: Threat | null): void {
    this.selected = threat;
    this.render(false);
  }

  private classify(kind: ThreatKind): void {
    if (!this.selected) return;
    this.selected.classifiedAs = kind;
    this.render(false);
  }

  // Called every frame. offScreen = the target is outside the camera view.
  update(dt: number, offScreen: boolean): void {
    if (this.selected?.done) this.select(null); // it crashed or left
    this.timer += dt;
    if (this.timer >= 0.2) {
      this.timer = 0;
      this.render(offScreen);
    }
  }

  private render(offScreen: boolean): void {
    const t = this.selected;
    this.empty.hidden = t !== null;
    this.info.hidden = t === null;
    if (!t) return;

    const p = t.position;
    const bearing = formatBearing(bearingOf(p));
    const rows: [string, string][] = [
      ['ID', t.id],
      ['CLASS', t.classifiedAs ? THREAT_LABELS[t.classifiedAs] : 'UNKNOWN'],
      ['RANGE', `${rangeFromPost(p).toFixed(0)} m`],
      ['ALTITUDE', `${(p.y - terrainHeight(p.x, p.z)).toFixed(0)} m AGL`],
      ['SPEED', `${(t.velocity.length() * 3.6).toFixed(0)} km/h`],
      ['BEARING', offScreen ? `${bearing} (off-screen, turn camera)` : bearing],
    ];
    this.readout.innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

    this.buttons.forEach((b, i) => b.classList.toggle('active', KINDS[i] === t.classifiedAs));

    if (SHOW_ANSWER && t.classifiedAs) {
      const right = t.classifiedAs === t.kind;
      this.feedback.className = `tgt-feedback ${right ? 'right' : 'wrong'}`;
      this.feedback.textContent = right
        ? 'TEST MODE: correct ✔'
        : `TEST MODE: wrong ✘ (it is ${THREAT_LABELS[t.kind]})`;
    } else {
      this.feedback.className = 'tgt-feedback';
      this.feedback.textContent = '';
    }
  }
}
