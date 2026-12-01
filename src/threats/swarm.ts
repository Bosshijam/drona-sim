import * as THREE from 'three';
import { terrainHeight } from '../world/terrain';
import { randSpread } from '../scenario/random';
import { Boid, FlockRules, flockForce } from './boids';
import { createMultirotorModel, spinRotors } from './models';
import {
  Threat, ThreatContext, RfEmitter, SpawnOptions, STRIKE_POINT, randomSpawn, orientMultirotor, belowGround, disposeObject, fall,
} from './threat';

interface Member extends Boid {
  rotors: THREE.Object3D[];
  aim: THREE.Vector3; // its own impact point, so they spread over the post
  alive: boolean;
}

// Flocking rules while travelling (tight group) and while attacking (spread out).
const TRAVEL_RULES: FlockRules = { separationDist: 6, viewDist: 30, separation: 30, alignment: 0.8, cohesion: 0.3 };
const ATTACK_RULES: FlockRules = { separationDist: 4, viewDist: 15, separation: 20, alignment: 0, cohesion: 0 };
const MAX_SPEED = 26; // m/s

// Swarm: a group of small drones that fly together using boids,
// then split up and each dive onto a different part of the post.
export class Swarm extends Threat {
  readonly kind = 'swarm' as const;
  hitRadius = 0.55;
  private members: Member[] = [];
  private centre = new THREE.Vector3();
  private force = new THREE.Vector3();
  private desired = new THREE.Vector3();

  constructor(opts: SpawnOptions = {}) {
    super();
    const size = opts.count ?? 12;
    const origin = randomSpawn(1000, 50, opts);
    const heading = new THREE.Vector3().subVectors(STRIKE_POINT, origin).setY(0).setLength(18);

    for (let i = 0; i < size; i++) {
      const model = createMultirotorModel(1.8, '#33373b');
      model.group.position.set(
        origin.x + randSpread(30),
        origin.y + randSpread(10),
        origin.z + randSpread(30),
      );
      this.mesh.add(model.group); // this.mesh stays at (0,0,0), so member positions are world positions
      this.members.push({
        mesh: model.group,
        velocity: heading.clone(),
        rotors: model.rotors,
        aim: new THREE.Vector3(
          STRIKE_POINT.x + randSpread(16),
          STRIKE_POINT.y,
          STRIKE_POINT.z + randSpread(16),
        ),
        alive: true,
      });
    }
    this.updateCentre();
    this.phase = 'FORMATION';
  }

  get position(): THREE.Vector3 {
    return this.centre;
  }

  get count(): number {
    return this.members.length;
  }

  radarReturns(): THREE.Vector3[] {
    return this.members.map((m) => m.mesh.position);
  }

  // Members talk to each other on a 2.4 GHz mesh network.
  // More drones = more transmitters = stronger combined signal (+10·log10(n) dB).
  rfEmitters(): RfEmitter[] {
    return [{ band: 2400, link: 'MESH', powerDbm: 17 + 10 * Math.log10(this.members.length) }];
  }

  // The mesh network is how members coordinate and get commands.
  // Jamming it makes every member lose control and fall.
  jam(): boolean {
    this.phase = 'JAMMED · FALLING';
    return true;
  }

  // One burst can only bring down one member of the swarm.
  shootDown(ctx: ThreatContext): void {
    this.killMember(0, ctx);
  }

  // A bullet hit one particular member.
  takeHit(member: number, ctx: ThreatContext): void {
    this.killMember(member, ctx);
  }

  private killMember(index: number, ctx: ThreatContext): void {
    const m = this.members[index];
    if (!m) return;
    ctx.explode(m.mesh.position.clone());
    this.removeMember(m);
    this.members = this.members.filter((x) => x.alive);
    if (this.members.length === 0) {
      this.phase = 'DESTROYED';
      this.done = true;
    }
  }

  private removeMember(m: Member): void {
    m.alive = false;
    this.mesh.remove(m.mesh);
    disposeObject(m.mesh);
  }

  update(dt: number, ctx: ThreatContext): void {
    const jammed = this.phase === 'JAMMED · FALLING';
    if (this.phase === 'FORMATION' && Math.hypot(this.centre.x, this.centre.z) < 160) this.phase = 'ATTACK';
    const attacking = this.phase === 'ATTACK';
    const rules = attacking ? ATTACK_RULES : TRAVEL_RULES;

    for (const m of this.members) {
      const p = m.mesh.position;

      if (jammed) {
        // No control: just fall and tumble.
        fall(m.velocity, dt);
        p.addScaledVector(m.velocity, dt);
        m.mesh.rotation.x += dt * 3;
        m.mesh.rotation.z += dt * 2;
      } else {
        // 1) Flocking push from neighbours.
        flockForce(m, this.members, rules, this.force);

        // 2) Where this member wants to go.
        if (attacking) {
          this.desired.subVectors(m.aim, p).setLength(MAX_SPEED);
        } else {
          this.desired.subVectors(STRIKE_POINT, p).setY(0).setLength(18);
          this.desired.y = (terrainHeight(p.x, p.z) + 45 - p.y) * 1.0; // cruise ~45 m up
        }
        this.force.addScaledVector(this.desired.sub(m.velocity), 1.5);

        // 3) Apply: acceleration changes velocity, velocity changes position.
        m.velocity.addScaledVector(this.force, dt).clampLength(0, MAX_SPEED);
        p.addScaledVector(m.velocity, dt);
        orientMultirotor(m.mesh, m.velocity, attacking ? 1.2 : 0.6);
        spinRotors(m.rotors, dt);
      }

      if ((attacking && p.distanceTo(m.aim) < 2) || belowGround(p)) {
        ctx.explode(p.clone());
        this.removeMember(m);
      }
    }

    this.members = this.members.filter((m) => m.alive);
    if (this.members.length === 0) {
      this.phase = jammed ? 'CRASHED' : 'IMPACT';
      this.done = true;
      return;
    }
    this.updateCentre();
  }

  // The swarm's "position" and "velocity" are the averages of all members.
  private updateCentre(): void {
    this.centre.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    for (const m of this.members) {
      this.centre.add(m.mesh.position);
      this.velocity.add(m.velocity);
    }
    this.centre.divideScalar(this.members.length);
    this.velocity.divideScalar(this.members.length);
  }
}
