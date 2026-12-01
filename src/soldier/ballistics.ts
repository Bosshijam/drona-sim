import * as THREE from 'three';
import { Threat, ThreatContext } from '../threats';
import { terrainHeight } from '../world/terrain';

const GRAVITY = 9.81;
const MAX_AGE = 2.5; // seconds; after this the bullet is too slow/far to matter
const TRACER_LENGTH = 7; // metres of glowing streak behind a tracer round

interface Bullet {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  tracer: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial> | null;
}

const prev = new THREE.Vector3();
const seg = new THREE.Vector3();
const toCentre = new THREE.Vector3();
const closest = new THREE.Vector3();
const tracerMaterial = new THREE.LineBasicMaterial({ color: '#ffcf6b', toneMapped: false });

// Real bullets: they fly with speed and gravity, so the shooter must lead moving targets
// and aim higher at long range. Each frame we check the bullet's path against every target.
export class Ballistics {
  private bullets: Bullet[] = [];

  constructor(private scene: THREE.Scene) {}

  fire(origin: THREE.Vector3, direction: THREE.Vector3, speed: number, tracer: boolean): void {
    const b: Bullet = {
      pos: origin.clone(),
      vel: direction.clone().normalize().multiplyScalar(speed),
      age: 0,
      tracer: null,
    };
    if (tracer) {
      b.tracer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin, origin]), tracerMaterial);
      b.tracer.frustumCulled = false;
      this.scene.add(b.tracer);
    }
    this.bullets.push(b);
  }

  // Move bullets and check hits. onHit is called once for every target that gets hit.
  update(dt: number, threats: Threat[], ctx: ThreatContext, onHit: (t: Threat) => void): void {
    for (const b of this.bullets) {
      prev.copy(b.pos);
      b.vel.y -= GRAVITY * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.age += dt;

      // Did the path from prev -> pos pass close enough to any target (or swarm/bird member)?
      seg.subVectors(b.pos, prev);
      const segLenSq = seg.lengthSq();
      search: for (const t of threats) {
        if (t.done) continue;
        const points = t.radarReturns();
        for (let i = 0; i < points.length; i++) {
          toCentre.subVectors(points[i], prev);
          const k = THREE.MathUtils.clamp(toCentre.dot(seg) / segLenSq, 0, 1);
          closest.copy(prev).addScaledVector(seg, k);
          if (closest.distanceTo(points[i]) < t.hitRadius) {
            t.takeHit(i, ctx);
            onHit(t);
            b.age = MAX_AGE; // bullet is used up
            break search;
          }
        }
      }

      if (b.pos.y < terrainHeight(b.pos.x, b.pos.z)) b.age = MAX_AGE; // hit the ground

      if (b.tracer) {
        const tail = b.pos.clone().addScaledVector(b.vel, -TRACER_LENGTH / b.vel.length());
        b.tracer.geometry.setFromPoints([tail, b.pos]);
      }
    }

    for (const b of this.bullets) if (b.age >= MAX_AGE) this.remove(b);
    this.bullets = this.bullets.filter((b) => b.age < MAX_AGE);
  }

  clear(): void {
    this.bullets.forEach((b) => this.remove(b));
    this.bullets = [];
  }

  private remove(b: Bullet): void {
    if (!b.tracer) return;
    this.scene.remove(b.tracer);
    b.tracer.geometry.dispose();
  }
}
