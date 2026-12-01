import * as THREE from 'three';
// Sky ships inside the three package (examples folder), so it is not a new library.
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export type TimeOfDay = 'dawn' | 'day' | 'dusk' | 'night';
export const TIMES_OF_DAY: TimeOfDay[] = ['dawn', 'day', 'dusk', 'night'];

// Lighting settings for each time of day.
// Azimuth: 180 = straight ahead of the post (where threats come from), 0 = behind it.
interface LightPreset {
  sunElevation: number; // degrees above the horizon
  sunAzimuth: number;
  sunColor: string;
  sunIntensity: number;
  skyLight: string; // hemisphere light: soft colour from the sky above...
  groundLight: string; // ...and light bounced up from the ground
  hemiIntensity: number;
  turbidity: number; // haziness of the sky shader
  rayleigh: number; // how blue/red the sky shader is
  fogColor: string; // colour of haze and fog
  exposure: number; // overall image brightness
  daylight: number; // 0..1, how much natural light there is (for glows and reflections)
}

const PRESETS: Record<TimeOfDay, LightPreset> = {
  // Sunrise just right of straight ahead: warm low light, long shadows.
  dawn: {
    sunElevation: 8, sunAzimuth: 140, sunColor: '#ffb07a', sunIntensity: 2.0,
    skyLight: '#e8c4ae', groundLight: '#6a5a48', hemiIntensity: 1.6,
    turbidity: 8, rayleigh: 2.5, fogColor: '#c9b6aa', exposure: 0.65, daylight: 0.7,
  },
  // Sun high and behind the post, so the view ahead is well lit.
  day: {
    sunElevation: 40, sunAzimuth: 35, sunColor: '#fff4e0', sunIntensity: 2.6,
    skyLight: '#bcd7ff', groundLight: '#5a5236', hemiIntensity: 0.9,
    turbidity: 4, rayleigh: 1.2, fogColor: '#c3d2e2', exposure: 0.6, daylight: 1,
  },
  // Sunset to the left of straight ahead: orange light, purple haze.
  dusk: {
    sunElevation: 7, sunAzimuth: 220, sunColor: '#ff8a4a', sunIntensity: 1.8,
    skyLight: '#c9a0a8', groundLight: '#4a3c30', hemiIntensity: 1.5,
    turbidity: 10, rayleigh: 3, fogColor: '#a98a8c', exposure: 0.65, daylight: 0.6,
  },
  // Moonlight: dim and blue, but enough to make out the land.
  night: {
    sunElevation: 18, sunAzimuth: 158, sunColor: '#a9bcff', sunIntensity: 0.8,
    skyLight: '#5a6c9a', groundLight: '#1c2230', hemiIntensity: 0.9,
    turbidity: 0, rayleigh: 0, fogColor: '#141d30', exposure: 1.25, daylight: 0.12,
  },
};

// How far you can see (metres): 6 km on a clear day, 180 m in the thickest fog.
const CLEAR_VISIBILITY = 6000;
const THICKEST_VISIBILITY = 180;
export function visibilityFor(fog: number): number {
  return CLEAR_VISIBILITY * Math.pow(THICKEST_VISIBILITY / CLEAR_VISIBILITY, THREE.MathUtils.clamp(fog, 0, 1));
}

// Simple shader pieces for the big "domes" around the world.
// tonemapping/colorspace lines make their colours match the rest of the scene exactly.
const DOME_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

// Night sky: colour fades from a faint glow at the horizon to near-black overhead.
const NIGHT_SKY_FRAGMENT = /* glsl */ `
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  varying vec3 vDir;
  void main() {
    float h = max(vDir.y, 0.0);
    gl_FragColor = vec4(mix(horizonColor, topColor, pow(h, 0.45)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Haze: see-through layer, thickest at the horizon and thinner overhead.
// (Three.js fog does not touch the sky, so this blends the sky into the fog.)
const HAZE_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float horizonAlpha;
  uniform float topAlpha;
  varying vec3 vDir;
  void main() {
    float t = smoothstep(0.0, 0.45, vDir.y);
    gl_FragColor = vec4(color, mix(horizonAlpha, topAlpha, t));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Controls sky, sun, ambient light and fog. Call apply() to change the conditions.
export class Environment {
  private sky = new Sky();
  private nightSky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private stars = new THREE.Group();
  private moon: THREE.Sprite;
  private haze: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private sun = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private fog = new THREE.FogExp2('#ffffff', 0.001);
  private sunDir = new THREE.Vector3(0, 1, 0);
  daylight = 1; // 0..1 natural light level of the current conditions

  constructor(scene: THREE.Scene, private renderer: THREE.WebGLRenderer) {
    // Daytime sky (realistic sky shader, a big box 5000 m from the centre).
    this.sky.scale.setScalar(10000);
    this.sky.material.uniforms.mieCoefficient.value = 0.005;
    this.sky.material.uniforms.mieDirectionalG.value = 0.8;
    scene.add(this.sky);

    // Night sky dome, drawn first as a background.
    this.nightSky = new THREE.Mesh(
      new THREE.SphereGeometry(4500, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: DOME_VERTEX,
        fragmentShader: NIGHT_SKY_FRAGMENT,
        uniforms: {
          topColor: { value: new THREE.Color('#02040a') },
          horizonColor: { value: new THREE.Color('#1c2742') },
        },
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    this.nightSky.renderOrder = -1;
    scene.add(this.nightSky);

    this.stars = createStars(4200);
    scene.add(this.stars);

    this.moon = createMoon();
    scene.add(this.moon);

    // Haze/fog layer over the sky.
    this.haze = new THREE.Mesh(
      new THREE.SphereGeometry(4000, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: DOME_VERTEX,
        fragmentShader: HAZE_FRAGMENT,
        uniforms: {
          color: { value: new THREE.Color() },
          horizonAlpha: { value: 0 },
          topAlpha: { value: 0 },
        },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    );
    scene.add(this.haze);

    // Sun (or moon light): casts shadows near the defence post.
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    const s = this.sun.shadow.camera;
    s.left = -80; s.right = 80; s.top = 80; s.bottom = -80; // covers the post and the S-400 battery
    s.near = 1; s.far = 800;
    scene.add(this.sun, this.hemi);

    scene.fog = this.fog;
    this.apply('day', 0);
  }

  // timeOfDay: lighting preset. fog: 0 = clear, 1 = thickest.
  apply(timeOfDay: TimeOfDay, fog: number): void {
    const p = PRESETS[timeOfDay];
    const isNight = timeOfDay === 'night';
    const f = THREE.MathUtils.clamp(fog, 0, 1);

    const sunDir = new THREE.Vector3().setFromSphericalCoords(
      1,
      THREE.MathUtils.degToRad(90 - p.sunElevation),
      THREE.MathUtils.degToRad(p.sunAzimuth),
    );

    // Sky: the sky shader by day; gradient, stars and moon at night.
    this.sky.visible = !isNight;
    this.nightSky.visible = isNight;
    this.stars.visible = isNight;
    this.moon.visible = isNight;
    const u = this.sky.material.uniforms;
    u.sunPosition.value.copy(sunDir);
    u.turbidity.value = p.turbidity;
    u.rayleigh.value = p.rayleigh;
    this.moon.position.copy(sunDir).multiplyScalar(4100);
    this.sunDir.copy(sunDir);
    this.daylight = p.daylight;

    // Fog scatters sunlight: the direct sun gets weaker and the soft all-round light stronger.
    this.sun.color.set(p.sunColor);
    this.sun.intensity = p.sunIntensity * (1 - 0.75 * f);
    this.sun.position.copy(sunDir).multiplyScalar(300);
    this.hemi.color.set(p.skyLight).lerp(new THREE.Color(p.fogColor), f);
    this.hemi.groundColor.set(p.groundLight);
    this.hemi.intensity = p.hemiIntensity * (1 + 2.5 * f);
    this.renderer.toneMappingExposure = p.exposure * (1 + 0.3 * f);

    // Exponential fog: things fade smoothly with distance, no hard edge.
    // Density is chosen so objects at the visibility distance are 98% faded.
    const density = 1.98 / visibilityFor(f);
    this.fog.color.set(p.fogColor);
    this.fog.density = density;

    // Haze over the sky: as thick at the horizon as the fog is at the edge of the map.
    const edge = 1 - Math.exp(-((density * 1400) ** 2));
    const hu = this.haze.material.uniforms;
    hu.color.value.set(p.fogColor);
    hu.horizonAlpha.value = edge;
    hu.topAlpha.value = 0.98 * edge ** 4;
  }

  // Give another scene (the soldier's rifle) the same lighting as the world.
  // viewRotation turns the sun direction into the rifle camera's point of view.
  // Close-up metal catches moonlight too strongly, so the light is dimmed in the dark.
  copyLightingTo(sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, viewRotation: THREE.Quaternion): void {
    const scale = 0.3 + 0.7 * this.daylight;
    sun.color.copy(this.sun.color);
    sun.intensity = this.sun.intensity * scale;
    sun.position.copy(this.sunDir).applyQuaternion(viewRotation.clone().invert());
    hemi.color.copy(this.hemi.color);
    hemi.groundColor.copy(this.hemi.groundColor);
    hemi.intensity = this.hemi.intensity * scale;
  }

}

// Stars in three layers (many faint, some medium, few bright) for a natural look.
function createStars(radius: number): THREE.Group {
  const group = new THREE.Group();
  const layers = [
    { count: 2500, size: 1.0, color: '#8f9ab8' },
    { count: 700, size: 1.6, color: '#c8d2ff' },
    { count: 120, size: 2.4, color: '#ffffff' },
  ];
  for (const layer of layers) {
    const positions: number[] = [];
    for (let i = 0; i < layer.count; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.y = Math.abs(v.y) * 0.98 + 0.02; // above the horizon only
      v.normalize().multiplyScalar(radius);
      positions.push(v.x, v.y, v.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    group.add(new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: layer.color, size: layer.size, sizeAttenuation: false, fog: false }),
    ));
  }
  return group;
}

// The moon: a bright disc with a soft glow, drawn on a small canvas and used as a sprite.
function createMoon(): THREE.Sprite {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c);
  glow.addColorStop(0, 'rgba(255, 252, 235, 1)');
  glow.addColorStop(0.16, 'rgba(255, 250, 230, 1)'); // the disc
  glow.addColorStop(0.19, 'rgba(200, 215, 255, 0.35)'); // edge of the disc
  glow.addColorStop(0.45, 'rgba(140, 160, 230, 0.08)'); // halo
  glow.addColorStop(1, 'rgba(120, 140, 220, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  // A few faint darker patches ("seas") on the disc.
  ctx.fillStyle = 'rgba(170, 170, 160, 0.35)';
  for (const [x, y, r] of [[-8, -6, 9], [10, 4, 7], [-2, 12, 6]]) {
    ctx.beginPath();
    ctx.arc(c + x, c + y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, fog: false, depthWrite: false, transparent: true }),
  );
  sprite.scale.setScalar(900);
  return sprite;
}
