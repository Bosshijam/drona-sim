import * as THREE from 'three';

// 3D models for every threat, built from simple shapes.
// All models have their nose pointing along +Z.
// NOTE: models are drawn larger than real life so a beginner can see them from far away.
// Later features can switch to true scale + zoom optics.

export interface MultirotorModel {
  group: THREE.Group;
  rotors: THREE.Object3D[];
}

// A 4-rotor drone. size 1 is about 0.6 m across.
export function createMultirotorModel(size: number, bodyColor: string): MultirotorModel {
  const S = size;
  const group = new THREE.Group();
  const rotors: THREE.Object3D[] = [];

  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.5, metalness: 0.3 });
  const armMat = new THREE.MeshStandardMaterial({ color: '#1c1f22', roughness: 0.6 });
  const rotorMat = new THREE.MeshStandardMaterial({
    color: '#888888', transparent: true, opacity: 0.45, side: THREE.DoubleSide,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22 * S, 0.08 * S, 0.22 * S), bodyMat);
  body.castShadow = true;
  group.add(body);

  // Two crossed arms forming an "X".
  for (const angle of [Math.PI / 4, -Math.PI / 4]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.6 * S, 0.025 * S, 0.035 * S), armMat);
    arm.rotation.y = angle;
    arm.castShadow = true;
    group.add(arm);
  }

  // Four motors with spinning rotor blades at the arm tips.
  const tip = 0.3 * S * Math.SQRT1_2;
  for (const [x, z] of [[tip, tip], [-tip, tip], [tip, -tip], [-tip, -tip]]) {
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * S, 0.03 * S, 0.05 * S, 10), armMat);
    motor.position.set(x, 0.03 * S, z);
    group.add(motor);

    const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.26 * S, 0.004 * S, 0.025 * S), rotorMat);
    rotor.position.set(x, 0.06 * S, z);
    group.add(rotor);
    rotors.push(rotor);
  }

  // Red (left) and green (right) nav lights at the front.
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.02 * S), new THREE.MeshBasicMaterial({ color: 'red' }));
  red.position.set(0.11 * S, 0, 0.11 * S);
  const green = new THREE.Mesh(new THREE.SphereGeometry(0.02 * S), new THREE.MeshBasicMaterial({ color: 'lime' }));
  green.position.set(-0.11 * S, 0, 0.11 * S);
  group.add(red, green);

  return { group, rotors };
}

// Spin rotor blades (alternating directions like a real quad).
export function spinRotors(rotors: THREE.Object3D[], dt: number): void {
  rotors.forEach((r, i) => (r.rotation.y += dt * 60 * (i % 2 ? 1 : -1)));
}

export interface FixedWingModel {
  group: THREE.Group;
  propeller: THREE.Object3D;
}

// A small fixed-wing "loitering munition": thin body, straight wings, tail, rear propeller.
export function createFixedWingModel(): FixedWingModel {
  const S = 1.6;
  const group = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: '#7d8577', roughness: 0.6, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2a2d2a', roughness: 0.7 });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    group.add(m);
    return m;
  };

  // Body: a cylinder lying along Z, with a pointed nose (warhead) at the front.
  add(new THREE.CylinderGeometry(0.12 * S, 0.1 * S, 2.2 * S, 12).rotateX(Math.PI / 2), skin, 0, 0, 0);
  add(new THREE.ConeGeometry(0.12 * S, 0.4 * S, 12).rotateX(Math.PI / 2), dark, 0, 0, 1.3 * S);

  // Main wings, tail fin and tail plane.
  add(new THREE.BoxGeometry(2.6 * S, 0.04 * S, 0.4 * S), skin, 0, 0.05 * S, 0.2 * S);
  add(new THREE.BoxGeometry(0.04 * S, 0.4 * S, 0.35 * S), skin, 0, 0.2 * S, -0.95 * S);
  add(new THREE.BoxGeometry(0.9 * S, 0.03 * S, 0.25 * S), skin, 0, 0.02 * S, -0.95 * S);

  // Propeller at the back (pushes the plane forward).
  const propeller = add(new THREE.BoxGeometry(0.6 * S, 0.06 * S, 0.02 * S), dark, 0, 0, -1.15 * S);

  return { group, propeller };
}

export interface BirdModel {
  group: THREE.Group;
  leftWing: THREE.Object3D;
  rightWing: THREE.Object3D;
}

// A large bird (kite/eagle size, ~1.8 m wingspan) with flapping wings.
export function createBirdModel(): BirdModel {
  const S = 2;
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#3a322b', roughness: 1 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.12 * S, 8, 6), mat);
  body.scale.set(0.8, 0.7, 2); // stretch the sphere into a body shape
  group.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.07 * S, 8, 6), mat);
  head.position.set(0, 0.03 * S, 0.27 * S);
  group.add(head);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16 * S, 0.01 * S, 0.16 * S), mat);
  tail.position.z = -0.3 * S;
  group.add(tail);

  // Each wing hangs from a "shoulder" pivot, so rotating the pivot flaps the wing.
  const makeWing = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.x = side * 0.06 * S;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.42 * S, 0.01 * S, 0.18 * S), mat);
    wing.position.x = side * 0.21 * S;
    pivot.add(wing);
    group.add(pivot);
    return pivot;
  };

  return { group, leftWing: makeWing(1), rightWing: makeWing(-1) };
}
