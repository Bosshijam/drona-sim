import * as THREE from 'three';
import { terrainHeight, hash2, TERRAIN_SIZE } from './terrain';
import { Rng } from '../scenario/random';

const TREE_COUNT = 2200;
const BUSH_COUNT = 3000;
const CLEAR_RADIUS = 70; // keep the ground around the post open (clear field of fire)

// Scattered trees and bushes. They give the landscape depth, and in fog you can
// see them fade with distance, which makes the fog read as real.
// InstancedMesh draws thousands of copies of one shape in a single step, so it stays fast.
export function createVegetation(): THREE.Group {
  const group = new THREE.Group();
  const rng = new Rng(2026); // fixed seed: the forest is the same every time

  // Pick a spot: trees grow in patches (where the patch pattern is high).
  const spot = (): THREE.Vector3 => {
    for (;;) {
      const x = rng.range(-TERRAIN_SIZE / 2 + 20, TERRAIN_SIZE / 2 - 20);
      const z = rng.range(-TERRAIN_SIZE / 2 + 20, TERRAIN_SIZE / 2 - 20);
      if (Math.hypot(x, z) < CLEAR_RADIUS) continue;
      const patch = Math.sin(x * 0.009 + 0.5) * Math.cos(z * 0.011 - 0.8) + (hash2(x, z) - 0.5) * 0.6;
      if (patch < 0.15) continue;
      return new THREE.Vector3(x, terrainHeight(x, z), z);
    }
  };

  const dummy = new THREE.Object3D(); // helper to build each copy's position/size/rotation
  const tint = new THREE.Color();

  // --- Trees: trunk + cone-shaped crown ---
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6).translate(0, 1.2, 0);
  const crownGeo = new THREE.ConeGeometry(1.9, 5.5, 7).translate(0, 4.6, 0);
  const trunks = new THREE.InstancedMesh(
    trunkGeo, new THREE.MeshStandardMaterial({ color: '#4a3a2a', roughness: 1 }), TREE_COUNT,
  );
  const crowns = new THREE.InstancedMesh(
    crownGeo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), TREE_COUNT,
  );
  for (let i = 0; i < TREE_COUNT; i++) {
    const p = spot();
    const size = rng.range(0.7, 1.6);
    dummy.position.copy(p);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(size, size * rng.range(0.85, 1.25), size);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crowns.setMatrixAt(i, dummy.matrix);
    crowns.setColorAt(i, tint.set('#2f4a26').multiplyScalar(rng.range(0.75, 1.2)));
  }

  // --- Bushes: low lumpy shapes ---
  const bushes = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }),
    BUSH_COUNT,
  );
  for (let i = 0; i < BUSH_COUNT; i++) {
    const p = spot();
    const size = rng.range(0.5, 1.4);
    dummy.position.set(p.x, p.y + size * 0.3, p.z);
    dummy.rotation.set(rng.range(0, 3), rng.range(0, 3), 0);
    dummy.scale.set(size * 1.3, size * 0.8, size * 1.3);
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
    bushes.setColorAt(i, tint.set('#4d5e30').multiplyScalar(rng.range(0.7, 1.15)));
  }

  group.add(trunks, crowns, bushes);
  return group;
}
