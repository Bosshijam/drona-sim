import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { playGunshot, playClick } from './audio';

export const MAG_SIZE = 30;
const START_RESERVE = 180; // 6 spare magazines
const FIRE_INTERVAL = 60 / 650; // 650 rounds per minute
const RELOAD_TIME = 2.4; // seconds

// Rifle poses (position in front of the eye, in metres). Camera looks along -Z.
const HIP = new THREE.Vector3(0.19, -0.2, -0.5);
const ADS = new THREE.Vector3(0, -0.072, -0.3); // iron sights lined up with the screen centre

// The rifle in the soldier's hands. It lives in its own small scene, drawn on top of
// the world with its own camera, so it never sticks into walls and never distorts
// when the view zooms in.
export class Rifle {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
  readonly sun = new THREE.DirectionalLight();
  readonly hemi = new THREE.HemisphereLight();

  mag = MAG_SIZE;
  reserve = START_RESERVE;
  triggerHeld = false;
  aiming = false;

  private model: THREE.Group;
  private flash: THREE.Sprite;
  private flashLight = new THREE.PointLight('#ffb25a', 0, 3);
  private aimAmount = 0; // 0 = hip, 1 = aiming down sights
  private cooldown = 0;
  private recoil = 0; // kick that springs back
  private reloadTimer = -1; // < 0 = not reloading
  private bob = 0;
  private flashTimer = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    // Soft reflections so metal parts don't look pitch black (brightness follows the world light).
    this.scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.model = buildRifle();
    this.scene.add(this.model, this.sun, this.hemi, this.flashLight);
    this.flash = createMuzzleFlash();
    this.model.add(this.flash);
    this.flash.position.set(0, 0.012, -0.69);
    this.flashLight.position.set(0, 0, -0.8);
  }

  get reloading(): boolean {
    return this.reloadTimer >= 0;
  }

  get aimFactor(): number {
    return this.aimAmount;
  }

  // Jump straight to the current aim pose without animating (debug screenshots).
  snapAim(): void {
    this.aimAmount = this.aiming ? 1 : 0;
  }

  reload(): void {
    if (this.reloading || this.mag === MAG_SIZE || this.reserve === 0) return;
    this.reloadTimer = 0;
    playClick(0.7);
  }

  // Advance animations. Returns how many shots were fired this frame (the soldier
  // turns each one into a real bullet). moving/running make the gun bob.
  update(dt: number, moving: boolean, running: boolean): number {
    let shots = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);

    if (this.reloading) {
      this.reloadTimer += dt;
      if (this.reloadTimer >= RELOAD_TIME) {
        const take = Math.min(MAG_SIZE - this.mag, this.reserve);
        this.mag += take;
        this.reserve -= take;
        this.reloadTimer = -1;
        playClick(1.3);
      }
    } else if (this.triggerHeld && this.cooldown === 0) {
      if (this.mag > 0) {
        this.mag--;
        shots = 1;
        this.cooldown = FIRE_INTERVAL;
        this.recoil = Math.min(this.recoil + 1, 2.5);
        this.flashTimer = 0.04;
        this.flash.material.rotation = Math.random() * Math.PI;
        playGunshot();
        if (this.mag === 0) this.reload(); // automatic reload when empty
      } else {
        playClick();
        this.cooldown = 0.25;
      }
    }

    // Smoothly move between hip and aiming pose.
    const aimTarget = this.aiming && !this.reloading && !running ? 1 : 0;
    this.aimAmount = THREE.MathUtils.damp(this.aimAmount, aimTarget, 12, dt);
    this.recoil = THREE.MathUtils.damp(this.recoil, 0, 14, dt);
    this.bob += dt * (moving ? (running ? 13 : 8) : 1.5);
    const bobSize = (moving ? (running ? 0.02 : 0.01) : 0.002) * (1 - this.aimAmount * 0.85);

    const pos = HIP.clone().lerp(ADS, this.aimAmount);
    pos.x += Math.sin(this.bob) * bobSize;
    pos.y += Math.abs(Math.cos(this.bob)) * bobSize - (running ? 0.04 : 0);
    pos.z += this.recoil * 0.025;
    this.model.position.copy(pos);
    this.model.rotation.set(this.recoil * 0.04, running ? 0.5 : 0, running ? 0.25 : 0);

    // Reload animation: tilt the rifle down and to the side, then back.
    if (this.reloading) {
      const k = Math.sin((this.reloadTimer / RELOAD_TIME) * Math.PI);
      this.model.position.y -= k * 0.12;
      this.model.rotation.x -= k * 0.5;
      this.model.rotation.z += k * 0.6;
    }

    // Muzzle flash for a few hundredths of a second.
    this.flashTimer -= dt;
    const flashing = this.flashTimer > 0;
    this.flash.visible = flashing;
    this.flashLight.intensity = flashing ? 4 : 0;

    return shots;
  }
}

// An INSAS-style rifle (the Indian Army's standard rifle) built from simple shapes.
function buildRifle(): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#3a3d3b', roughness: 0.65, metalness: 0.45 }); // matte (phosphate) finish
  const polymer = new THREE.MeshStandardMaterial({ color: '#34342f', roughness: 0.7 });
  const magMat = new THREE.MeshStandardMaterial({ color: '#c98a2e', roughness: 0.35, transparent: true, opacity: 0.85 });
  const brass = new THREE.MeshStandardMaterial({ color: '#b08d3c', roughness: 0.3, metalness: 0.9 });
  const glove = new THREE.MeshStandardMaterial({ color: '#3c3a2c', roughness: 0.95 });

  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    g.add(mesh);
    return mesh;
  };
  const cyl = (r: number, len: number) => new THREE.CylinderGeometry(r, r, len, 12).rotateX(Math.PI / 2);

  add(new RoundedBoxGeometry(0.048, 0.075, 0.3, 2, 0.008), metal, 0, 0, 0); // receiver
  add(new RoundedBoxGeometry(0.056, 0.06, 0.22, 2, 0.012), polymer, 0, -0.004, -0.255); // handguard
  add(cyl(0.011, 0.26), metal, 0, 0.004, -0.49); // barrel
  add(cyl(0.017, 0.06), metal, 0, 0.004, -0.645); // flash hider
  add(cyl(0.008, 0.2), metal, 0, 0.036, -0.29); // gas tube
  add(new THREE.BoxGeometry(0.03, 0.17, 0.07), magMat, 0, -0.11, -0.03, 0.22); // magazine (translucent)
  add(new THREE.BoxGeometry(0.022, 0.012, 0.03), brass, 0, -0.03, -0.025); // top round, visible in the mag
  add(new RoundedBoxGeometry(0.032, 0.1, 0.045, 2, 0.01), polymer, 0, -0.08, 0.1, -0.3); // pistol grip
  add(new THREE.TorusGeometry(0.025, 0.004, 6, 12, Math.PI), metal, 0, -0.04, 0.055).rotation.set(Math.PI, Math.PI / 2, 0); // trigger guard
  add(new RoundedBoxGeometry(0.04, 0.085, 0.22, 2, 0.01), polymer, 0, -0.018, 0.26); // stock
  add(new THREE.BoxGeometry(0.045, 0.1, 0.02), metal, 0, -0.02, 0.375); // butt plate
  add(new THREE.BoxGeometry(0.014, 0.01, 0.04), metal, 0.03, 0.02, -0.05); // charging handle

  // Iron sights: rear notch (two posts) and front post inside a hood. Tops are at y = 0.072.
  for (const x of [-0.008, 0.008]) add(new THREE.BoxGeometry(0.005, 0.03, 0.012), metal, x, 0.057, 0.1);
  add(new THREE.BoxGeometry(0.03, 0.012, 0.014), metal, 0, 0.044, 0.1);
  add(new THREE.BoxGeometry(0.003, 0.03, 0.004), metal, 0, 0.057, -0.5); // front post
  add(new THREE.TorusGeometry(0.014, 0.0025, 6, 16), metal, 0, 0.06, -0.5); // front sight hood
  add(new THREE.BoxGeometry(0.02, 0.03, 0.02), metal, 0, 0.035, -0.5); // front sight base

  // Gloved hands: one on the handguard, one on the grip.
  add(new RoundedBoxGeometry(0.07, 0.05, 0.1, 2, 0.02), glove, 0, -0.04, -0.27);
  add(new RoundedBoxGeometry(0.06, 0.08, 0.07, 2, 0.02), glove, 0.004, -0.09, 0.11, -0.3);
  return g;
}

// A star-shaped flash at the muzzle, drawn on a canvas.
function createMuzzleFlash(): THREE.Sprite {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 250, 220, 1)');
  grad.addColorStop(0.25, 'rgba(255, 200, 90, 0.9)');
  grad.addColorStop(1, 'rgba(255, 120, 20, 0)');
  c.fillStyle = grad;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? 22 : 64;
    c.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  c.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  sprite.scale.setScalar(0.16);
  sprite.visible = false;
  return sprite;
}
