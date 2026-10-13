import * as THREE from 'three';
// OrbitControls also ships inside the three package (no new library).
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createTerrain, terrainHeight } from './world/terrain';
import { addSkyAndLights } from './world/sky';
import { createDefencePost, updateDefencePost } from './world/defencePost';
import { Explosion } from './world/explosion';
import { Tracer } from './world/tracer';
import { RadarScope } from './console/radar';
import { RfDetector } from './console/rfDetector';
import { setupViewPicking } from './console/picker';
import { TargetMarker } from './console/targetMarker';
import { ClassifyPanel } from './console/classifyPanel';
import { ResponseSystem } from './console/responses';
import { rangeFromPost } from './console/util';
import { Threat, ThreatContext, ThreatKind, THREAT_LABELS, SPAWN_KEYS, spawnThreat } from './threats';

// ---------- 1. Renderer: draws the 3D world into the <canvas> ----------
const view = document.getElementById('view')!; // the left part of the screen
const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(view.clientWidth, view.clientHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.6;

// ---------- 2. Scene and camera ----------
const scene = new THREE.Scene();

// Camera = the soldier's eye, standing at the back of the defence post looking out (-Z).
const camera = new THREE.PerspectiveCamera(60, view.clientWidth / view.clientHeight, 0.5, 20000);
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

// ---------- 4. Threats and effects (explosions, tracers) ----------
let threats: Threat[] = [];
let effects: (Explosion | Tracer)[] = [];

// What threats are allowed to do to the world.
const ctx: ThreatContext = {
  scene,
  explode(at) {
    const boom = new Explosion(at);
    scene.add(boom.mesh);
    effects.push(boom);
  },
};

function addThreat(kind: ThreatKind): void {
  const threat = spawnThreat(kind);
  scene.add(threat.mesh);
  threats.push(threat);
}

function clearThreats(): void {
  threats.forEach((t) => t.dispose(ctx));
  threats = [];
}

// Keys 1-5 spawn a threat, C clears everything.
window.addEventListener('keydown', (e) => {
  const kind = SPAWN_KEYS[e.key];
  if (kind) addThreat(kind);
  if (e.key === 'c' || e.key === 'C') clearThreats();
});

// ---------- 5. HUD (text overlay) ----------
const hudContacts = document.getElementById('hud-contacts')!;
let hudTimer = 0;

function updateHud(dt: number): void {
  // Updating text 10 times a second is plenty and keeps it readable.
  hudTimer += dt;
  if (hudTimer < 0.1) return;
  hudTimer = 0;

  if (threats.length === 0) {
    hudContacts.innerHTML = '<tr><td colspan="5" class="hud-empty">No contacts. Press 1-5 to spawn.</td></tr>';
    return;
  }
  // The true type is hidden: the trainee only sees what they classified it as.
  hudContacts.innerHTML = threats
    .map((t) => {
      const p = t.position;
      const alt = p.y - terrainHeight(p.x, p.z); // height above the ground below it
      const kmh = t.velocity.length() * 3.6;
      const cls = t.classifiedAs ? THREAT_LABELS[t.classifiedAs] : 'UNKNOWN';
      const rowClass = t === classifyPanel.selected ? ' class="selected"' : '';
      return `<tr${rowClass}><td>${t.id}</td><td>${cls}</td>`
        + `<td>${rangeFromPost(p).toFixed(0)} m</td><td>${alt.toFixed(0)} m</td><td>${kmh.toFixed(0)} km/h</td></tr>`;
    })
    .join('');
}

// Keep the picture correct when the camera view changes size (window resized).
new ResizeObserver(() => {
  camera.aspect = view.clientWidth / view.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight, false);
}).observe(view);

// ---------- 6. Operator console sensors ----------
const radar = new RadarScope(document.getElementById('radar') as HTMLCanvasElement);
const rf = new RfDetector(
  document.getElementById('rf-spectrum') as HTMLCanvasElement,
  document.getElementById('rf-list')!,
);

// ---------- 7. Selecting and classifying targets ----------
const responses = new ResponseSystem(ctx, (tracer) => {
  scene.add(tracer.mesh);
  effects.push(tracer);
});
const classifyPanel = new ClassifyPanel(document.getElementById('classify')!, responses);
const marker = new TargetMarker(view);

// Click in the camera view, or on a radar dot, to select a target.
setupViewPicking(view, camera, () => threats, (t) => classifyPanel.select(t));
const radarCanvas = document.getElementById('radar')!;
radarCanvas.addEventListener('click', (e) => classifyPanel.select(radar.pick(e.clientX, e.clientY)));

// Esc = deselect. M / J / F = monitor / jam / fire at the selected target.
window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (key === 'escape') classifyPanel.select(null);
  if (key === 'm') classifyPanel.respond('monitor');
  if (key === 'j') classifyPanel.respond('jam');
  if (key === 'f') classifyPanel.respond('shoot');
});

// ---------- 8. Main loop: runs ~60 times per second ----------
const clock = new THREE.Clock();
function animate(): void {
  // dt = seconds since last frame. Capped so a paused tab doesn't make things jump.
  const dt = Math.min(clock.getDelta(), 0.1);

  for (const t of threats) t.update(dt, ctx);
  for (const t of threats) if (t.done) t.dispose(ctx);
  threats = threats.filter((t) => !t.done);

  for (const fx of effects) fx.update(dt);
  for (const fx of effects) {
    if (fx.done) {
      scene.remove(fx.mesh);
      fx.dispose();
    }
  }
  effects = effects.filter((fx) => !fx.done);
  responses.update(dt);

  updateDefencePost(post, dt);
  controls.update();
  rf.update(dt, threats);
  radar.update(dt, threats, camera, rf.bearings, classifyPanel.selected);
  marker.update(classifyPanel.selected, camera);
  classifyPanel.update(dt, !marker.onScreen);
  updateHud(dt);

  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}
animate();
