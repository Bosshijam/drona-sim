import * as THREE from 'three';
import { terrainHeight } from '../world/terrain';
import { randFloat } from '../scenario/random';

// Every kind of thing that can appear in the sky.
export type ThreatKind = 'fpv' | 'loiter' | 'quad' | 'swarm' | 'bird';

export const THREAT_LABELS: Record<ThreatKind, string> = {
  fpv: 'FPV KAMIKAZE',
  loiter: 'LOITERING MUNITION',
  quad: 'QUADCOPTER',
  swarm: 'SWARM',
  bird: 'BIRDS',
};

// The spot inside the defence post that attackers aim for.
export const STRIKE_POINT = new THREE.Vector3(0, 1.5, 0);

// What the trainee chose to do about a target.
export type ResponseKind = 'monitor' | 'jam' | 'shoot' | 'missile';

// Radio bands (MHz) that drone control and video links commonly use.
export type RfBand = 433 | 915 | 2400 | 5800;

// One radio transmitter on a threat (e.g. its remote-control link).
export interface RfEmitter {
  band: RfBand;
  link: 'CONTROL' | 'VIDEO' | 'MESH';
  powerDbm: number; // transmit power (20 dBm = 100 mW)
}

// Things a threat may need from the outside world while it updates.
export interface ThreatContext {
  scene: THREE.Scene;
  explode(at: THREE.Vector3, size?: number): void; // size: 1 = normal, bigger for missile warheads
}

// Optional settings when creating a threat (scenario files can set these).
export interface SpawnOptions {
  bearing?: number; // degrees from straight ahead (0), clockwise; random if missing
  distance?: number; // metres from the post; each type has its own default
  count?: number; // number of members (swarm, birds only)
}

let nextId = 1;

// Start numbering targets from TGT-01 again (used when a scenario starts).
export function resetThreatIds(): void {
  nextId = 1;
}

// The shared "shape" of every threat. Each type (FPV, swarm, ...) fills in update().
export abstract class Threat {
  abstract readonly kind: ThreatKind;
  readonly id = `TGT-${String(nextId++).padStart(2, '0')}`;
  readonly mesh = new THREE.Group();
  readonly velocity = new THREE.Vector3(); // metres per second
  phase = 'INBOUND'; // what it is doing right now (shown on the HUD)
  done = false; // set to true when it should be removed from the world
  classifiedAs: ThreatKind | null = null; // what the trainee says it is (null = not yet)
  response: ResponseKind | null = null; // the trainee's last chosen response
  hitRadius = 0.5; // metres: how close a bullet must pass to hit (one member, for groups)
  protected hitPoints = 1; // bullet hits needed to bring it down

  // Where the threat is. Groups (swarm, birds) override this with their centre point.
  get position(): THREE.Vector3 {
    return this.mesh.position;
  }

  // How many objects this contact is (1 for single drones, more for swarm/birds).
  get count(): number {
    return 1;
  }

  // Points the radar can see. Groups (swarm, birds) return one point per member.
  radarReturns(): THREE.Vector3[] {
    return [this.position];
  }

  // Radio signals this threat is transmitting right now (none by default).
  rfEmitters(): RfEmitter[] {
    return [];
  }

  // The jammer blocks this threat's radio links. Returns true if that had any effect.
  // Default: nothing happens (no radio link to jam).
  jam(): boolean {
    return false;
  }

  // Hit by gunfire. Default: destroyed (its warhead goes off).
  shootDown(ctx: ThreatContext): void {
    ctx.explode(this.position.clone());
    this.phase = 'DESTROYED';
    this.done = true;
  }

  // A rifle bullet hit it. `member` is which of radarReturns() was hit (for swarm/birds).
  takeHit(_member: number, ctx: ThreatContext): void {
    this.hitPoints--;
    if (this.hitPoints <= 0) this.shootDown(ctx);
  }

  // Move one step forward in time. dt = seconds since the last frame.
  abstract update(dt: number, ctx: ThreatContext): void;

  // Remove from the scene and free GPU memory.
  dispose(ctx: ThreatContext): void {
    ctx.scene.remove(this.mesh);
    disposeObject(this.mesh);
  }
}

// ---------- Small helpers shared by the threat types ----------

// Start point in front of the post. Bearing is random within ±35° of straight ahead
// unless the spawn options give one; distance can be overridden too.
export function randomSpawn(defaultDistance: number, heightAboveGround: number, opts: SpawnOptions = {}): THREE.Vector3 {
  const distance = opts.distance ?? defaultDistance;
  const bearing = THREE.MathUtils.degToRad(opts.bearing ?? randFloat(-35, 35));
  const x = Math.sin(bearing) * distance;
  const z = -Math.cos(bearing) * distance;
  return new THREE.Vector3(x, terrainHeight(x, z) + heightAboveGround, z);
}

// Turn the current velocity smoothly toward the desired one.
// Higher agility = sharper turns (an FPV turns faster than a fixed-wing plane).
export function steer(velocity: THREE.Vector3, desired: THREE.Vector3, agility: number, dt: number): void {
  velocity.lerp(desired, Math.min(1, agility * dt));
}

const tmp = new THREE.Vector3();

// Point a plane or bird so its nose (+Z) faces where it is flying.
export function faceVelocity(obj: THREE.Object3D, velocity: THREE.Vector3): void {
  if (velocity.lengthSq() < 1e-4) return;
  obj.lookAt(tmp.copy(obj.position).add(velocity));
}

// Multirotors stay roughly level: they turn toward where they fly and tilt forward with speed.
export function orientMultirotor(obj: THREE.Object3D, velocity: THREE.Vector3, maxTilt: number): void {
  obj.rotation.order = 'YXZ'; // turn first, then tilt
  if (Math.hypot(velocity.x, velocity.z) > 0.1) obj.rotation.y = Math.atan2(velocity.x, velocity.z);
  obj.rotation.x = Math.min(velocity.length() * 0.02, maxTilt);
  obj.rotation.z = 0;
}

// Falling with motors off: gravity pulls it down, air slows it a little.
export function fall(velocity: THREE.Vector3, dt: number): void {
  velocity.y -= 9.81 * dt;
  velocity.multiplyScalar(1 - 0.4 * dt);
}

// True if a point has hit the ground.
export function belowGround(p: THREE.Vector3, margin = 0.3): boolean {
  return p.y <= terrainHeight(p.x, p.z) + margin;
}

// Free the geometry and materials of an object and everything inside it.
export function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      (Array.isArray(child.material) ? child.material : [child.material]).forEach((m) => m.dispose());
    }
  });
}
