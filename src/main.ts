import * as THREE from 'three';
// OrbitControls also ships inside the three package (no new library).
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createTerrain, terrainHeight } from './world/terrain';
import { createVegetation } from './world/vegetation';
import { Environment } from './world/sky';
import { Soldier } from './soldier/soldier';
import { createDefencePost, updateDefencePost } from './world/defencePost';
import { createS400Battery, updateS400, resetS400Missiles } from './world/s400';
import { Explosion } from './world/explosion';
import { Tracer } from './world/tracer';
import { Missile } from './world/missile';
import { RadarScope } from './console/radar';
import { RfDetector } from './console/rfDetector';
import { setupViewPicking } from './console/picker';
import { TargetMarker } from './console/targetMarker';
import { ClassifyPanel } from './console/classifyPanel';
import { ResponseSystem } from './console/responses';
import { rangeFromPost } from './console/util';
import { Threat, ThreatContext, THREAT_LABELS, SPAWN_KEYS, spawnThreat } from './threats';
import { Scenario } from './scenario/scenario';
import { ScenarioRunner } from './scenario/runner';
import { ScenarioPanel } from './scenario/scenarioPanel';

// Debug mode (open the page with ?debug at the end of the address):
// keys 1-5 spawn threats directly and C clears them, for quick testing.
const DEBUG = new URLSearchParams(window.location.search).has('debug');

// True while the user is typing in a text box (so keys like F or 1 don't trigger actions).
const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;

// ---------- 1. Renderer: draws the 3D world into the <canvas> ----------
const view = document.getElementById('view')!; // the left part of the screen
const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  // Debug only: keep the last frame so screenshot tools can capture it.
  preserveDrawingBuffer: new URLSearchParams(window.location.search).has('debug'),
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(view.clientWidth, view.clientHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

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

// Soldier first-person mode (press V). Shares the camera with the operator view.
const soldier = new Soldier(camera, controls, view, scene, isTyping, renderer);
renderer.autoClear = false; // we clear by hand, so the rifle can be drawn on top of the world

// ---------- 3. World objects ----------
const environment = new Environment(scene, renderer); // sky, sun, fog
scene.add(createTerrain());
scene.add(createVegetation());

const post = createDefencePost();
const s400 = createS400Battery();
scene.add(s400);
scene.add(post);

// ---------- 4. Threats and effects (explosions, tracers) ----------
let threats: Threat[] = [];
let effects: (Explosion | Tracer | Missile)[] = [];

// What threats are allowed to do to the world.
const ctx: ThreatContext = {
  scene,
  explode(at, size) {
    const boom = new Explosion(at, size);
    scene.add(boom.mesh);
    effects.push(boom);
  },
};

function addThreat(threat: Threat): void {
  scene.add(threat.mesh);
  threats.push(threat);
}

// Remove all threats and effects (used when a scenario starts).
function clearWorld(): void {
  threats.forEach((t) => t.dispose(ctx));
  threats = [];
  effects.forEach((fx) => {
    scene.remove(fx.mesh);
    fx.dispose();
  });
  effects = [];
}

if (DEBUG) {
  document.getElementById('hud-debug')!.hidden = false;
  window.addEventListener('keydown', (e) => {
    if (isTyping(e)) return;
    const kind = SPAWN_KEYS[e.key];
    if (kind) addThreat(spawnThreat(kind));
    if (e.key === 'c' || e.key === 'C') clearWorld();
  });
}

// ---------- 5. HUD (text overlay) ----------
const hudContacts = document.getElementById('hud-contacts')!;
let hudTimer = 0;

function updateHud(dt: number): void {
  // Updating text 10 times a second is plenty and keeps it readable.
  hudTimer += dt;
  if (hudTimer < 0.1) return;
  hudTimer = 0;

  if (threats.length === 0) {
    hudContacts.innerHTML = '<tr><td colspan="5" class="hud-empty">No contacts.</td></tr>';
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
  soldier.rifle.camera.aspect = camera.aspect;
  soldier.rifle.camera.updateProjectionMatrix();
  renderer.setSize(view.clientWidth, view.clientHeight, false);
}).observe(view);

// ---------- 6. Operator console sensors ----------
const radar = new RadarScope(document.getElementById('radar') as HTMLCanvasElement);
const rf = new RfDetector(
  document.getElementById('rf-spectrum') as HTMLCanvasElement,
  document.getElementById('rf-list')!,
);

// ---------- 7. Selecting and classifying targets ----------
const responses = new ResponseSystem(ctx, (fx) => {
  scene.add(fx.mesh);
  effects.push(fx);
}, s400, () => threats);
const classifyPanel = new ClassifyPanel(document.getElementById('classify')!, responses);
const marker = new TargetMarker(view);

// Click in the camera view, or on a radar dot, to select a target.
// (In soldier mode, clicks fire the rifle instead.)
setupViewPicking(view, camera, () => threats, (t) => {
  if (!soldier.active) classifyPanel.select(t);
});
const radarCanvas = document.getElementById('radar')!;
radarCanvas.addEventListener('click', (e) => classifyPanel.select(radar.pick(e.clientX, e.clientY)));

// Esc = deselect. M / J / F / L = monitor / jam / fire / launch S-400 at the selected target.
window.addEventListener('keydown', (e) => {
  if (isTyping(e)) return;
  const key = e.key.toLowerCase();
  if (key === 'escape') classifyPanel.select(null);
  if (key === 'm') classifyPanel.respond('monitor');
  if (key === 'j') classifyPanel.respond('jam');
  if (key === 'f') classifyPanel.respond('shoot');
  if (key === 'l') classifyPanel.respond('missile');
});

// ---------- 8. Scenarios ----------
const runner = new ScenarioRunner();
const scenarioPanel = new ScenarioPanel(document.getElementById('scenario')!, startScenario);

function startScenario(scenario: Scenario): void {
  clearWorld();
  soldier.reset();
  resetS400Missiles(s400);
  classifyPanel.select(null);
  environment.apply(scenario.timeOfDay ?? 'day', scenario.fog ?? 0);
  runner.start(scenario);
}

// Debug: &cam=x,y,z,lookX,lookY,lookZ places the camera (handy for screenshots).
const camParam = new URLSearchParams(window.location.search).get('cam')?.split(',').map(Number);
if (DEBUG && camParam?.length === 6 && camParam.every(Number.isFinite)) {
  camera.position.set(camParam[0], camParam[1], camParam[2]);
  controls.target.set(camParam[3], camParam[4], camParam[5]);
  controls.update();
}

// Debug: &soldier starts in soldier view, &ads also aims down the sights.
if (DEBUG && new URLSearchParams(window.location.search).has('soldier')) {
  soldier.toggle();
  soldier.rifle.aiming = new URLSearchParams(window.location.search).has('ads');
  soldier.rifle.snapAim();
}

// Debug: ?debug&scenario=5 starts the 5th scenario in the list straight away.
const autoStart = Number(new URLSearchParams(window.location.search).get('scenario'));
if (DEBUG && autoStart) scenarioPanel.startByNumber(autoStart);

// Debug: ?debug&capture copies the first 3D frame into a plain image,
// because headless screenshot tools cannot capture WebGL directly.
const CAPTURE = DEBUG && new URLSearchParams(window.location.search).has('capture');
let captureFrames = 0;
function captureFrame(): void {
  if (++captureFrames !== 1) return;
  const img = document.createElement('img');
  img.src = canvas.toDataURL();
  img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  canvas.after(img);
}

// ---------- 9. Main loop: runs ~60 times per second ----------
const clock = new THREE.Clock();
function animate(): void {
  // dt = seconds since last frame. Capped so a paused tab doesn't make things jump.
  const dt = Math.min(clock.getDelta(), 0.1);

  runner.update(dt, addThreat);
  for (const t of threats) t.update(dt, ctx);
  soldier.update(dt, threats, ctx, (t) => (t.response = 'shoot'));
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

  updateDefencePost(post, dt, environment.daylight);
  updateS400(s400, dt);
  if (!soldier.active) controls.update(); // orbit controls would move the camera otherwise
  rf.update(dt, threats);
  radar.update(dt, threats, camera, rf.bearings, classifyPanel.selected);
  marker.update(classifyPanel.selected, camera);
  classifyPanel.update(dt, !marker.onScreen);
  updateHud(dt);
  scenarioPanel.update(dt, runner, threats.length);

  // Draw the world, then the soldier's rifle on top (with its own camera).
  renderer.clear();
  renderer.render(scene, camera);
  if (soldier.active) {
    environment.copyLightingTo(soldier.rifle.sun, soldier.rifle.hemi, camera.quaternion);
    soldier.rifle.scene.environmentIntensity = 0.45 * environment.daylight;
    renderer.clearDepth();
    renderer.render(soldier.rifle.scene, soldier.rifle.camera);
  }
  if (CAPTURE) captureFrame();
  requestAnimationFrame(animate);
}
animate();
