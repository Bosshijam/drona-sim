import * as THREE from 'three';
// RoundedBoxGeometry ships inside the three package (examples folder), so it is not a new library.
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Rng } from '../scenario/random';
import {
  sandbagTexture, hescoTexture, dirtTexture, woodTexture, corrugatedTexture, camoNetTexture,
  canvasClothTexture, crateTexture, flagTexture, radarPanelTexture,
} from './textures';

// A forward operating post, centred at (0, 0, 0) and facing -Z (where threats come from).
//
// Layout (seen from above, threats come from the top):
//
//        ~~~~~~~~~~~~ razor wire ~~~~~~~~~~~~
//       ##################################   <- HESCO barrier wall
//       #  TOWER        MG NEST     RADAR  #
//       #          FLAG                    #
//       #                         JAMMER   #
//       #  DRUMS  BUNKER           TENT    #
//       #            (camera)   GENERATOR  #
//       ##############      ##############   <- entrance at the back

export const COMPOUND_HALF_SIZE = 18; // the wall is 36 m x 36 m
export const MG_POSITION = new THREE.Vector3(0, 0, -15); // machine-gun nest

// Areas a soldier cannot walk through (x/z boxes, in metres). Keep in sync with the layout below.
export interface Box2 { minX: number; maxX: number; minZ: number; maxZ: number }
const box = (x: number, z: number, hx: number, hz: number): Box2 => ({ minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz });
export const POST_OBSTACLES: Box2[] = [
  box(-12, 9, 2.9, 2.4), // bunker
  box(10, 7, 2.4, 3.2), // tent
  box(13, -12, 1.8, 2.4), // radar trailer
  box(14, -3, 1.3, 1.3), // jammer mast
  box(-14, -14, 2.0, 2.0), // watchtower legs
  box(12, 13, 0.8, 0.5), // generator
  box(-15.4, 3.6, 0.9, 0.9), // drums
];
// The MG nest's sandbag ring: a soldier can only get in or out through the gap at the back.
export const NEST_RING = { inner: 1.75, outer: 2.6, gapHalfAngle: 0.7 };

const rng = new Rng(7);

// ---------- Shared materials ----------
const mat = {
  sandbag: new THREE.MeshStandardMaterial({ map: sandbagTexture(), roughness: 1 }),
  hesco: new THREE.MeshStandardMaterial({ map: hescoTexture(), roughness: 0.95 }),
  dirt: new THREE.MeshStandardMaterial({ map: dirtTexture(), roughness: 1 }),
  wood: new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.9 }),
  tin: new THREE.MeshStandardMaterial({ map: corrugatedTexture(), roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide }),
  olive: new THREE.MeshStandardMaterial({ color: '#4b5320', roughness: 0.7, metalness: 0.2 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: '#2a2c2a', roughness: 0.45, metalness: 0.7 }),
  steel: new THREE.MeshStandardMaterial({ color: '#8a8d88', roughness: 0.35, metalness: 0.8 }),
  rubber: new THREE.MeshStandardMaterial({ color: '#1b1b1b', roughness: 0.9 }),
  lightGrey: new THREE.MeshStandardMaterial({ color: '#c3c6bf', roughness: 0.5, metalness: 0.3 }),
  shadowBlack: new THREE.MeshBasicMaterial({ color: '#0b0b0a' }),
};

// ---------- Small helpers ----------

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// A straight beam (box) from point a to point b.
function beam(a: THREE.Vector3, b: THREE.Vector3, thickness: number, material: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const m = mesh(new THREE.BoxGeometry(thickness, thickness, dir.length()), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  return m;
}

// Collects many sandbags and draws them all as ONE InstancedMesh (fast).
class SandbagBuilder {
  private matrices: THREE.Matrix4[] = [];
  private static geo = new RoundedBoxGeometry(0.6, 0.2, 0.34, 2, 0.07);
  private static BAG_LENGTH = 0.58;
  private static BAG_HEIGHT = 0.19;

  private add(x: number, y: number, z: number, rotY: number): void {
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(rng.range(-0.04, 0.04), rotY + rng.range(-0.06, 0.06), rng.range(-0.04, 0.04)),
    );
    const s = new THREE.Vector3(rng.range(0.94, 1.06), rng.range(0.9, 1.1), rng.range(0.94, 1.06));
    this.matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, s));
  }

  // A straight wall from (x0, z0) to (x1, z1). Each layer is shifted half a bag, like bricks.
  wall(x0: number, z0: number, x1: number, z1: number, layers: number, y0 = 0): this {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const rotY = Math.atan2(-dz, dx);
    const n = Math.max(1, Math.floor(len / SandbagBuilder.BAG_LENGTH));
    for (let l = 0; l < layers; l++) {
      const shift = (l % 2) * 0.5;
      for (let i = 0; i < n - (l % 2); i++) {
        const t = (i + 0.5 + shift) / n;
        this.add(x0 + dx * t, y0 + SandbagBuilder.BAG_HEIGHT * (l + 0.5), z0 + dz * t, rotY);
      }
    }
    return this;
  }

  // A curved wall around (cx, cz), from angle a0 to a1 (radians).
  arc(cx: number, cz: number, r: number, a0: number, a1: number, layers: number, y0 = 0): this {
    const n = Math.max(1, Math.floor((r * Math.abs(a1 - a0)) / SandbagBuilder.BAG_LENGTH));
    for (let l = 0; l < layers; l++) {
      for (let i = 0; i < n; i++) {
        const a = a0 + ((i + 0.5 + (l % 2) * 0.5) / n) * (a1 - a0);
        if ((l % 2) && i === n - 1) continue;
        this.add(cx + Math.cos(a) * r, y0 + SandbagBuilder.BAG_HEIGHT * (l + 0.5), cz + Math.sin(a) * r,
          Math.atan2(-Math.cos(a), -Math.sin(a)));
      }
    }
    return this;
  }

  // Fill a flat rectangle with bags (for roofs).
  fill(x0: number, z0: number, x1: number, z1: number, y: number): this {
    for (let z = z0 + 0.17; z < z1; z += 0.34) {
      for (let x = x0 + 0.3; x < x1; x += 0.6) this.add(x, y, z, 0);
    }
    return this;
  }

  build(): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(SandbagBuilder.geo, mat.sandbag, this.matrices.length);
    const tint = new THREE.Color();
    this.matrices.forEach((m, i) => {
      im.setMatrixAt(i, m);
      im.setColorAt(i, tint.setScalar(rng.range(0.82, 1.08))); // each bag slightly different
    });
    im.castShadow = true;
    im.receiveShadow = true;
    return im;
  }
}

// ---------- Structures ----------

// HESCO bastion: the standard wire-mesh cages filled with earth, forming the outer wall.
function createPerimeter(): THREE.Group {
  const g = new THREE.Group();
  const H = COMPOUND_HALF_SIZE;
  const SIZE = 1.06;
  const positions: [number, number][] = [];
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / SIZE);
    for (let i = 0; i < n; i++) positions.push([x0 + ((x1 - x0) * (i + 0.5)) / n, z0 + ((z1 - z0) * (i + 0.5)) / n]);
  };
  line(-H, -H, H, -H); // front
  line(-H, -H + SIZE, -H, H); // left
  line(H, -H + SIZE, H, H); // right
  line(-H + SIZE, H, -2.5, H); // back, left of the entrance
  line(2.5, H, H - SIZE, H); // back, right of the entrance

  // Box faces: +x, -x, top, bottom, +z, -z.
  const materials = [mat.hesco, mat.hesco, mat.dirt, mat.dirt, mat.hesco, mat.hesco];
  const cages = new THREE.InstancedMesh(new THREE.BoxGeometry(SIZE, 1.37, SIZE), materials, positions.length);
  const m = new THREE.Matrix4();
  positions.forEach(([x, z], i) => {
    const h = rng.range(0.96, 1.04);
    m.compose(
      new THREE.Vector3(x, 0.685 * h, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(-0.02, 0.02), 0)),
      new THREE.Vector3(1, h, 1),
    );
    cages.setMatrixAt(i, m);
  });
  cages.castShadow = true;
  cages.receiveShadow = true;
  g.add(cages);

  // Razor (concertina) wire: rows of coils outside the wall.
  const coil = new THREE.TorusGeometry(0.45, 0.012, 3, 16);
  const coils: THREE.Matrix4[] = [];
  const wireLine = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const along = Math.atan2(-(z1 - z0), x1 - x0);
    const side = new THREE.Vector3(-(z1 - z0), 0, x1 - x0).normalize();
    for (let d = 0; d < len; d += 0.2) {
      const px = x0 + ((x1 - x0) * d) / len;
      const pz = z0 + ((z1 - z0) * d) / len;
      // Two coils on the ground, one on top (the standard "triple" layout).
      for (const [off, y] of [[-0.45, 0.45], [0.45, 0.45], [0, 1.15]]) {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.25, 0.25), along + Math.PI / 2, 0));
        coils.push(new THREE.Matrix4().compose(
          new THREE.Vector3(px + side.x * off, y, pz + side.z * off), q, new THREE.Vector3(1, 1, 1),
        ));
      }
    }
  };
  const W = H + 3;
  wireLine(-W, -W, W, -W);
  wireLine(-W, -W, -W, H);
  wireLine(W, -W, W, H);
  const wire = new THREE.InstancedMesh(coil, mat.steel, coils.length);
  coils.forEach((mm, i) => wire.setMatrixAt(i, mm));
  g.add(wire);

  // Packed-earth ground inside the compound.
  const dirtTex = dirtTexture().clone();
  dirtTex.repeat.set(14, 14);
  dirtTex.needsUpdate = true;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(H * 2, H * 2).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: dirtTex, roughness: 1 }),
  );
  ground.position.y = 0.03;
  ground.receiveShadow = true;
  g.add(ground);
  return g;
}

// Sandbagged machine-gun nest at the front wall, under camouflage netting.
function createMgNest(): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(MG_POSITION);

  // Horseshoe of sandbags, open at the back. Two rows thick.
  const bags = new SandbagBuilder();
  const gap = 0.7; // radians left open at the rear (+Z)
  bags.arc(0, 0, 2.0, Math.PI / 2 + gap, Math.PI / 2 + Math.PI * 2 - gap, 6);
  bags.arc(0, 0, 2.36, Math.PI / 2 + gap, Math.PI / 2 + Math.PI * 2 - gap, 5);
  g.add(bags.build());

  // Machine gun on a tripod, pointing at the threat direction.
  const gun = new THREE.Group();
  gun.position.set(0, 1.1, -0.9);
  for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
    gun.add(beam(new THREE.Vector3(0, 0, 0), new THREE.Vector3(Math.sin(a) * 0.6, -1.1, Math.cos(a) * 0.6 - 0.2), 0.04, mat.darkMetal));
  }
  gun.add(mesh(new THREE.BoxGeometry(0.1, 0.14, 0.55), mat.darkMetal, 0, 0.12, -0.05)); // receiver
  gun.add(mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.75, 10).rotateX(Math.PI / 2), mat.darkMetal, 0, 0.14, -0.7)); // barrel
  gun.add(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 10).rotateX(Math.PI / 2), mat.darkMetal, 0, 0.14, -1.1)); // flash hider
  gun.add(mesh(new THREE.BoxGeometry(0.07, 0.12, 0.38), mat.wood, 0, 0.08, 0.38)); // stock
  gun.add(mesh(new THREE.BoxGeometry(0.16, 0.16, 0.22), mat.olive, 0.15, 0.05, 0)); // ammo box
  gun.add(mesh(new THREE.BoxGeometry(0.03, 0.05, 0.03), mat.darkMetal, 0, 0.22, -0.95)); // front sight
  g.add(gun);

  // Camo net held up by four poles.
  for (const [x, z] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.5, 6), mat.wood, x, 1.25, z));
  }
  const netGeo = new THREE.PlaneGeometry(6.4, 6.4, 16, 16).rotateX(-Math.PI / 2);
  const p = netGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const sag = 0.35 * Math.cos((x / 6.4) * Math.PI) * Math.cos((z / 6.4) * Math.PI); // droops between poles
    p.setY(i, -sag + rng.range(-0.05, 0.05));
  }
  netGeo.computeVertexNormals();
  const net = new THREE.Mesh(netGeo, new THREE.MeshStandardMaterial({
    map: camoNetTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1,
    // Light shining through the leaves: keeps the underside dark green instead of black
    // (strength follows the daylight, see updateDefencePost).
    emissive: new THREE.Color('#c8d890'), emissiveMap: camoNetTexture(),
  }));
  net.name = 'camoNet';
  net.position.y = 2.6;
  net.receiveShadow = true;
  g.add(net);

  // Ammo crates beside the nest.
  const crateGeo = new THREE.BoxGeometry(0.8, 0.4, 0.5);
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.8 });
  for (const [x, y, z, r] of [[3.4, 0.2, 1.2, 0.1], [3.5, 0.6, 1.25, -0.05], [3.3, 0.2, 1.8, 0.2], [-3.3, 0.2, 1.5, -0.3]]) {
    const c = mesh(crateGeo, crateMat, x, y, z);
    c.rotation.y = r;
    g.add(c);
  }
  return g;
}

// Timber watchtower with cross-bracing, sandbagged platform, tin roof and ladder.
function createWatchtower(): THREE.Group {
  const g = new THREE.Group();
  g.position.set(-14, 0, -14);
  const H = 6.5; // platform height
  const L = 1.6; // half the leg spacing
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const corners: [number, number][] = [[-L, -L], [L, -L], [L, L], [-L, L]];
  for (const [x, z] of corners) g.add(beam(v(x * 1.08, 0, z * 1.08), v(x, H + 2.2, z), 0.22, mat.wood));

  // X-bracing on every side, in two sections.
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = corners[i];
    const [x1, z1] = corners[(i + 1) % 4];
    for (const [ya, yb] of [[0.4, H / 2], [H / 2, H - 0.2]]) {
      g.add(beam(v(x0, ya, z0), v(x1, yb, z1), 0.1, mat.wood));
      g.add(beam(v(x0, yb, z0), v(x1, ya, z1), 0.1, mat.wood));
    }
  }

  // Platform floor and sandbag parapet.
  g.add(mesh(new THREE.BoxGeometry(3.9, 0.16, 3.9), mat.wood, 0, H, 0));
  const bags = new SandbagBuilder();
  bags.wall(-1.8, -1.8, 1.8, -1.8, 4, H + 0.08)
    .wall(1.8, -1.8, 1.8, 1.8, 4, H + 0.08)
    .wall(-1.8, -1.8, -1.8, 1.8, 4, H + 0.08)
    .wall(-1.8, 1.8, 0.4, 1.8, 4, H + 0.08); // gap at the back for the ladder
  g.add(bags.build());

  // Sloping tin roof.
  const roof = mesh(new THREE.BoxGeometry(4.6, 0.05, 4.6), mat.tin, 0, H + 2.35, 0);
  roof.rotation.x = 0.12;
  g.add(roof);

  // Ladder up the back.
  const ladderBottom = v(1.0, 0, L + 1.3);
  const ladderTop = v(1.0, H, L);
  for (const dx of [-0.25, 0.25]) {
    g.add(beam(ladderBottom.clone().add(v(dx, 0, 0)), ladderTop.clone().add(v(dx, 0.6, 0)), 0.07, mat.wood));
  }
  for (let t = 0.05; t < 1; t += 0.05) {
    const p = ladderBottom.clone().lerp(ladderTop, t);
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.05), mat.wood, p.x, p.y, p.z));
  }

  // Searchlight on the parapet.
  const lamp = mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.35, 12).rotateX(Math.PI / 2), mat.darkMetal, 1.2, H + 1.05, -1.6);
  g.add(lamp);
  return g;
}

// Command bunker: thick sandbag walls, timber-and-tin roof covered with more sandbags.
function createBunker(): THREE.Group {
  const g = new THREE.Group();
  g.position.set(-12, 0, 9);
  const W = 2.6, D = 2.1, LAYERS = 9;
  const bags = new SandbagBuilder();
  bags.wall(-W, -D, W, -D, LAYERS) // front
    .wall(-W, -D, -W, D, LAYERS) // left
    .wall(-W, D, W, D, LAYERS) // back
    .wall(W, -D, W, -0.6, LAYERS) // right, with a door gap
    .wall(W, 0.6, W, D, LAYERS)
    .fill(-W - 0.2, -D - 0.2, W + 0.2, D + 0.2, LAYERS * 0.19 + 0.25); // roof layer
  g.add(bags.build());

  // Dark interior so the gaps between bags don't show the ground behind.
  g.add(mesh(new THREE.BoxGeometry(W * 2 - 0.4, LAYERS * 0.19, D * 2 - 0.4), mat.shadowBlack, 0, (LAYERS * 0.19) / 2, 0));
  // Roof: timber beams + tin sheet under the top sandbags.
  for (let x = -W; x <= W; x += 0.9) g.add(mesh(new THREE.BoxGeometry(0.14, 0.14, D * 2 + 0.6), mat.wood, x, LAYERS * 0.19 + 0.07, 0));
  g.add(mesh(new THREE.BoxGeometry(W * 2 + 0.6, 0.04, D * 2 + 0.6), mat.tin, 0, LAYERS * 0.19 + 0.16, 0));
  // Radio antenna on the roof.
  g.add(mesh(new THREE.CylinderGeometry(0.01, 0.02, 3.5, 6), mat.darkMetal, -1.8, LAYERS * 0.19 + 2, -1.2));
  return g;
}

// Canvas ridge tent.
function createTent(): THREE.Group {
  const g = new THREE.Group();
  g.position.set(10, 0, 7);
  const w = 2.2, wall = 1.5, ridge = 2.9, length = 6;
  const shape = new THREE.Shape();
  shape.moveTo(-w, 0);
  shape.lineTo(w, 0);
  shape.lineTo(w, wall);
  shape.lineTo(0, ridge);
  shape.lineTo(-w, wall);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  geo.translate(0, 0, -length / 2);
  const cloth = canvasClothTexture().clone();
  cloth.repeat.set(0.5, 0.5);
  cloth.needsUpdate = true;
  g.add(mesh(geo, new THREE.MeshStandardMaterial({ map: cloth, roughness: 1 })));
  // Door opening (dark) on the end facing the compound centre.
  const door = mesh(new THREE.PlaneGeometry(1.2, 1.8), mat.shadowBlack, 0, 0.9, -length / 2 - 0.01);
  door.rotation.y = Math.PI;
  g.add(door);
  // Jerry cans by the door.
  const canGeo = new RoundedBoxGeometry(0.17, 0.47, 0.34, 2, 0.03);
  for (let i = 0; i < 3; i++) g.add(mesh(canGeo, mat.olive, -1.6 + i * 0.22, 0.24, -length / 2 - 0.5));
  return g;
}

// Ground surveillance radar on a trailer. Its antenna (named 'radarDish') rotates.
function createRadarTrailer(): THREE.Group {
  const g = new THREE.Group();
  g.position.set(13, 0, -12);
  g.rotation.y = 0.3;
  g.add(mesh(new THREE.BoxGeometry(1.8, 0.35, 3.2), mat.olive, 0, 0.75, 0)); // chassis
  for (const x of [-1.0, 1.0]) {
    g.add(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 18).rotateZ(Math.PI / 2), mat.rubber, x, 0.42, 0.3)); // wheels
  }
  g.add(beam(new THREE.Vector3(0, 0.6, 1.6), new THREE.Vector3(0, 0.35, 2.8), 0.1, mat.darkMetal)); // tow bar
  for (const [x, z] of [[-0.85, -1.4], [0.85, -1.4], [-0.85, 1.4], [0.85, 1.4]]) {
    g.add(beam(new THREE.Vector3(x, 0.7, z), new THREE.Vector3(x * 1.5, 0.02, z * 1.1), 0.07, mat.darkMetal)); // stabiliser legs
  }
  g.add(mesh(new THREE.BoxGeometry(1.4, 1.0, 1.2), mat.olive, 0, 1.43, 0.9)); // electronics cabinet
  g.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 3.4, 12), mat.olive, 0, 2.6, -0.6)); // mast

  const head = new THREE.Group();
  head.name = 'radarDish';
  head.position.set(0, 4.4, -0.6);
  head.add(mesh(new THREE.BoxGeometry(0.25, 0.4, 0.25), mat.darkMetal, 0, -0.1, 0)); // rotator
  const panelMats = [mat.lightGrey, mat.lightGrey, mat.lightGrey, mat.lightGrey,
    new THREE.MeshStandardMaterial({ map: radarPanelTexture(), roughness: 0.5 }), mat.lightGrey];
  const panel = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.85, 0.14), panelMats);
  panel.position.set(0, 0.45, 0.05);
  panel.rotation.x = -0.18; // tilted slightly up
  panel.castShadow = true;
  head.add(panel);
  g.add(head);
  return g;
}

// RF detection and jamming mast: four directional panel antennas plus whip antennas.
function createJammerMast(): THREE.Group {
  const g = new THREE.Group();
  g.position.set(14, 0, -3);
  const top = 6.2;
  for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
    g.add(beam(new THREE.Vector3(Math.sin(a) * 1.1, 0, Math.cos(a) * 1.1), new THREE.Vector3(0, 1.6, 0), 0.06, mat.darkMetal));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.07, top, 10), mat.olive, 0, top / 2, 0));
  // Four jammer panels facing outwards.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const p = mesh(new THREE.BoxGeometry(0.38, 0.62, 0.09), mat.lightGrey, Math.sin(a) * 0.22, top - 0.6, Math.cos(a) * 0.22);
    p.rotation.y = a;
    g.add(p);
  }
  // Omni whip antennas on top.
  for (const [x, z] of [[0.12, 0], [-0.06, 0.1], [-0.06, -0.1]]) {
    g.add(mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.9, 6), mat.rubber, x, top + 0.45, z));
  }
  // Equipment case with the jammer electronics.
  g.add(mesh(new RoundedBoxGeometry(0.85, 0.55, 0.55, 2, 0.05), mat.olive, 0.9, 0.28, 0.6));
  return g;
}

// Small items that make the post feel lived-in.
function createProps(): THREE.Group {
  const g = new THREE.Group();
  // Oil drums.
  const drumGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.88, 16);
  const drumMats = [
    new THREE.MeshStandardMaterial({ color: '#3d4a2c', roughness: 0.6, metalness: 0.4 }),
    new THREE.MeshStandardMaterial({ color: '#6b3d22', roughness: 0.8, metalness: 0.3 }),
  ];
  for (const [x, z] of [[-15.5, 3], [-14.8, 3.2], [-15.2, 3.8], [-16, 4.1]]) {
    g.add(mesh(drumGeo, drumMats[rng.int(0, 1)], x, 0.44, z));
  }
  // Diesel generator with exhaust pipe.
  const gen = new THREE.Group();
  gen.position.set(12, 0, 13);
  gen.add(mesh(new THREE.BoxGeometry(1.3, 0.75, 0.75), mat.olive, 0, 0.5, 0));
  gen.add(mesh(new THREE.BoxGeometry(1.4, 0.1, 0.85), mat.darkMetal, 0, 0.1, 0));
  gen.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8), mat.darkMetal, 0.5, 1.2, 0.2));
  g.add(gen);
  // Flag pole with the national flag (the flag waves, see updateDefencePost).
  g.add(mesh(new THREE.CylinderGeometry(0.04, 0.06, 7, 8), mat.steel, -6, 3.5, -9));
  const flagGeo = new THREE.PlaneGeometry(1.8, 1.2, 14, 6).translate(0.9, 0, 0);
  flagGeo.userData.base = Float32Array.from(flagGeo.attributes.position.array as Float32Array);
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ map: flagTexture(), side: THREE.DoubleSide, roughness: 0.9 }));
  flag.name = 'flag';
  flag.position.set(-6, 6.3, -9);
  flag.castShadow = true;
  g.add(flag);
  return g;
}

export function createDefencePost(): THREE.Group {
  const post = new THREE.Group();
  post.add(
    createPerimeter(), createMgNest(), createWatchtower(), createBunker(),
    createTent(), createRadarTrailer(), createJammerMast(), createProps(),
  );
  post.userData.time = 0;
  return post;
}

// Called every frame: radar antenna rotates and the flag waves in the wind.
// daylight (0..1) sets how much light shines through the camo net.
export function updateDefencePost(post: THREE.Group, dt: number, daylight: number): void {
  const net = post.getObjectByName('camoNet') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
  if (net) net.material.emissiveIntensity = 0.5 * daylight;

  post.userData.time += dt;
  const t: number = post.userData.time;

  const dish = post.getObjectByName('radarDish');
  if (dish) dish.rotation.y += dt * 2.5;

  const flag = post.getObjectByName('flag') as THREE.Mesh | undefined;
  if (flag) {
    const pos = flag.geometry.attributes.position;
    const base = flag.geometry.userData.base as Float32Array;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const y = base[i * 3 + 1];
      // Waves travel along the flag and get bigger away from the pole.
      const w = (x / 1.8) * (Math.sin(x * 3.2 - t * 5 + y * 0.8) * 0.16 + Math.sin(x * 7 - t * 9) * 0.03);
      pos.setZ(i, w);
    }
    pos.needsUpdate = true;
    flag.geometry.computeVertexNormals();
  }
}
