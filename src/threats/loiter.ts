import * as THREE from 'three';
import { rand } from '../scenario/random';
import { createFixedWingModel } from './models';
import {
  Threat, ThreatContext, SpawnOptions, STRIKE_POINT, randomSpawn, steer, faceVelocity, belowGround,
} from './threat';

const ORBIT_RADIUS = 260; // metres from the post
const ORBIT_HEIGHT = 140; // metres
const LOITER_TIME = 20; // seconds spent circling before it strikes

// Loitering munition: a small plane that circles the target area ("loiters"),
// then dives onto the post.
export class LoiteringMunition extends Threat {
  readonly kind = 'loiter' as const;
  private propeller: THREE.Object3D;
  private speed = 32; // m/s (~115 km/h)
  hitRadius = 1.4; // ~4 m wingspan
  protected hitPoints = 3; // a plane can keep flying with a few holes in it
  private loiterTimer = 0;
  private turnDir = rand() < 0.5 ? 1 : -1; // clockwise or anticlockwise orbit
  private desired = new THREE.Vector3();
  private carrot = new THREE.Vector3();

  constructor(opts: SpawnOptions = {}) {
    super();
    const model = createFixedWingModel();
    this.propeller = model.propeller;
    this.mesh.add(model.group);

    this.mesh.position.copy(randomSpawn(1100, 120, opts));
    this.velocity.subVectors(STRIKE_POINT, this.position).setY(0).setLength(this.speed);
    this.phase = 'TRANSIT';
  }

  // No rfEmitters(): it flies itself using GPS waypoints, so it is radio-silent.
  // Lesson for the trainee: "no RF signal" does NOT mean "it's a bird".

  update(dt: number, ctx: ThreatContext): void {
    this.propeller.rotation.z += dt * 80;
    const p = this.position;

    if (this.phase === 'STRIKE') {
      // Dive straight at the post, much faster.
      this.desired.subVectors(STRIKE_POINT, p).setLength(this.speed * 1.8);
      steer(this.velocity, this.desired, 2.5, dt);
    } else {
      // "Carrot on a stick": aim at a point a little ahead of us on the orbit circle.
      // Following that point always ends up flying around the circle.
      const angle = Math.atan2(p.z, p.x) + this.turnDir * 0.35;
      this.carrot.set(Math.cos(angle) * ORBIT_RADIUS, ORBIT_HEIGHT, Math.sin(angle) * ORBIT_RADIUS);
      this.desired.subVectors(this.carrot, p).setLength(this.speed);
      steer(this.velocity, this.desired, 1.2, dt);

      const horizDist = Math.hypot(p.x, p.z);
      if (this.phase === 'TRANSIT' && Math.abs(horizDist - ORBIT_RADIUS) < 40) this.phase = 'LOITER';
      if (this.phase === 'LOITER') {
        this.loiterTimer += dt;
        if (this.loiterTimer > LOITER_TIME) this.phase = 'STRIKE';
      }
    }

    p.addScaledVector(this.velocity, dt);
    faceVelocity(this.mesh, this.velocity);

    if (p.distanceTo(STRIKE_POINT) < 3 || belowGround(p)) {
      ctx.explode(p.clone());
      this.phase = 'IMPACT';
      this.done = true;
    }
  }
}
