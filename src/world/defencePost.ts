import * as THREE from 'three';

// Builds a small forward defence post out of simple boxes and cylinders:
// a sandbag ring, a raised watchtower, a radar mast and a flag.
// The post is centred at (0, 0, 0) and faces -Z (towards where threats come from).
export function createDefencePost(): THREE.Group {
  const post = new THREE.Group();

  const sandbagMat = new THREE.MeshStandardMaterial({ color: '#a89468', roughness: 1 });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#5c4630', roughness: 0.9 });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#4b5348', roughness: 0.6, metalness: 0.4 });
  const canvasMat = new THREE.MeshStandardMaterial({ color: '#56603f', roughness: 1 });

  // --- Sandbag ring: 3 layers of small boxes placed around a circle ---
  const bagGeo = new THREE.BoxGeometry(1.1, 0.35, 0.55);
  const radius = 9;
  for (let layer = 0; layer < 3; layer++) {
    const count = 52;
    for (let i = 0; i < count; i++) {
      const angle = (i + (layer % 2) * 0.5) / count * Math.PI * 2;
      // Leave a gap at the back (+Z) as an entrance.
      if (Math.abs(angle - Math.PI / 2) < 0.25) continue;
      const bag = new THREE.Mesh(bagGeo, sandbagMat);
      bag.position.set(Math.cos(angle) * radius, 0.18 + layer * 0.34, Math.sin(angle) * radius);
      bag.rotation.y = -angle + Math.PI / 2;
      bag.castShadow = true;
      bag.receiveShadow = true;
      post.add(bag);
    }
  }

  // --- Watchtower: 4 legs, a platform, low walls and a roof ---
  const tower = new THREE.Group();
  tower.position.set(-4, 0, 2);
  const legGeo = new THREE.BoxGeometry(0.25, 6, 0.25);
  for (const [lx, lz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(lx, 3, lz);
    leg.castShadow = true;
    tower.add(leg);
  }
  const platform = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 3.4), woodMat);
  platform.position.y = 6;
  platform.castShadow = true;
  tower.add(platform);
  for (const [wx, wz, w, d] of [[0, -1.6, 3.4, 0.1], [0, 1.6, 3.4, 0.1], [-1.6, 0, 0.1, 3.4], [1.6, 0, 0.1, 3.4]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d), canvasMat);
    wall.position.set(wx, 6.6, wz);
    wall.castShadow = true;
    tower.add(wall);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.8, 1.2, 4), canvasMat);
  roof.position.y = 8.8;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  tower.add(roof);
  for (const [px, pz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2), woodMat);
    pole.position.set(px, 7.2, pz);
    tower.add(pole);
  }
  post.add(tower);

  // --- Radar mast with a dish (the dish spins, see updateDefencePost) ---
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 7), metalMat);
  mast.position.set(4, 3.5, 3);
  mast.castShadow = true;
  post.add(mast);
  const dish = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.9, 0.12),
    new THREE.MeshStandardMaterial({ color: '#c8ccc4', roughness: 0.4, metalness: 0.6 }),
  );
  dish.name = 'radarDish';
  dish.position.set(4, 7.2, 3);
  dish.castShadow = true;
  post.add(dish);

  // --- Flag ---
  const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 5), metalMat);
  flagPole.position.set(0, 2.5, 6);
  post.add(flagPole);
  const flag = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.9),
    new THREE.MeshStandardMaterial({ color: '#3e5a2c', side: THREE.DoubleSide }),
  );
  flag.position.set(0.7, 4.5, 6);
  post.add(flag);

  return post;
}

// Called every frame: makes the radar dish rotate.
export function updateDefencePost(post: THREE.Group, dt: number): void {
  const dish = post.getObjectByName('radarDish');
  if (dish) dish.rotation.y += dt * 1.5;
}
