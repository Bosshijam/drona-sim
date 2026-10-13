import * as THREE from 'three';

const DURATION = 0.25; // seconds

// A bright line from the gun to where the burst went, fading out quickly.
export class Tracer {
  readonly mesh: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  done = false;
  private age = 0;

  constructor(from: THREE.Vector3, to: THREE.Vector3) {
    this.mesh = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([from, to]),
      new THREE.LineBasicMaterial({ color: '#ffe680', transparent: true }),
    );
  }

  update(dt: number): void {
    this.age += dt;
    this.mesh.material.opacity = 1 - this.age / DURATION;
    if (this.age >= DURATION) this.done = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
