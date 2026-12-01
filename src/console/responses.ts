import * as THREE from 'three';
import { Threat, ThreatContext, ResponseKind } from '../threats';
import { Tracer } from '../world/tracer';
import { Missile } from '../world/missile';
import { s400MissilesLeft, s400Ready, takeS400Missile } from '../world/s400';
import { terrainHeight } from '../world/terrain';
import { playMissileLaunch } from '../soldier/audio';

export const GUN_POSITION = new THREE.Vector3(0, 1.25, -17.1); // muzzle of the machine gun in the front nest
export const MAX_GUN_RANGE = 800; // metres
const RELOAD_TIME = 1; // seconds between bursts
const SAM_INTERVAL = 2; // seconds between S-400 launches
const SAM_MIN_ALTITUDE = 10; // m above ground: the S-400 radar can't lock on to anything lower

// Handles what happens when the trainee picks monitor / jam / shoot / S-400 missile.
export class ResponseSystem {
  private reload = 0;
  private samCooldown = 0;

  constructor(
    private ctx: ThreatContext,
    private addEffect: (fx: Tracer | Missile) => void,
    private s400: THREE.Group,
    private threats: () => Threat[],
  ) {}

  update(dt: number): void {
    this.reload = Math.max(0, this.reload - dt);
    this.samCooldown = Math.max(0, this.samCooldown - dt);
  }

  // Short S-400 status line for the target panel.
  samStatus(threat: Threat): string {
    if (!s400Ready(this.s400)) return 'S-400: raising launch tubes…';
    const left = s400MissilesLeft(this.s400);
    if (left === 0) return 'S-400: no missiles left';
    if (altitude(threat) < SAM_MIN_ALTITUDE) return `S-400: target too low to lock (${left} ready)`;
    return `S-400: ${left} missiles ready`;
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
      case 'missile':
        return this.launchMissile(threat);
    }
  }

  private launchMissile(threat: Threat): string {
    if (!s400Ready(this.s400)) return 'S-400 launchers are still raising their tubes. Wait a few seconds.';
    if (this.samCooldown > 0) return 'Next S-400 launcher getting ready…';
    const alt = altitude(threat);
    if (alt < SAM_MIN_ALTITUDE) {
      return `Can't lock: target is only ${alt.toFixed(0)} m up (S-400 needs ${SAM_MIN_ALTITUDE} m+). Use the gun or jammer.`;
    }
    const shot = takeS400Missile(this.s400);
    if (!shot) return 'No S-400 missiles left.';
    this.samCooldown = SAM_INTERVAL;
    this.addEffect(new Missile(shot.start, shot.direction, threat, this.ctx, this.threats));
    playMissileLaunch();
    return `S-400 missile away! ${s400MissilesLeft(this.s400)} of 12 left.`;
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
    this.addEffect(new Tracer(GUN_POSITION, end));

    const pct = `${Math.round(chance * 100)}%`;
    if (hit) {
      threat.shootDown(this.ctx);
      return `HIT! (hit chance was ${pct})`;
    }
    return `MISS (hit chance was ${pct})`;
  }
}

// Height above the ground under it, in metres.
function altitude(threat: Threat): number {
  const p = threat.position;
  return p.y - terrainHeight(p.x, p.z);
}
