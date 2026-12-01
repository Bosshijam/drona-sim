import { Threat, ThreatKind, ResponseKind, THREAT_LABELS } from '../threats';
import { terrainHeight } from '../world/terrain';
import { bearingOf, formatBearing, rangeFromPost } from './util';
import { ResponseSystem } from './responses';

const KINDS: ThreatKind[] = ['fpv', 'loiter', 'quad', 'swarm', 'bird'];
const RESPONSES: { kind: ResponseKind; label: string }[] = [
  { kind: 'monitor', label: 'MONITOR (M)' },
  { kind: 'jam', label: 'JAM (J)' },
  { kind: 'shoot', label: 'SHOOT (F)' },
  { kind: 'missile', label: 'S-400 (L)' },
];

// TEST MODE: show right/wrong straight after classifying. Real scoring comes in Feature 5.
const SHOW_ANSWER = true;

// Console panel for the selected target: live readout, buttons to classify it,
// and buttons to respond to it.
export class ClassifyPanel {
  selected: Threat | null = null;
  private empty: HTMLElement;
  private info: HTMLElement;
  private readout: HTMLElement;
  private feedback: HTMLElement;
  private buttons: HTMLButtonElement[] = [];
  private responseButtons: HTMLButtonElement[] = [];
  private hitChanceEl: HTMLElement;
  private responseMsg: HTMLElement;
  private timer = 0;

  constructor(root: HTMLElement, private responses: ResponseSystem) {
    this.empty = root.querySelector('.tgt-none')!;
    this.info = root.querySelector('.tgt-info')!;
    this.readout = root.querySelector('.tgt-readout')!;
    this.feedback = root.querySelector('.tgt-feedback')!;
    this.hitChanceEl = root.querySelector('.hit-chance')!;
    this.responseMsg = root.querySelector('.resp-msg')!;

    // One button per threat type.
    const buttonRow = root.querySelector('.class-buttons')!;
    for (const kind of KINDS) {
      const b = document.createElement('button');
      b.textContent = THREAT_LABELS[kind];
      b.addEventListener('click', () => this.classify(kind));
      buttonRow.append(b);
      this.buttons.push(b);
    }

    // One button per response.
    const responseRow = root.querySelector('.resp-buttons')!;
    for (const { kind, label } of RESPONSES) {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', () => this.respond(kind));
      responseRow.append(b);
      this.responseButtons.push(b);
    }
    this.render(false);
  }

  select(threat: Threat | null): void {
    if (threat !== this.selected) this.responseMsg.textContent = '';
    this.selected = threat;
    this.render(false);
  }

  respond(kind: ResponseKind): void {
    if (!this.selected) return;
    this.responseMsg.textContent = this.responses.apply(kind, this.selected);
    this.render(false);
  }

  private classify(kind: ThreatKind): void {
    if (!this.selected) return;
    this.selected.classifiedAs = kind;
    this.render(false);
  }

  // Called every frame. offScreen = the target is outside the camera view.
  update(dt: number, offScreen: boolean): void {
    if (this.selected?.done) {
      // It crashed, was destroyed or left. Keep the last message visible.
      const msg = this.responseMsg.textContent;
      this.select(null);
      this.responseMsg.textContent = msg;
    }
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
    this.responseButtons.forEach((b, i) => b.classList.toggle('active', RESPONSES[i].kind === t.response));

    const chance = this.responses.hitChance(t);
    const gun = chance === null ? 'Gun: out of range' : `Gun hit chance now: ${Math.round(chance * 100)}%`;
    this.hitChanceEl.textContent = `${gun} · ${this.responses.samStatus(t)}`;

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
