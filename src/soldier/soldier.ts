import * as THREE from 'three';
// PointerLockControls ships inside the three package (examples folder), so it is not a new library.
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Threat, ThreatContext } from '../threats';
import { COMPOUND_HALF_SIZE, MG_POSITION, NEST_RING, POST_OBSTACLES } from '../world/defencePost';
import { Rifle } from './rifle';
import { Ballistics } from './ballistics';

const EYE_HEIGHT = 1.7;
const WALK_SPEED = 3; // m/s
const RUN_SPEED = 6;
const BODY_RADIUS = 0.3;
const BULLET_SPEED = 900; // m/s (5.56 mm rifle round)
const HIP_SPREAD = 0.004; // radians of random spread when firing from the hip
const AIM_SPREAD = 0.0008; // ...and when aiming down the sights
const NORMAL_FOV = 60;
const AIM_FOV = 32; // zoom when aiming down the sights

// First-person soldier mode: walk around the post, aim and fire the rifle.
// Switches the shared camera between the operator's orbit view and the soldier's eyes.
export class Soldier {
  active = false;
  readonly rifle: Rifle;
  private look: PointerLockControls;
  private ballistics: Ballistics;
  private keys = new Set<string>();
  private savedOrbit = { pos: new THREE.Vector3(), target: new THREE.Vector3() };
  private body = new THREE.Vector3(MG_POSITION.x, EYE_HEIGHT, MG_POSITION.z + 1); // start inside the MG nest
  private shotCount = 0;
  private ui: {
    root: HTMLElement; prompt: HTMLElement; mag: HTMLElement; reserve: HTMLElement;
    status: HTMLElement; hit: HTMLElement; crosshair: HTMLElement;
  };
  private hitTimer = 0;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private orbit: OrbitControls,
    view: HTMLElement,
    scene: THREE.Scene,
    private isTyping: (e: KeyboardEvent) => boolean,
    renderer: THREE.WebGLRenderer,
  ) {
    this.rifle = new Rifle(renderer);
    this.look = new PointerLockControls(camera, view);
    this.look.pointerSpeed = 0.8;
    this.ballistics = new Ballistics(scene);
    this.ui = {
      root: document.getElementById('soldier-ui')!,
      prompt: document.getElementById('soldier-prompt')!,
      mag: document.getElementById('ammo-mag')!,
      reserve: document.getElementById('ammo-reserve')!,
      status: document.getElementById('ammo-status')!,
      hit: document.getElementById('hitmarker')!,
      crosshair: document.getElementById('crosshair')!,
    };

    this.look.addEventListener('lock', () => this.renderUi());
    this.look.addEventListener('unlock', () => {
      this.rifle.triggerHeld = false;
      this.rifle.aiming = false;
      this.keys.clear();
      this.renderUi();
    });

    window.addEventListener('keydown', (e) => {
      if (this.isTyping(e)) return;
      if (e.code === 'KeyV') this.toggle();
      if (!this.active) return;
      this.keys.add(e.code);
      if (e.code === 'KeyR') this.rifle.reload();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));

    // Mouse: click to take control; left = fire, right = aim down sights.
    view.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      if (!this.look.isLocked) {
        this.look.lock();
        return;
      }
      if (e.button === 0) this.rifle.triggerHeld = true;
      if (e.button === 2) this.rifle.aiming = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.rifle.triggerHeld = false;
      if (e.button === 2) this.rifle.aiming = false;
    });
    view.addEventListener('contextmenu', (e) => {
      if (this.active) e.preventDefault();
    });
  }

  // Remove bullets in flight (used when a scenario starts).
  reset(): void {
    this.ballistics.clear();
  }

  toggle(): void {
    this.active ? this.exit() : this.enter();
  }

  private enter(): void {
    this.active = true;
    this.savedOrbit.pos.copy(this.camera.position);
    this.savedOrbit.target.copy(this.orbit.target);
    this.orbit.enabled = false;
    this.camera.position.copy(this.body);
    this.camera.rotation.set(0, 0, 0, 'YXZ'); // look straight ahead (towards the threats)
    this.look.lock();
    this.renderUi();
  }

  private exit(): void {
    this.active = false;
    this.look.unlock();
    this.body.copy(this.camera.position);
    this.camera.fov = NORMAL_FOV;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.savedOrbit.pos);
    this.orbit.target.copy(this.savedOrbit.target);
    this.orbit.enabled = true;
    this.orbit.update();
    this.renderUi();
  }

  // Called every frame. onHit tells the rest of the app which target was hit.
  update(dt: number, threats: Threat[], ctx: ThreatContext, onHit: (t: Threat) => void): void {
    // Bullets keep flying even after switching back to the operator view.
    this.ballistics.update(dt, threats, ctx, (t) => {
      this.hitTimer = 0.15;
      onHit(t);
    });
    this.hitTimer -= dt;
    this.ui.hit.classList.toggle('show', this.hitTimer > 0);
    if (!this.active) return;

    const running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const moving = this.walk(dt, running);

    // Zoom in while aiming down the sights; mouse gets slower so fine aiming is easier.
    const aim = this.rifle.aimFactor;
    const fov = THREE.MathUtils.lerp(NORMAL_FOV, AIM_FOV, aim);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.look.pointerSpeed = THREE.MathUtils.lerp(0.8, 0.35, aim);
    this.ui.crosshair.style.opacity = String(1 - aim); // iron sights replace the crosshair

    const shots = this.rifle.update(dt, moving, running);
    for (let i = 0; i < shots; i++) this.shoot(aim);

    this.renderAmmo();
  }

  // WASD movement on flat ground, blocked by walls and buildings. Returns true if moving.
  private walk(dt: number, running: boolean): boolean {
    if (!this.look.isLocked) return false;
    const forward = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const right = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    if (!forward && !right) return false;

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const move = dir.multiplyScalar(forward).add(side.multiplyScalar(right)).normalize()
      .multiplyScalar((running ? RUN_SPEED : WALK_SPEED) * dt);

    // Try X and Z separately so you slide along walls instead of sticking to them.
    const p = this.camera.position;
    if (!blocked(p.x + move.x, p.z)) p.x += move.x;
    if (!blocked(p.x, p.z + move.z)) p.z += move.z;
    p.y = EYE_HEIGHT;
    return true;
  }

  private shoot(aim: number): void {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const spread = THREE.MathUtils.lerp(HIP_SPREAD, AIM_SPREAD, aim);
    dir.x += (Math.random() - 0.5) * 2 * spread;
    dir.y += (Math.random() - 0.5) * 2 * spread;
    dir.z += (Math.random() - 0.5) * 2 * spread;
    const origin = this.camera.position.clone().addScaledVector(dir, 0.8);
    this.shotCount++;
    this.ballistics.fire(origin, dir, BULLET_SPEED, this.shotCount % 4 === 0); // every 4th round is a tracer

    // Recoil: the barrel climbs a little with every shot.
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    e.x = Math.min(e.x + THREE.MathUtils.lerp(0.006, 0.003, aim), Math.PI / 2 - 0.01);
    e.y += (Math.random() - 0.5) * 0.003;
    this.camera.quaternion.setFromEuler(e);
  }

  private renderAmmo(): void {
    this.ui.mag.textContent = String(this.rifle.mag);
    this.ui.reserve.textContent = String(this.rifle.reserve);
    this.ui.status.textContent = this.rifle.reloading
      ? 'RELOADING…'
      : this.rifle.mag === 0 && this.rifle.reserve === 0 ? 'OUT OF AMMO' : '';
  }

  private renderUi(): void {
    this.ui.root.hidden = !this.active;
    this.ui.prompt.hidden = this.look.isLocked;
    document.body.classList.toggle('soldier-mode', this.active);
  }
}

// Is a soldier standing at (x, z) inside a wall or building?
function blocked(x: number, z: number): boolean {
  const r = BODY_RADIUS;
  const limit = COMPOUND_HALF_SIZE - 0.6 - r;
  if (Math.abs(x) > limit || Math.abs(z) > limit) return true;
  for (const b of POST_OBSTACLES) {
    if (x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r) return true;
  }
  // MG nest ring: solid except for the opening at the back (+Z side).
  const dx = x - MG_POSITION.x;
  const dz = z - MG_POSITION.z;
  const d = Math.hypot(dx, dz);
  if (d > NEST_RING.inner - r && d < NEST_RING.outer + r) {
    const fromBack = Math.abs(Math.atan2(dx, dz)); // 0 = straight towards the back opening
    if (fromBack > NEST_RING.gapHalfAngle - 0.15) return true;
  }
  return false;
}
