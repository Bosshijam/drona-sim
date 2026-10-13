import * as THREE from 'three';

// "Boids" = the classic recipe for flocking (birds, fish, drone swarms).
// Each member follows three simple rules using only its nearby neighbours:
//   1. Separation – don't crash into neighbours
//   2. Alignment  – fly the same direction as neighbours
//   3. Cohesion   – stay close to the group
// Together these make realistic group movement with no "leader".

export interface Boid {
  mesh: THREE.Object3D;
  velocity: THREE.Vector3;
}

export interface FlockRules {
  separationDist: number; // metres: closer than this = too close
  viewDist: number; // metres: neighbours further away are ignored
  separation: number; // strength of rule 1
  alignment: number; // strength of rule 2
  cohesion: number; // strength of rule 3
}

const sep = new THREE.Vector3();
const avgVel = new THREE.Vector3();
const centre = new THREE.Vector3();
const diff = new THREE.Vector3();

// Returns the steering push (acceleration, m/s²) for one member, written into `out`.
export function flockForce(self: Boid, flock: Boid[], rules: FlockRules, out: THREE.Vector3): THREE.Vector3 {
  sep.set(0, 0, 0);
  avgVel.set(0, 0, 0);
  centre.set(0, 0, 0);
  let neighbours = 0;

  for (const other of flock) {
    if (other === self) continue;
    const d = self.mesh.position.distanceTo(other.mesh.position);
    if (d > rules.viewDist) continue;
    neighbours++;
    avgVel.add(other.velocity);
    centre.add(other.mesh.position);
    if (d < rules.separationDist && d > 0) {
      // Push away; the closer the neighbour, the harder the push.
      diff.subVectors(self.mesh.position, other.mesh.position).divideScalar(d * d);
      sep.add(diff);
    }
  }

  out.set(0, 0, 0);
  if (neighbours > 0) {
    avgVel.divideScalar(neighbours);
    centre.divideScalar(neighbours);
    out.addScaledVector(avgVel.sub(self.velocity), rules.alignment);
    out.addScaledVector(centre.sub(self.mesh.position), rules.cohesion);
  }
  out.addScaledVector(sep, rules.separation);
  return out;
}
