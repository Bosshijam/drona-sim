import * as THREE from 'three';
import { randFloat } from '../scenario/random';
import { createMultirotorModel, spinRotors } from './models';
import {
  Threat, ThreatContext, RfEmitter, SpawnOptions, randomSpawn, steer, orientMultirotor, belowGround, disposeObject,
} from './threat';

const HOVER_TIME_BEFORE_DROP = 4; // seconds
const HOVER_TIME_AFTER_DROP = 3; // seconds

// Quadcopter with a payload: flies in slowly, hovers over the front of the post,
// drops a small bomb, then flies away.
export class PayloadQuad extends Threat {
  readonly kind = 'quad' as const;
  private rotors: THREE.Object3D[];
  private speed = 14; // m/s (~50 km/h)
  hitRadius = 0.9;
  protected hitPoints = 2; // bigger and sturdier: takes two hits
  private hoverPoint = new THREE.Vector3(
    randFloat(-6, 6), 25, randFloat(-14, -6),
  );
  private timer = 0;
  private payload: THREE.Mesh | null; // null once it has exploded
  private payloadDropped = false;
  private payloadVel = new THREE.Vector3();
  private desired = new THREE.Vector3();
  private home: THREE.Vector3; // where it took off (its "home point")

  constructor(opts: SpawnOptions = {}) {
    super();
    const model = createMultirotorModel(3, '#2b2f33');
    this.rotors = model.rotors;
    this.mesh.add(model.group);

    // The payload hangs under the body until it is dropped.
    this.payload = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.45, 10),
      new THREE.MeshStandardMaterial({ color: '#56603f' }),
    );
    this.payload.position.y = -0.4;
    this.mesh.add(this.payload);

    this.mesh.position.copy(randomSpawn(800, 60, opts));
    this.home = this.position.clone();
    this.phase = 'APPROACH';
  }

  // Typical commercial drone: 2.4 GHz remote control + 5.8 GHz video downlink.
  rfEmitters(): RfEmitter[] {
    return [
      { band: 2400, link: 'CONTROL', powerDbm: 20 },
      { band: 5800, link: 'VIDEO', powerDbm: 23 },
    ];
  }

  // Consumer drones have a "failsafe": when the control link is lost they fly back
  // to their home point. So jamming stops the attack (no payload drop), but the
  // drone is not destroyed and escapes.
  jam(): boolean {
    if (this.phase !== 'EGRESS' && this.phase !== 'JAMMED · RETURNING HOME') this.phase = 'JAMMED · RETURNING HOME';
    return true;
  }

  update(dt: number, ctx: ThreatContext): void {
    spinRotors(this.rotors, dt);
    const p = this.position;

    switch (this.phase) {
      case 'APPROACH': {
        // Fly to the hover point, slowing down as we get close.
        const toHover = this.desired.subVectors(this.hoverPoint, p);
        const dist = toHover.length();
        toHover.setLength(Math.min(this.speed, dist * 0.6));
        steer(this.velocity, this.desired, 2, dt);
        if (dist < 1.5) {
          this.phase = 'HOVER';
          this.timer = 0;
        }
        break;
      }
      case 'HOVER':
      case 'PAYLOAD DROP': {
        // Hold position with a tiny bob.
        this.desired.subVectors(this.hoverPoint, p).multiplyScalar(1.5);
        this.desired.y += Math.sin(this.timer * 3) * 0.3;
        steer(this.velocity, this.desired, 3, dt);
        this.timer += dt;
        if (this.phase === 'HOVER' && this.timer > HOVER_TIME_BEFORE_DROP) this.dropPayload(ctx);
        if (this.timer > HOVER_TIME_BEFORE_DROP + HOVER_TIME_AFTER_DROP) this.phase = 'EGRESS';
        break;
      }
      case 'JAMMED · RETURNING HOME': {
        this.desired.subVectors(this.home, p).setY(0).setLength(this.speed);
        this.desired.y = (this.home.y - p.y) * 0.5;
        steer(this.velocity, this.desired, 1.5, dt);
        if (p.distanceTo(this.home) < 20) this.done = true;
        break;
      }
      case 'EGRESS': {
        // Fly back out the way it came, climbing slowly.
        this.desired.set(p.x, 0, p.z).setLength(this.speed);
        this.desired.y = 2;
        steer(this.velocity, this.desired, 1.5, dt);
        if (Math.hypot(p.x, p.z) > 1200) this.done = true;
        break;
      }
    }

    p.addScaledVector(this.velocity, dt);
    orientMultirotor(this.mesh, this.velocity, 0.4);
    this.updatePayload(dt, ctx);
  }

  private dropPayload(ctx: ThreatContext): void {
    if (!this.payload) return;
    ctx.scene.attach(this.payload); // move from drone to world, keeping its position
    this.payloadVel.copy(this.velocity);
    this.payloadDropped = true;
    this.phase = 'PAYLOAD DROP';
  }

  // A dropped payload falls under gravity and explodes on the ground.
  private updatePayload(dt: number, ctx: ThreatContext): void {
    if (!this.payload || !this.payloadDropped) return;
    this.payloadVel.y -= 9.81 * dt;
    this.payload.position.addScaledVector(this.payloadVel, dt);
    if (belowGround(this.payload.position, 0.2)) {
      ctx.explode(this.payload.position.clone());
      this.removePayload(ctx);
    }
  }

  private removePayload(ctx: ThreatContext): void {
    if (!this.payload) return;
    ctx.scene.remove(this.payload);
    disposeObject(this.payload);
    this.payload = null;
  }

  dispose(ctx: ThreatContext): void {
    if (this.payloadDropped) this.removePayload(ctx);
    super.dispose(ctx);
  }
}
