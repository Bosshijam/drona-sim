import * as THREE from 'three';

// Size of the square map in metres (1 unit = 1 metre everywhere in this project).
export const TERRAIN_SIZE = 3000;

// Simple fake "noise": a few sine waves added together make gentle hills.
// No extra library needed. The area around the defence post (0, 0) is kept flat.
export function terrainHeight(x: number, z: number): number {
  const hills =
    Math.sin(x * 0.004) * Math.cos(z * 0.005) * 18 +
    Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.009 + 0.7) * 7 +
    Math.sin(x * 0.031) * Math.cos(z * 0.027) * 1.5;

  // Distant ridge line far in front of the post, so the horizon is not empty.
  const ridge = Math.max(0, (-z - 900) / 600) * 60 * (0.7 + 0.3 * Math.sin(x * 0.006));

  // Fade hills to zero near the post so it sits on flat ground.
  const distFromPost = Math.hypot(x, z);
  const flatten = THREE.MathUtils.smoothstep(distFromPost, 40, 160);

  return (hills + ridge) * flatten;
}

// A repeatable "random" number from 0 to 1 for a map position (same input = same output).
export function hash2(x: number, z: number): number {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

export function createTerrain(): THREE.Mesh {
  const segments = 200;
  const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
  geometry.rotateX(-Math.PI / 2); // lay the plane flat (it starts standing up)

  // Move every vertex up/down and colour it by height (low = green, high = dry brown).
  const pos = geometry.attributes.position;
  const colors: number[] = [];
  const low = new THREE.Color('#4f6b3a');
  const high = new THREE.Color('#8a7d5a');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeight(x, z);
    pos.setY(i, y);
    c.copy(low).lerp(high, THREE.MathUtils.clamp((y + 10) / 60, 0, 1));
    // Break up the flat colour: large darker/lighter patches plus small random speckle.
    const patches = Math.sin(x * 0.013 + 2.1) * Math.sin(z * 0.017 - 1.3) * 0.12;
    const speckle = (hash2(x, z) - 0.5) * 0.1;
    c.multiplyScalar(1 + patches + speckle);
    colors.push(c.r, c.g, c.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals(); // needed so lighting looks right on the hills

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    flatShading: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}
