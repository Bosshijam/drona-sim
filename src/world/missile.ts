import * as THREE from 'three';
import { Threat, ThreatContext } from '../threats';
import { terrainHeight } from './terrain';

const EJECT_SPEED = 35; // m/s: gas pushes the missile out of its tube ("cold launch")
const IGNITION_TIME = 0.6; // seconds after launch the rocket motor lights
const ACCELERATION = 160; // m/s² while the motor burns
const MAX_SPEED = 900; // m/s (about Mach 2.6)
const MAX_G = 40; // tightest turn the missile can pull
const ARM_TIME = 1.2; // warhead can't go off before this (protects our own troops)
const FUSE_RADIUS = 7; // proximity fuse: explodes when it passes this close to something
const BLAST_RADIUS = 15; // everything this close to the explosion is destroyed
const MAX_FLIGHT = 20; // seconds, then it self-destructs
const LOWEST_TRACK = 5; // m above ground: below this the radar loses the target in ground clutter

const TRAIL_POINTS = 1600;
const TRAIL_LIFE = 5; // seconds a smoke puff stays visible
const TRAIL_SPACING = 2; // metres between smoke puffs

const v = new THREE.Vector3();
const closest = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// One S-400 interceptor missile. It flies itself to the target (guidance),
// leaves a smoke trail, and explodes when it gets close (proximity fuse).
// Like Explosion and Tracer it is a short-lived effect: mesh, update(), done, dispose().
export class Missile {
  readonly mesh = new THREE.Group();
  done = false;
  private body = buildMissile();
  private flame: THREE.Sprite;
  private pos: THREE.Vector3;
  private vel: THREE.Vector3;
  private aimPoint: THREE.Vector3;
  private age = 0;
  private explodedAt = -1; // age when it exploded, -1 = still flying
  private lastDistance = Infinity;

  private trail: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private trailAge = new Float32Array(TRAIL_POINTS).fill(TRAIL_LIFE);
  private trailNext = 0;
  private sinceLastPuff = 0;

  constructor(
    start: THREE.Vector3,
    direction: THREE.Vector3,
    private target: Threat,
    private ctx: ThreatContext,
    private threats: () => Threat[],
  ) {
    this.pos = start.clone();
    this.vel = direction.clone().normalize().multiplyScalar(EJECT_SPEED);
    this.aimPoint = target.position.clone();

    this.flame = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: '#ffb35c', blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    this.flame.scale.setScalar(3);
    this.flame.position.y = -4;
    this.flame.visible = false;
    this.body.add(this.flame);

    // Smoke trail: many soft white dots in world space that fade out over time.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 4), 4));
    this.trail = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 4, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false,
    }));
    this.trail.frustumCulled = false;

    this.mesh.add(this.body, this.trail);
    this.placeBody();
    // Puff of gas from the launch tube.
    for (let i = 0; i < 25; i++) this.puff(v.copy(start).add(new THREE.Vector3().randomDirection().multiplyScalar(2)));
  }

  update(dt: number): void {
    this.age += dt;
    if (this.explodedAt < 0) this.fly(dt);
    this.fadeTrail(dt);
    if (this.explodedAt >= 0 && this.age - this.explodedAt > TRAIL_LIFE) this.done = true;
  }

  private fly(dt: number): void {
    const prev = this.pos.clone();
    const burning = this.age > IGNITION_TIME;

    if (!burning) {
      this.vel.y -= 9.81 * dt; // thrown up out of the tube, slowing down
    } else {
      // Guidance: steer towards where the target WILL be when the missile gets there.
      const t = this.target;
      if (!t.done && t.position.y - terrainHeight(t.position.x, t.position.z) > LOWEST_TRACK) {
        const speed = Math.max(this.vel.length(), 200);
        const timeToGo = this.pos.distanceTo(t.position) / speed;
        this.aimPoint.copy(t.position).addScaledVector(t.velocity, timeToGo);
      }
      const speed = this.vel.length();
      const current = this.vel.clone().normalize();
      const wanted = v.subVectors(this.aimPoint, this.pos).normalize();
      // It can only turn so fast (limited by g-force), so it curves rather than snapping round.
      const maxTurn = Math.min((MAX_G * 9.81) / Math.max(speed, 60), 3) * dt;
      const angle = current.angleTo(wanted);
      if (angle > 0) current.lerp(wanted, Math.min(1, maxTurn / angle)).normalize();
      this.vel.copy(current).multiplyScalar(Math.min(speed + ACCELERATION * dt, MAX_SPEED));
    }
    this.pos.addScaledVector(this.vel, dt);

    // Smoke along the path the missile just flew.
    if (burning) {
      const step = this.pos.distanceTo(prev);
      this.sinceLastPuff += step;
      while (this.sinceLastPuff >= TRAIL_SPACING) {
        this.sinceLastPuff -= TRAIL_SPACING;
        this.puff(v.lerpVectors(this.pos, prev, this.sinceLastPuff / step));
      }
      this.flame.visible = true;
      this.flame.scale.setScalar(2.5 + Math.random() * 1.5);
    }
    this.placeBody();

    // Proximity fuse: did we pass close to anything since the last frame?
    if (this.age > ARM_TIME) {
      const hit = this.closestApproach(prev, this.pos);
      if (hit) return this.explode(hit);
    }
    // Missed: hit the ground, flew too long, or the target is now getting further away.
    const distance = this.pos.distanceTo(this.aimPoint);
    const passed = this.age > 3 && distance > this.lastDistance + 0.01;
    this.lastDistance = distance;
    if (this.pos.y < terrainHeight(this.pos.x, this.pos.z) || this.age > MAX_FLIGHT || passed) {
      this.explode(this.pos.clone());
    }
  }

  // The point on the segment a->b where it came within FUSE_RADIUS of any target, or null.
  private closestApproach(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 | null {
    const seg = new THREE.Vector3().subVectors(b, a);
    const lenSq = Math.max(seg.lengthSq(), 1e-6);
    for (const t of this.threats()) {
      if (t.done) continue;
      for (const p of t.radarReturns()) {
        const k = THREE.MathUtils.clamp(v.subVectors(p, a).dot(seg) / lenSq, 0, 1);
        closest.copy(a).addScaledVector(seg, k);
        if (closest.distanceTo(p) < FUSE_RADIUS) return closest.clone();
      }
    }
    return null;
  }

  // Warhead goes off: destroys every drone, swarm member or bird inside the blast radius.
  private explode(at: THREE.Vector3): void {
    this.explodedAt = this.age;
    this.body.visible = false;
    this.ctx.explode(at, 2.5);
    for (const t of this.threats()) {
      if (t.done) continue;
      const points = t.radarReturns();
      if (t.count > 1) {
        // Groups: remove members from the end so the numbering of the others doesn't shift.
        for (let i = points.length - 1; i >= 0; i--) {
          if (points[i].distanceTo(at) < BLAST_RADIUS) t.takeHit(i, this.ctx);
        }
      } else if (points[0] && points[0].distanceTo(at) < BLAST_RADIUS) {
        t.shootDown(this.ctx);
      }
    }
  }

  private placeBody(): void {
    this.body.position.copy(this.pos);
    if (this.vel.lengthSq() > 0) this.body.quaternion.setFromUnitVectors(UP, v.copy(this.vel).normalize());
  }

  private puff(at: THREE.Vector3): void {
    const i = this.trailNext;
    this.trailNext = (i + 1) % TRAIL_POINTS;
    (this.trail.geometry.attributes.position as THREE.BufferAttribute).setXYZ(
      i, at.x + Math.random() - 0.5, at.y + Math.random() - 0.5, at.z + Math.random() - 0.5,
    );
    this.trailAge[i] = 0;
  }

  private fadeTrail(dt: number): void {
    const colors = this.trail.geometry.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      this.trailAge[i] += dt;
      const life = this.trailAge[i] / TRAIL_LIFE;
      const shade = 0.95 - life * 0.25; // white smoke that greys as it thins out
      colors.setXYZW(i, shade, shade, shade, Math.max(0, 1 - life) * 0.55);
    }
    colors.needsUpdate = true;
    this.trail.geometry.attributes.position.needsUpdate = true;
  }

  dispose(): void {
    this.trail.geometry.dispose();
    this.trail.material.dispose();
    this.flame.material.dispose();
    this.body.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}

// The interceptor: a 7.5 m long, 0.5 m wide rocket with a pointed nose and four tail fins.
// Built pointing up (+Y), centred on its middle.
const missileMaterial = new THREE.MeshStandardMaterial({ color: '#d9dbd2', roughness: 0.5, metalness: 0.2 });
const finMaterial = new THREE.MeshStandardMaterial({ color: '#9da092', roughness: 0.6 });
function buildMissile(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 6, 14), missileMaterial));
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1.5, 14), missileMaterial);
  nose.position.y = 3.75;
  g.add(nose);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.04), finMaterial);
    const a = (i / 4) * Math.PI * 2;
    fin.position.set(Math.cos(a) * 0.45, -2.5, Math.sin(a) * 0.45);
    fin.rotation.y = -a;
    g.add(fin);
  }
  return g;
}

// Soft round dot, used for the rocket flame and the smoke puffs.
let glow: THREE.Texture | null = null;
function glowTexture(): THREE.Texture {
  if (glow) return glow;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  glow = new THREE.CanvasTexture(canvas);
  return glow;
}
