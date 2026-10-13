import * as THREE from 'three';
// OrbitControls also ships inside the three package (no new library).
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createTerrain, terrainHeight } from './world/terrain';
import { addSkyAndLights } from './world/sky';
import { createDefencePost, updateDefencePost } from './world/defencePost';
import { Drone } from './world/drone';

// ---------- 1. Renderer: draws the 3D world into the <canvas> ----------
const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.6;

// ---------- 2. Scene and camera ----------
const scene = new THREE.Scene();

// Camera = the soldier's eye, standing at the back of the defence post looking out (-Z).
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 20000);
camera.position.set(0, 4, 14);

// Mouse controls: drag to look around, scroll to zoom.
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 6, -40);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49; // don't let the camera go under the ground
controls.maxDistance = 400;
controls.update();

// ---------- 3. World objects ----------
addSkyAndLights(scene);
scene.add(createTerrain());

const post = createDefencePost();
scene.add(post);

// Drone starts ~700 m away, 55 m up, and flies toward the post (just above the camera).
// At 22 m/s that is roughly a 30 second approach. Push -700 further out (e.g. -1200)
// for a longer run, or closer (e.g. -400) for a quicker test.
const droneStart = new THREE.Vector3(-90, terrainHeight(-90, -700) + 55, -700);
const droneTarget = new THREE.Vector3(0, 9, 8);
const drone = new Drone(droneStart, droneTarget);
scene.add(drone.mesh);

// ---------- 4. HUD (text overlay) ----------
const hudRange = document.getElementById('hud-range')!;
const hudAlt = document.getElementById('hud-alt')!;
const hudSpeed = document.getElementById('hud-speed')!;

function updateHud(): void {
  const range = drone.mesh.position.distanceTo(camera.position);
  const p = drone.mesh.position;
  const altAgl = p.y - terrainHeight(p.x, p.z); // height above the ground below it
  hudRange.textContent = `${range.toFixed(0)} m`;
  hudAlt.textContent = `${altAgl.toFixed(0)} m AGL`;
  hudSpeed.textContent = drone.arrived ? 'IMPACT / ARRIVED' : `${(drone.velocity.length() * 3.6).toFixed(0)} km/h`;
}

// Press R to restart the drone's approach.
window.addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') drone.reset();
});

// Keep the picture correct when the browser window is resized.
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---------- 5. Main loop: runs ~60 times per second ----------
const clock = new THREE.Clock();
function animate(): void {
  // dt = seconds since last frame. Capped so a paused tab doesn't make things jump.
  const dt = Math.min(clock.getDelta(), 0.1);

  drone.update(dt);
  updateDefencePost(post, dt);
  controls.update();
  updateHud();

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
