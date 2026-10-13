import * as THREE from 'three';
import { Threat, ThreatContext, ResponseKind } from '../threats';
import { Tracer } from '../world/tracer';

export const GUN_POSITION = new THREE.Vector3(0, 1.25, -17.1); // muzzle of the machine gun in the front nest
export const MAX_GUN_RANGE = 800; // metres
const RELOAD_TIME = 1; // seconds between bursts

// Handles what happens when the trainee picks monitor / jam / shoot.
export class ResponseSystem {
  private reload = 0;

  constructor(private ctx: ThreatContext, private addTracer: (t: Tracer) => void) {}

  update(dt: number): void {
    this.reload = Math.max(0, this.reload - dt);
  }

  // Chance (0..1) that one burst hits this target right now, or null if out of range.
  // Further away and faster = harder to hit.
  hitChance(threat: Threat): number | null {
    const range = threat.position.distanceTo(GUN_POSITION);
    if (range > MAX_GUN_RANGE) return null;
    const rangeFactor = 1 - (range / MAX_GUN_RANGE) ** 1.5; // 1 up close, 0 at max range
    const speedFactor = 1 / (1 + threat.velocity.length() / 30); // 1 when hovering, ~0.4 at 160 km/h
    return 0.9 * rangeFactor * speedFactor;
  }

  // Do the response. Returns a short message for the trainee.
  apply(kind: ResponseKind, threat: Threat): string {
    threat.response = kind;
    switch (kind) {
      case 'monitor':
        return 'Monitoring. No action taken; keep watching it.';
      case 'jam':
        return threat.jam()
          ? 'Jammer on: the target\'s radio link is blocked.'
          : 'Jamming had NO effect: this target has no radio link.';
      case 'shoot':
        return this.shoot(threat);
    }
  }

  private shoot(threat: Threat): string {
    if (this.reload > 0) return 'Reloading…';
    const chance = this.hitChance(threat);
    if (chance === null) return `Out of range (max ${MAX_GUN_RANGE} m). Wait for it to come closer.`;

    this.reload = RELOAD_TIME;
    const hit = Math.random() < chance;
    const aim = threat.radarReturns()[0].clone(); // for groups: aim at one member

    // A miss passes a few metres to the side of the target.
    if (!hit) aim.add(new THREE.Vector3().randomDirection().multiplyScalar(THREE.MathUtils.randFloat(3, 8)));

    // Draw the tracer a bit past the target so it reads as a burst going through.
    const end = aim.clone().sub(GUN_POSITION).multiplyScalar(1.15).add(GUN_POSITION);
    this.addTracer(new Tracer(GUN_POSITION, end));

    const pct = `${Math.round(chance * 100)}%`;
    if (hit) {
      threat.shootDown(this.ctx);
      return `HIT! (hit chance was ${pct})`;
    }
    return `MISS (hit chance was ${pct})`;
  }
}
