// Golden-hour atmosphere around the valley: slow drifting cloud banks high over the gorge, floating
// dust motes catching the sun, and a scatter of fireflies hanging in the warm air above the far
// plateau. Everything is typed arrays and instanced/point geometry updated in place: no per-frame
// allocation, no textures, no network.

import * as THREE from 'three';

const CLOUD_COUNT = 18;
const DUST_COUNT = 240;
const FIREFLY_COUNT = 90;

/** A deterministic 0..1 hash, so the air is laid out identically on every boot. */
function hash(index, salt) {
  let h = Math.imul(index + 1, 374761393) ^ Math.imul(salt + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Build clouds, dust and fireflies around a world of `size` (the 96-cube valley). Returns
 * `update(dt)`; the caller runs it every frame with the real delta.
 */
export function createAtmosphere({ scene, world, sunDirection }) {
  const width = world?.width ?? 96;
  const depth = world?.depth ?? 96;
  const centerX = width / 2;
  const centerZ = depth / 2;

  // ---- Clouds: squashed spheres in a loose band, drifting east with the sun. -----------------
  const cloudGeometry = new THREE.SphereGeometry(1, 10, 7);
  const cloudMaterial = new THREE.MeshBasicMaterial({
    color: 0xffd9c2,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    fog: false,
  });
  const clouds = new THREE.InstancedMesh(cloudGeometry, cloudMaterial, CLOUD_COUNT * 3);
  clouds.name = 'cloud-banks';
  clouds.frustumCulled = false;
  clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(clouds);

  const cloudSeeds = [];
  for (let i = 0; i < CLOUD_COUNT; i += 1) {
    cloudSeeds.push({
      x: -90 + hash(i, 1) * 280,
      y: 96 + hash(i, 2) * 26,
      z: -90 + hash(i, 3) * 260,
      length: 9 + hash(i, 4) * 15,
      breadth: 4 + hash(i, 5) * 6,
      height: 0.5 + hash(i, 6) * 0.7,
      speed: 0.5 + hash(i, 7) * 0.7,
      drift: hash(i, 8) * Math.PI * 2,
    });
  }
  const cloudDummy = new THREE.Object3D();
  // Each bank is three overlapping soft blobs, which reads as a cloud rather than a floating brick.
  const CLOUD_SLABS = [
    { ox: 0, oy: 0, oz: 0, scale: 1 },
    { ox: 0.55, oy: 0.28, oz: 0.15, scale: 0.72 },
    { ox: -0.5, oy: 0.14, oz: -0.2, scale: 0.6 },
  ];

  // ---- Dust motes: warm points in the air of the valley. -------------------------------------
  const dustPositions = new Float32Array(DUST_COUNT * 3);
  const dustSeeds = [];
  for (let i = 0; i < DUST_COUNT; i += 1) {
    dustSeeds.push({
      x: hash(i, 11) * width,
      y: 12 + hash(i, 12) * 34,
      z: hash(i, 13) * depth,
      phase: hash(i, 14) * Math.PI * 2,
      rise: 0.15 + hash(i, 15) * 0.5,
      sway: 0.4 + hash(i, 16) * 1.4,
    });
  }
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dust = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      color: 0xffdf9e,
      size: 0.16,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  dust.name = 'sun-dust';
  dust.frustumCulled = false;
  scene.add(dust);

  // ---- Fireflies: a warmer, larger scatter over the far plateau at dusk. ----------------------
  const fireflyPositions = new Float32Array(FIREFLY_COUNT * 3);
  const fireflySeeds = [];
  for (let i = 0; i < FIREFLY_COUNT; i += 1) {
    fireflySeeds.push({
      x: 52 + hash(i, 21) * 42,
      y: 24 + hash(i, 22) * 14,
      z: 20 + hash(i, 23) * 56,
      phase: hash(i, 24) * Math.PI * 2,
      speed: 0.6 + hash(i, 25) * 1.1,
      radius: 0.5 + hash(i, 26) * 1.8,
    });
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
  const fireflies = new THREE.Points(
    fireflyGeometry,
    new THREE.PointsMaterial({
      color: 0xffd46a,
      size: 0.22,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }),
  );
  fireflies.name = 'fireflies';
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---- Crepuscular shafts: soft warm beams fanning down from the sun, kept inside the existing
  // green-gold palette. Sprites always face the camera, so a shaft reads at any angle, and the whole
  // fan is built once and never updated.
  const shaftCanvas = document.createElement('canvas');
  shaftCanvas.width = 64;
  shaftCanvas.height = 256;
  const shaftCtx = shaftCanvas.getContext('2d');
  const shaftGradient = shaftCtx.createLinearGradient(0, 0, 0, 256);
  shaftGradient.addColorStop(0, 'rgba(255,236,190,0.9)');
  shaftGradient.addColorStop(0.45, 'rgba(255,196,120,0.34)');
  shaftGradient.addColorStop(1, 'rgba(255,180,100,0)');
  shaftCtx.fillStyle = shaftGradient;
  shaftCtx.fillRect(0, 0, 64, 256);
  // Fade the shaft's left and right edges too, so it reads as a beam rather than a bright rectangle.
  const edgeGradient = shaftCtx.createLinearGradient(0, 0, 64, 0);
  edgeGradient.addColorStop(0, 'rgba(0,0,0,0)');
  edgeGradient.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  edgeGradient.addColorStop(0.65, 'rgba(255,255,255,0.85)');
  edgeGradient.addColorStop(1, 'rgba(0,0,0,0)');
  shaftCtx.globalCompositeOperation = 'destination-in';
  shaftCtx.fillStyle = edgeGradient;
  shaftCtx.fillRect(0, 0, 64, 256);
  shaftCtx.globalCompositeOperation = 'source-over';
  const shaftTexture = new THREE.CanvasTexture(shaftCanvas);
  shaftTexture.colorSpace = THREE.SRGBColorSpace;
  const shaftGroup = new THREE.Group();
  shaftGroup.name = 'sun-shafts';
  const sun = new THREE.Vector3(sunDirection?.x ?? 0.6, sunDirection?.y ?? 0.35, sunDirection?.z ?? -0.4).normalize();
  const shaftOrigin = new THREE.Vector3(centerX, 0, centerZ).addScaledVector(sun, 175);
  for (let i = 0; i < 5; i += 1) {
    const material = new THREE.SpriteMaterial({
      map: shaftTexture,
      color: i % 2 === 0 ? 0xffe2a8 : 0xffc98c,
      transparent: true,
      opacity: 0.06 + hash(i, 31) * 0.04,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const shaft = new THREE.Sprite(material);
    shaft.position.set(
      shaftOrigin.x + (i - 2) * 20 + (hash(i, 3) - 0.5) * 10,
      shaftOrigin.y - 30 + (hash(i, 7) - 0.5) * 26,
      shaftOrigin.z + (hash(i, 11) - 0.5) * 18,
    );
    shaft.scale.set(10 + hash(i, 13) * 20, 250 + hash(i, 17) * 120, 1);
    shaft.material.rotation = (hash(i, 19) - 0.5) * 0.3;
    shaftGroup.add(shaft);
  }
  scene.add(shaftGroup);

  let clock = 0;

  /** Advance clouds, dust and fireflies. Positions are written into the same typed arrays. */
  function update(dt) {
    clock += dt;

    let slab = 0;
    for (const cloud of cloudSeeds) {
      const x = ((cloud.x + clock * cloud.speed + 300) % 360) - 120;
      const bob = Math.sin(clock * 0.12 + cloud.drift) * 1.4;
      for (const part of CLOUD_SLABS) {
        cloudDummy.position.set(
          x + part.ox * cloud.length,
          cloud.y + part.oy * cloud.height + bob,
          cloud.z + part.oz * cloud.breadth,
        );
        cloudDummy.scale.set(cloud.length * part.scale, cloud.height * part.scale, cloud.breadth * part.scale);
        cloudDummy.rotation.set(0, cloud.drift * 0.2, 0);
        cloudDummy.updateMatrix();
        clouds.setMatrixAt(slab, cloudDummy.matrix);
        slab += 1;
      }
    }
    clouds.instanceMatrix.needsUpdate = true;

    const sunX = sunDirection?.x ?? 0.6;
    const sunZ = sunDirection?.z ?? -0.4;
    for (let i = 0; i < DUST_COUNT; i += 1) {
      const seed = dustSeeds[i];
      const drift = clock * seed.rise;
      dustPositions[i * 3] = seed.x + Math.sin(clock * seed.sway * 0.2 + seed.phase) * 2.2 + sunX * drift;
      dustPositions[i * 3 + 1] = 12 + ((seed.y - 12 + drift * 1.6) % 34);
      dustPositions[i * 3 + 2] = seed.z + Math.cos(clock * seed.sway * 0.17 + seed.phase) * 2.2 + sunZ * drift;
    }
    dustGeometry.attributes.position.needsUpdate = true;

    for (let i = 0; i < FIREFLY_COUNT; i += 1) {
      const seed = fireflySeeds[i];
      const angle = clock * seed.speed * 0.4 + seed.phase;
      fireflyPositions[i * 3] = seed.x + Math.cos(angle) * seed.radius;
      fireflyPositions[i * 3 + 1] = seed.y + Math.sin(angle * 1.7) * 1.2;
      fireflyPositions[i * 3 + 2] = seed.z + Math.sin(angle) * seed.radius;
    }
    fireflyGeometry.attributes.position.needsUpdate = true;
    // Slow breathing, so the swarm twinkles rather than glowing flat.
    fireflies.material.opacity = 0.62 + Math.sin(clock * 0.9) * 0.22;
  }

  return {
    update,
    clouds,
    dust,
    fireflies,
    sunShafts: shaftGroup,
    center: { x: centerX, y: 0, z: centerZ },
  };
}
