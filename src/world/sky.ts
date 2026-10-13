import * as THREE from 'three';
// Sky ships inside the three package (examples folder), so it is not a new library.
import { Sky } from 'three/examples/jsm/objects/Sky.js';

// Adds a realistic sky dome, sunlight, soft fill light and light haze.
export function addSkyAndLights(scene: THREE.Scene): void {
  const sky = new Sky();
  sky.scale.setScalar(10000);
  const u = sky.material.uniforms;
  u.turbidity.value = 6;
  u.rayleigh.value = 1.6;
  u.mieCoefficient.value = 0.005;
  u.mieDirectionalG.value = 0.8;

  // Sun position: 25° above the horizon, slightly to the right of the post.
  const sunDir = new THREE.Vector3().setFromSphericalCoords(
    1,
    THREE.MathUtils.degToRad(90 - 25),
    THREE.MathUtils.degToRad(150),
  );
  u.sunPosition.value.copy(sunDir);
  scene.add(sky);

  // Sunlight: casts shadows near the defence post.
  const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  sun.position.copy(sunDir).multiplyScalar(300);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = sun.shadow.camera;
  s.left = -60; s.right = 60; s.top = 60; s.bottom = -60;
  s.near = 1; s.far = 800;
  scene.add(sun);

  // Sky/ground fill light so shadows are not pitch black.
  scene.add(new THREE.HemisphereLight('#bcd7ff', '#5a5236', 0.8));

  // Distance haze. Feature 4 (fog settings) will adjust this later.
  scene.fog = new THREE.Fog('#c9d6e3', 400, 2600);
}
