import * as THREE from 'three';
import { terrainHeight } from '../world/terrain';
import { rand, randFloat, randSpread } from '../scenario/random';
import { Boid, FlockRules, flockForce } from './boids';
import { createBirdModel } from './models';
import { Threat, SpawnOptions, randomSpawn, faceVelocity, disposeObject } from './threat';

interface Bird extends Boid {
  leftWing: THREE.Object3D;
  rightWing: THREE.Object3D;
  flapPhase: number;
  flapRate: number; // wing beats speed (each bird slightly different)
}

const RULES: FlockRules = { separationDist: 4, viewDist: 25, separation: 15, alignment: 0.6, cohesion: 0.4 };
const MIN_SPEED = 7; // birds can't hover, they must keep moving
const MAX_SPEED = 14;

// Birds: decoys. A small flock that wanders around in front of the post.
// They are about drone-sized on radar, so the trainee must learn to tell them apart.
// They never attack; press C to clear them.
export class BirdFlock extends Threat {
  readonly kind = 'bird' as const;
  hitRadius = 0.6;
  private birds: Bird[] = [];
  private home: THREE.Vector3;
  private goal = new THREE.Vector3();
  private centre = new THREE.Vector3();
  private force = new THREE.Vector3();
  private time = 0;

  constructor(opts: SpawnOptions = {}) {
    super();
    const size = opts.count ?? 7;
    this.home = randomSpawn(350, 40, opts);

    for (let i = 0; i < size; i++) {
      const model = createBirdModel();
      model.group.position.set(
        this.home.x + randSpread(20),
        this.home.y + randSpread(6),
        this.home.z + randSpread(20),
      );
      this.mesh.add(model.group);
      this.birds.push({
        mesh: model.group,
        velocity: new THREE.Vector3(randSpread(2), 0, randSpread(2))
          .setLength(10),
        leftWing: model.leftWing,
        rightWing: model.rightWing,
        flapPhase: rand() * Math.PI * 2,
        flapRate: randFloat(7, 10),
      });
    }
    this.centre.copy(this.home);
    this.phase = 'CIRCLING';
  }

  get position(): THREE.Vector3 {
    return this.centre;
  }

  get count(): number {
    return this.birds.length;
  }

  // Radar sees every bird. Birds transmit no radio, so no rfEmitters().
  radarReturns(): THREE.Vector3[] {
    return this.birds.map((b) => b.mesh.position);
  }

  // Shooting a bird kills one bird (no explosion: there is no warhead).
  shootDown(): void {
    this.killBird(0);
  }

  takeHit(member: number): void {
    this.killBird(member);
  }

  private killBird(index: number): void {
    const b = this.birds[index];
    if (!b) return;
    this.birds.splice(index, 1);
    this.mesh.remove(b.mesh);
    disposeObject(b.mesh);
    if (this.birds.length === 0) this.done = true;
  }

  update(dt: number): void {
    if (this.birds.length === 0) return;
    this.time += dt;

    // The flock's goal drifts slowly in big loops around its home point.
    this.goal.set(
      this.home.x + Math.sin(this.time * 0.15) * 120,
      this.home.y + Math.sin(this.time * 0.3) * 10,
      this.home.z + Math.cos(this.time * 0.11) * 80,
    );

    this.centre.set(0, 0, 0);
    this.velocity.set(0, 0, 0);

    for (const b of this.birds) {
      const p = b.mesh.position;

      flockForce(b, this.birds, RULES, this.force);
      const seek = this.goal.clone().sub(p).setLength(11).sub(b.velocity);
      this.force.addScaledVector(seek, 0.6);
      if (p.y < terrainHeight(p.x, p.z) + 15) this.force.y += 5; // don't fly into the ground

      b.velocity.addScaledVector(this.force, dt);
      const speed = THREE.MathUtils.clamp(b.velocity.length(), MIN_SPEED, MAX_SPEED);
      b.velocity.setLength(speed);
      p.addScaledVector(b.velocity, dt);
      faceVelocity(b.mesh, b.velocity);

      // Flap wings; glide (wings held still) when descending.
      const gliding = b.velocity.y < -0.5;
      if (!gliding) b.flapPhase += dt * b.flapRate;
      const wingAngle = gliding ? 0.1 : Math.sin(b.flapPhase) * 0.7;
      b.leftWing.rotation.z = wingAngle;
      b.rightWing.rotation.z = -wingAngle;

      this.centre.add(p);
      this.velocity.add(b.velocity);
    }

    this.centre.divideScalar(this.birds.length);
    this.velocity.divideScalar(this.birds.length);
  }
}
