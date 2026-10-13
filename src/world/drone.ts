import * as THREE from 'three';

// A simple quadcopter model plus the logic that flies it toward the defence post.
export class Drone {
  readonly mesh = new THREE.Group();
  readonly velocity = new THREE.Vector3();

  private rotors: THREE.Mesh[] = [];
  private target: THREE.Vector3;
  private startPos: THREE.Vector3;
  private speed: number; // metres per second
  private time = 0;

  constructor(start: THREE.Vector3, target: THREE.Vector3, speed = 22) {
    this.startPos = start.clone();
    this.target = target.clone();
    this.speed = speed;
    this.buildModel();
    this.reset();
  }

  private buildModel(): void {
    const bodyMat = new THREE.MeshStandardMaterial({ color: '#2b2f33', roughness: 0.5, metalness: 0.3 });
    const armMat = new THREE.MeshStandardMaterial({ color: '#1c1f22', roughness: 0.6 });
    const rotorMat = new THREE.MeshStandardMaterial({
      color: '#888888', transparent: true, opacity: 0.45, side: THREE.DoubleSide,
    });

    // Real small drones are ~0.5 m wide. We draw it 3x bigger so a beginner can
    // actually see it from far away. (Later features can use true scale + zoom optics.)
    const S = 3;

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22 * S, 0.08 * S, 0.22 * S), bodyMat);
    body.castShadow = true;
    this.mesh.add(body);

    // Small payload / camera pod under the body.
    const pod = new THREE.Mesh(new THREE.SphereGeometry(0.05 * S, 12, 8), bodyMat);
    pod.position.y = -0.06 * S;
    this.mesh.add(pod);

    // Two crossed arms forming an "X".
    for (const angle of [Math.PI / 4, -Math.PI / 4]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.6 * S, 0.025 * S, 0.035 * S), armMat);
      arm.rotation.y = angle;
      arm.castShadow = true;
      this.mesh.add(arm);
    }

    // Four motors with spinning rotor discs at the arm tips.
    const tip = 0.3 * S * Math.SQRT1_2;
    for (const [x, z] of [[tip, tip], [-tip, tip], [tip, -tip], [-tip, -tip]]) {
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * S, 0.03 * S, 0.05 * S, 10), armMat);
      motor.position.set(x, 0.03 * S, z);
      this.mesh.add(motor);

      const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.26 * S, 0.004 * S, 0.025 * S), rotorMat);
      rotor.position.set(x, 0.06 * S, z);
      this.mesh.add(rotor);
      this.rotors.push(rotor);
    }

    // Small red/green nav lights so it reads as a drone.
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.02 * S), new THREE.MeshBasicMaterial({ color: 'red' }));
    red.position.set(-0.11 * S, 0, -0.11 * S);
    const green = new THREE.Mesh(new THREE.SphereGeometry(0.02 * S), new THREE.MeshBasicMaterial({ color: 'lime' }));
    green.position.set(0.11 * S, 0, -0.11 * S);
    this.mesh.add(red, green);
  }

  // Put the drone back at its start point.
  reset(): void {
    this.mesh.position.copy(this.startPos);
    this.time = 0;
  }

  // True once the drone has reached the post.
  get arrived(): boolean {
    return this.mesh.position.distanceTo(this.target) < 3;
  }

  // Move the drone one step. dt = seconds since the last frame.
  update(dt: number): void {
    this.time += dt;

    // Spin the rotors (fast, alternating directions like a real quad).
    this.rotors.forEach((r, i) => (r.rotation.y += dt * 60 * (i % 2 ? 1 : -1)));

    if (this.arrived) {
      this.velocity.set(0, 0, 0);
      return;
    }

    // Direction from the drone to the target, scaled to our speed.
    const dir = new THREE.Vector3().subVectors(this.target, this.mesh.position).normalize();
    this.velocity.copy(dir).multiplyScalar(this.speed);

    // A little side-to-side weave and bobbing so it does not look like a rail.
    this.velocity.x += Math.sin(this.time * 0.7) * 3;
    this.velocity.y += Math.sin(this.time * 1.9) * 0.8;

    this.mesh.position.addScaledVector(this.velocity, dt);

    // Point the nose along the flight path and tilt forward like a real quad.
    const heading = Math.atan2(this.velocity.x, this.velocity.z);
    this.mesh.rotation.set(0, heading + Math.PI, 0);
    this.mesh.rotateX(-0.25);
  }
}
