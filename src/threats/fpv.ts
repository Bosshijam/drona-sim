import * as THREE from 'three';
import { terrainHeight } from '../world/terrain';
import { createMultirotorModel, spinRotors } from './models';
import {
  Threat, ThreatContext, RfEmitter, SpawnOptions, STRIKE_POINT, randomSpawn, steer, orientMultirotor, belowGround, fall,
} from './threat';

// FPV kamikaze: small, very fast racing drone carrying a warhead.
// Flight plan: hug the ground (hard to spot) -> pop up near the post -> steep dive onto it.
export class FpvDrone extends Threat {
  readonly kind = 'fpv' as const;
  private rotors: THREE.Object3D[];
  private speed = 38; // m/s (~137 km/h)
  hitRadius = 0.6;
  private desired = new THREE.Vector3();

  constructor(opts: SpawnOptions = {}) {
    super();
    const model = createMultirotorModel(2, '#3b3f2e');
    this.rotors = model.rotors;
    this.mesh.add(model.group);

    // Warhead tube strapped under the front.
    const warhead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.6, 10).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#6b5a3a' }),
    );
    warhead.position.set(0, -0.15, 0.25);
    this.mesh.add(warhead);

    this.mesh.position.copy(randomSpawn(900, 20, opts));
    this.velocity.subVectors(STRIKE_POINT, this.position).setY(0).setLength(this.speed);
    this.phase = 'LOW APPROACH';
  }

  // Long-range 915 MHz control link + strong 5.8 GHz analog video for the pilot's goggles.
  rfEmitters(): RfEmitter[] {
    return [
      { band: 915, link: 'CONTROL', powerDbm: 20 },
      { band: 5800, link: 'VIDEO', powerDbm: 27 },
    ];
  }

  // Control link cut: FPV drones disarm their motors when the link is lost, so it falls.
  jam(): boolean {
    this.phase = 'JAMMED · FALLING';
    return true;
  }

  update(dt: number, ctx: ThreatContext): void {
    const p = this.position;

    if (this.phase === 'JAMMED · FALLING') {
      fall(this.velocity, dt);
      p.addScaledVector(this.velocity, dt);
      this.mesh.rotation.x += dt * 4; // tumbling
      this.mesh.rotation.z += dt * 2.5;
      if (belowGround(p)) {
        ctx.explode(p.clone()); // warhead goes off where it lands
        this.phase = 'CRASHED';
        this.done = true;
      }
      return;
    }

    spinRotors(this.rotors, dt);
    const horizDist = Math.hypot(p.x - STRIKE_POINT.x, p.z - STRIKE_POINT.z);

    // Change phase based on distance to the post.
    if (this.phase === 'LOW APPROACH' && horizDist < 220) this.phase = 'POP-UP';
    if (this.phase === 'POP-UP' && horizDist < 70) this.phase = 'TERMINAL DIVE';

    if (this.phase === 'TERMINAL DIVE') {
      // Aim straight at the post, faster than before.
      this.desired.subVectors(STRIKE_POINT, p).setLength(this.speed * 1.2);
      steer(this.velocity, this.desired, 4, dt);
    } else {
      // Fly toward the post horizontally, holding a set height above the ground.
      const heightAboveGround = this.phase === 'LOW APPROACH' ? 20 : 55;
      this.desired.subVectors(STRIKE_POINT, p).setY(0).setLength(this.speed);
      this.desired.y = (terrainHeight(p.x, p.z) + heightAboveGround - p.y) * 1.5;
      steer(this.velocity, this.desired, 2, dt);
    }

    p.addScaledVector(this.velocity, dt);
    orientMultirotor(this.mesh, this.velocity, this.phase === 'TERMINAL DIVE' ? 1.3 : 0.7);

    if (p.distanceTo(STRIKE_POINT) < 2.5 || belowGround(p)) {
      ctx.explode(p.clone());
      this.phase = 'IMPACT';
      this.done = true;
    }
  }
}
