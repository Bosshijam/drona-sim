import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { terrainHeight } from './terrain';
import { camoPaintTexture, radarPanelTexture } from './textures';

// An S-400 "Triumf" surface-to-air missile battery (in Indian service: "Sudarshan Chakra"),
// deployed just outside the post, in front and to the right, next to the post's own radar.
//
//   - 3 launchers (5P85 TEL): 4 missile tubes each, raised upright, ready to fire
//   - 92N6 engagement radar: big square panel that scans a sector
//   - 96L6 acquisition radar: panel on a tall mast, spins all the way round
//   - 55K6 command post: the battery's control cabin
//
// Every vehicle sits on an 8x8 MAZ-543 style truck. Trucks face -Z (the threat direction) unless rotated.

const mat = {
  camo: new THREE.MeshStandardMaterial({ map: camoPaintTexture(), roughness: 0.85, metalness: 0 }),
  green: new THREE.MeshStandardMaterial({ color: '#5c6744', roughness: 0.8, metalness: 0 }),
  tube: new THREE.MeshStandardMaterial({ color: '#6d7752', roughness: 0.7, metalness: 0 }),
  dark: new THREE.MeshStandardMaterial({ color: '#30332b', roughness: 0.6, metalness: 0.3 }),
  tyre: new THREE.MeshStandardMaterial({ color: '#191919', roughness: 0.95 }),
  glass: new THREE.MeshStandardMaterial({ color: '#1c2a30', roughness: 0.1, metalness: 0.9 }),
  panel: new THREE.MeshStandardMaterial({ map: radarPanelTexture(), roughness: 0.55, metalness: 0.2, color: '#a9ad9f' }),
  wire: new THREE.LineBasicMaterial({ color: '#2a2a2a' }),
};
const camoTex = mat.camo.map!;
camoTex.repeat.set(0.35, 0.35); // big patches, like real paint

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function beam(a: THREE.Vector3, b: THREE.Vector3, thickness: number, material: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = mesh(new THREE.BoxGeometry(thickness, thickness, dir.length()), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  return m;
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const WHEEL_R = 0.78;
const wheelGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.5, 20).rotateZ(Math.PI / 2);
const hubGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.54, 10).rotateZ(Math.PI / 2);

// 8-wheel heavy truck (like the MAZ-543): long frame, 4 axles, two small cabs either side of the engine.
// Returns the group; the flat deck behind the cabs is at y = DECK.
const DECK = 1.75;
function truck(length: number): THREE.Group {
  const g = new THREE.Group();
  const front = -length / 2;
  g.add(mesh(new THREE.BoxGeometry(2.3, 0.45, length - 0.4), mat.dark, 0, 1.25, 0)); // frame
  g.add(mesh(new THREE.BoxGeometry(2.9, 0.12, length - 2.6), mat.camo, 0, DECK - 0.06, 1)); // deck

  // Wheels and mudguards on 4 axles (2 at the front, 2 at the back).
  for (const z of [front + 1.6, front + 3.4, -front - 3.4, -front - 1.6]) {
    for (const x of [-1.25, 1.25]) {
      g.add(mesh(wheelGeo, mat.tyre, x, WHEEL_R, z));
      g.add(mesh(hubGeo, mat.green, x, WHEEL_R, z));
    }
  }
  for (const [z0, z1] of [[front + 0.7, front + 4.3], [-front - 4.3, -front - 0.7]]) {
    for (const x of [-1.3, 1.3]) g.add(mesh(new THREE.BoxGeometry(0.62, 0.08, z1 - z0), mat.green, x, 1.65, (z0 + z1) / 2));
  }

  // Split cabs with the engine between them; dark windscreens on the front.
  for (const x of [-0.98, 0.98]) {
    g.add(mesh(new RoundedBoxGeometry(0.95, 1.25, 2.1, 2, 0.12), mat.camo, x, 2.1, front + 1.15));
    g.add(mesh(new THREE.BoxGeometry(0.75, 0.48, 0.04), mat.glass, x, 2.38, front + 0.09));
    g.add(mesh(new THREE.BoxGeometry(0.04, 0.42, 0.9), mat.glass, x + Math.sign(x) * 0.48, 2.38, front + 0.9));
  }
  g.add(mesh(new THREE.BoxGeometry(0.95, 0.9, 2.2), mat.camo, 0, 1.92, front + 1.2)); // engine cover
  g.add(mesh(new THREE.BoxGeometry(2.6, 0.35, 0.3), mat.dark, 0, 1.0, front + 0.05)); // bumper
  return g;
}

// 5P85 transporter-erector-launcher: 4 missile canisters on an arm hinged at the back of the truck.
// The arm (userData.erector) is raised from flat to upright by updateS400.
function launcher(): THREE.Group {
  const L = 12;
  const g = truck(L);
  const pivot = new THREE.Group();
  pivot.position.set(0, DECK + 0.3, L / 2 - 0.4);
  pivot.userData.erector = true;
  pivot.userData.caps = []; // front covers of the 4 tubes; a cover is blown off when its missile fires
  g.add(pivot);

  const TUBE_LEN = 7.6;
  const tubeGeo = new THREE.CylinderGeometry(0.33, 0.33, TUBE_LEN, 18).rotateX(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.12, 18).rotateX(Math.PI / 2);
  for (const x of [-0.37, 0.37]) {
    for (const y of [0.45, 1.19]) {
      pivot.add(mesh(tubeGeo, mat.tube, x, y, -TUBE_LEN / 2 - 0.2));
      const cap = mesh(capGeo, mat.dark, x, y, -TUBE_LEN - 0.22); // front cover
      pivot.add(cap);
      pivot.userData.caps.push(cap);
      pivot.add(mesh(capGeo, mat.dark, x, y, -0.18)); // rear cover
    }
  }
  // Clamping bands around the bundle, and the arm underneath.
  for (const z of [-1.2, -3.8, -6.4]) pivot.add(mesh(new THREE.BoxGeometry(1.55, 1.55, 0.16), mat.green, 0, 0.82, z));
  for (const x of [-0.6, 0.6]) pivot.add(mesh(new THREE.BoxGeometry(0.18, 0.22, TUBE_LEN), mat.dark, x, -0.05, -TUBE_LEN / 2));

  // Jacks at the back that steady the truck when the tubes are raised.
  for (const x of [-1.35, 1.35]) {
    g.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, DECK, 8), mat.dark, x, DECK / 2, L / 2 - 0.5));
    g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12), mat.dark, x, 0.03, L / 2 - 0.5));
  }
  return g;
}

// 92N6 engagement radar ("Grave Stone"): a big square panel on a turntable at the back.
function engagementRadar(): THREE.Group {
  const L = 11.5;
  const g = truck(L);
  g.add(mesh(new RoundedBoxGeometry(2.6, 1.7, 3.6, 2, 0.08), mat.camo, 0, DECK + 0.85, -1.4)); // equipment cabin
  g.add(mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.45, 24), mat.dark, 0, DECK + 0.22, 3.2)); // turntable

  const head = new THREE.Group();
  head.position.set(0, DECK + 0.45, 3.2);
  head.userData.sectorScan = true; // swings left and right, see updateS400
  const panel = new THREE.Group();
  panel.position.set(0, 2.4, 0);
  panel.rotation.x = 0.3; // leans back to look up into the sky
  const face = mesh(new THREE.BoxGeometry(4.2, 4.2, 0.12), mat.panel, 0, 0, -0.2);
  panel.add(face, mesh(new THREE.BoxGeometry(4.4, 4.4, 0.35), mat.camo, 0, 0, 0.05));
  for (const x of [-1.4, 0, 1.4]) panel.add(mesh(new THREE.BoxGeometry(0.15, 4.2, 0.3), mat.dark, x, 0, 0.35)); // back ribs
  head.add(panel);
  head.add(beam(v(-0.9, 0, 0.6), v(-0.9, 1.6, 0.9), 0.18, mat.dark), beam(v(0.9, 0, 0.6), v(0.9, 1.6, 0.9), 0.18, mat.dark));
  g.add(head);
  return g;
}

// 96L6 acquisition radar: a long panel on top of a tall mast that keeps turning (360° search).
function acquisitionRadar(): THREE.Group {
  const L = 10.5;
  const g = truck(L);
  g.add(mesh(new RoundedBoxGeometry(2.6, 2.0, 5.5, 2, 0.08), mat.camo, 0, DECK + 1.0, 1.6)); // shelter
  const MAST = 12;
  g.add(mesh(new THREE.CylinderGeometry(0.18, 0.28, MAST - DECK, 12), mat.green, 0, (MAST + DECK) / 2 + 1, 2.4));

  const head = new THREE.Group();
  head.position.set(0, MAST + 1, 2.4);
  head.userData.spin = true;
  head.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.5, 14), mat.dark, 0, 0, 0));
  const panel = mesh(new THREE.BoxGeometry(5.5, 2.2, 0.2), mat.panel, 0, 1.2, 0.2);
  panel.rotation.x = -0.25;
  head.add(panel, mesh(new THREE.BoxGeometry(5.6, 0.2, 0.6), mat.dark, 0, 0.2, 0.4));
  g.add(head);

  // Guy wires holding the mast steady.
  const top = v(0, MAST - 1, 2.4);
  for (const a of [0.6, 2.7, 4.8]) {
    const anchor = v(Math.cos(a) * 7, -0.1, 2.4 + Math.sin(a) * 7);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([top, anchor]), mat.wire));
  }
  return g;
}

// 55K6 command post: a large shelter full of operator consoles, with radio antennas.
function commandPost(): THREE.Group {
  const L = 11;
  const g = truck(L);
  g.add(mesh(new RoundedBoxGeometry(2.8, 2.5, 7.2, 2, 0.1), mat.camo, 0, DECK + 1.25, 1.2));
  g.add(mesh(new THREE.BoxGeometry(0.9, 1.6, 0.05), mat.dark, 1.41, DECK + 1.1, 2.5)); // side door
  for (const z of [-1.8, 4.2]) {
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.04, 4, 6), mat.dark, 1.1, DECK + 4.5, z)); // whip antennas
  }
  const dish = mesh(new THREE.SphereGeometry(0.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3), mat.panel, -0.8, DECK + 2.9, 3.6);
  dish.rotation.x = -1.0;
  g.add(dish);
  g.add(mesh(new RoundedBoxGeometry(1.6, 1.0, 1.0, 2, 0.08), mat.green, -0.9, 0.5, L / 2 + 1.6)); // power generator
  return g;
}

// Place a vehicle on the ground at (x, z), turned by heading (radians).
function place(obj: THREE.Group, x: number, z: number, heading: number): THREE.Group {
  obj.position.set(x, terrainHeight(x, z), z);
  obj.rotation.y = heading;
  return obj;
}

export function createS400Battery(): THREE.Group {
  const battery = new THREE.Group();
  battery.name = 's400';
  battery.add(
    place(engagementRadar(), 36, -30, -0.35),
    place(acquisitionRadar(), 52, -12, -0.6),
    place(commandPost(), 36, -6, 0.1),
    place(launcher(), 24, -54, 0.15),
    place(launcher(), 42, -52, -0.3),
    place(launcher(), 56, -36, -0.7),
  );
  battery.userData.time = 0;
  battery.userData.erectors = [] as THREE.Object3D[];
  battery.traverse((o) => {
    if (o.userData.erector) battery.userData.erectors.push(o);
  });
  resetS400Missiles(battery);
  return battery;
}

// ---------- Firing ----------

const MISSILES_PER_LAUNCHER = 4;

function erectors(battery: THREE.Group): THREE.Object3D[] {
  return battery.userData.erectors;
}

// Reload every launcher (new scenario).
export function resetS400Missiles(battery: THREE.Group): void {
  for (const e of erectors(battery)) {
    e.userData.left = MISSILES_PER_LAUNCHER;
    for (const cap of e.userData.caps as THREE.Object3D[]) cap.visible = true;
  }
}

export function s400MissilesLeft(battery: THREE.Group): number {
  return erectors(battery).reduce((sum, e) => sum + e.userData.left, 0);
}

// Can't fire until the tubes are standing upright.
export function s400Ready(battery: THREE.Group): boolean {
  return battery.userData.time >= 2 + RAISE_TIME;
}

// Use up one missile from the fullest launcher. Returns the top of its tube and the
// direction it points (straight up), or null if all 12 are gone.
export function takeS400Missile(battery: THREE.Group): { start: THREE.Vector3; direction: THREE.Vector3 } | null {
  const launcher = erectors(battery).reduce((best, e) => (e.userData.left > best.userData.left ? e : best));
  if (launcher.userData.left === 0) return null;
  const cap: THREE.Object3D = launcher.userData.caps[--launcher.userData.left];
  cap.visible = false;
  const start = cap.getWorldPosition(new THREE.Vector3());
  const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(launcher.getWorldQuaternion(new THREE.Quaternion()));
  return { start: start.addScaledVector(direction, 4), direction };
}

const RAISED = Math.PI / 2 - 0.02; // canisters stand (almost) straight up for launch
const RAISE_TIME = 12; // seconds the launchers take to raise their canisters

// Called every frame: launchers raise their tubes, radars scan.
export function updateS400(battery: THREE.Group, dt: number): void {
  battery.userData.time += dt;
  const t: number = battery.userData.time;
  battery.traverse((o) => {
    if (o.userData.erector) o.rotation.x = RAISED * THREE.MathUtils.smootherstep(t, 2, 2 + RAISE_TIME);
    if (o.userData.sectorScan) o.rotation.y = Math.sin(t * 0.6) * 0.6; // ±35° sector
    if (o.userData.spin) o.rotation.y += dt * 1.2;
  });
}
