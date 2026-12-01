import * as THREE from 'three';

const DURATION = 0.9; // seconds

// A simple explosion: a glowing ball that grows, turns grey (smoke) and fades out.
export class Explosion {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  done = false;
  private age = 0;
  private static fire = new THREE.Color('#ffb347');
  private static smoke = new THREE.Color('#555555');

  // size: 1 = drone blowing up, bigger for missile warheads.
  constructor(at: THREE.Vector3, private size = 1) {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: Explosion.fire, transparent: true, depthWrite: false }),
    );
    this.mesh.position.copy(at);
  }

  update(dt: number): void {
    this.age += dt;
    const t = Math.min(this.age / DURATION, 1); // 0 -> 1 over the explosion's life
    this.mesh.scale.setScalar((1 + t * 7) * this.size);
    this.mesh.material.opacity = 1 - t;
    this.mesh.material.color.copy(Explosion.fire).lerp(Explosion.smoke, t);
    if (t >= 1) this.done = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
