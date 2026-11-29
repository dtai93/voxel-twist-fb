// The beacon's answer to progress: five rings around the far tower, dark until a heartstone is handed
// over and then lit one by one, plus a soft column of light that grows with the count. At full height
// it throws a broad additive glow into the sky, the brightest thing in the valley after the sun. Pure
// decoration on top of the real beacon blocks; delivery logic never reads it.

import * as THREE from 'three';

const RING_COUNT = 5;

/** A vertical gradient texture for the light column: solid at the base, gone at the top. */
function createColumnGradient() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 64, 0, 0);
  gradient.addColorStop(0, 'rgba(255, 214, 150, 0.95)');
  gradient.addColorStop(0.35, 'rgba(255, 186, 110, 0.55)');
  gradient.addColorStop(1, 'rgba(255, 150, 70, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Build the beacon display at the world's beacon site and return its setters. */
export function createBeaconDisplay({ scene, beacon }) {
  const group = new THREE.Group();
  group.name = 'beacon-rings';
  group.position.set(beacon.x + 0.5, beacon.y, beacon.z + 0.5);
  scene.add(group);

  const rings = [];
  for (let index = 0; index < RING_COUNT; index += 1) {
    const radius = 3.0 - index * 0.22;
    const geometry = new THREE.TorusGeometry(radius, 0.075, 6, 48);
    const material = new THREE.MeshBasicMaterial({
      color: 0x6b4a2a,
      transparent: true,
      opacity: 0.42,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(geometry, material);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.6 + index * 0.95;
    ring.name = `beacon-ring-${index + 1}`;
    group.add(ring);
    rings.push(ring);
  }

  // The column: an inner hot core and a wider soft sheath, both additive, both unlit.
  const gradient = createColumnGradient();
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.56, 16, 14, 1, true),
    new THREE.MeshBasicMaterial({
      map: gradient,
      color: 0xffcf8f,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  core.position.y = 8;
  group.add(core);

  const sheath = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.7, 22, 18, 1, true),
    new THREE.MeshBasicMaterial({
      map: gradient,
      color: 0xff9d55,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  sheath.position.y = 11;
  group.add(sheath);

  let delivered = 0;
  let clock = 0;

  /** Light `count` rings: every delivery, and whenever a shot stages a run. */
  function setDelivered(count) {
    delivered = Math.max(0, Math.min(RING_COUNT, count));
    rings.forEach((ring, index) => {
      const lit = index < delivered;
      ring.material.color.setHex(lit ? 0xffd08a : 0x6b4a2a);
      ring.material.opacity = lit ? 1 : 0.42;
      ring.scale.setScalar(lit ? 1.04 : 1);
    });
    // A single delivery already glows; five make the tower a lighthouse.
    core.material.opacity = delivered === 0 ? 0 : 0.18 + delivered * 0.1;
    sheath.material.opacity = delivered === 0 ? 0 : 0.05 + delivered * 0.055;
  }

  /** Idle motion: rings turn and bob, the column breathes, so the tower feels alive. */
  function update(dt) {
    clock += dt;
    rings.forEach((ring, index) => {
      ring.rotation.z += dt * (0.12 + index * 0.03) * (index < delivered ? 1 : 0.4);
      ring.position.y = 2.6 + index * 0.95 + Math.sin(clock * 0.9 + index) * 0.05;
    });
    if (delivered > 0) {
      const pulse = Math.sin(clock * 1.9) * 0.03;
      core.material.opacity = 0.18 + delivered * 0.1 + pulse;
      sheath.material.opacity = 0.05 + delivered * 0.055 + pulse * 0.5;
      group.rotation.y = Math.sin(clock * 0.18) * 0.06;
    }
  }

  setDelivered(0);

  return { group, rings, setDelivered, update, get delivered() { return delivered; } };
}
