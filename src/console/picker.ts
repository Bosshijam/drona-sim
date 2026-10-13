import * as THREE from 'three';
import { Threat } from '../threats';

const PICK_RADIUS_PX = 30; // a click this close (in pixels) to a target selects it
const DRAG_LIMIT_PX = 5; // moved further than this = it was a camera drag, not a click

const tmp = new THREE.Vector3();
const toPoint = new THREE.Vector3();
const camDir = new THREE.Vector3();

// Where a 3D point appears on screen, in pixels inside `view`. null if behind the camera.
export function toScreen(
  p: THREE.Vector3, camera: THREE.PerspectiveCamera, view: HTMLElement,
): { x: number; y: number } | null {
  camera.getWorldDirection(camDir);
  if (toPoint.subVectors(p, camera.position).dot(camDir) <= 0) return null; // behind us
  tmp.copy(p).project(camera); // -> "normalised" screen coords from -1 to 1
  return {
    x: ((tmp.x + 1) / 2) * view.clientWidth,
    y: ((1 - tmp.y) / 2) * view.clientHeight,
  };
}

// Calls onPick(threat or null) when the trainee clicks in the camera view.
// Picks in screen space (nearest target within PICK_RADIUS_PX) because far-away
// drones are only a pixel or two big, which would be almost impossible to hit exactly.
export function setupViewPicking(
  view: HTMLElement,
  camera: THREE.PerspectiveCamera,
  getThreats: () => Threat[],
  onPick: (threat: Threat | null) => void,
): void {
  let downX = 0;
  let downY = 0;
  view.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });
  view.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > DRAG_LIMIT_PX) return; // was a drag

    const rect = view.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;

    let best: Threat | null = null;
    let bestDist = PICK_RADIUS_PX;
    for (const threat of getThreats()) {
      // Check every member, so clicking any bird in a flock selects the flock.
      for (const p of threat.radarReturns()) {
        const s = toScreen(p, camera, view);
        if (!s) continue;
        const d = Math.hypot(s.x - clickX, s.y - clickY);
        if (d < bestDist) {
          bestDist = d;
          best = threat;
        }
      }
    }
    onPick(best); // clicking empty sky gives null = deselect
  });
}
