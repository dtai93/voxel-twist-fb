// The beacon's answer to progress: five rings around the far tower, dark until a heartstone is
// handed over, then lit one by one, plus a soft column of light that grows with the count. It is a
// pure decoration on top of the real beacon blocks in the world; the delivery logic never reads it.

import * as THREE from 'three';

const RING_COUNT = 5;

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
    });
    const ring = new THREE.Mesh(geometry, material);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = beacon.y * 0 + 2.6 + index * 0.95;
    ring.name = `beacon-ring-${index + 1}`;
    group.add(ring);
    rings.push(ring);
  }

  const column = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.62, 9, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xffc37a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  column.position.y = 4.5;
  group.add(column);

  let delivered = 0;
  let clock = 0;

  /** Light `count` rings: called on every delivery and when a shot stages a run. */
  function setDelivered(count) {
    delivered = Math.max(0, Math.min(RING_COUNT, count));
    rings.forEach((ring, index) => {
      const lit = index < delivered;
      ring.material.color.setHex(lit ? 0xffc37a : 0x6b4a2a);
      ring.material.opacity = lit ? 0.95 : 0.42;
      ring.scale.setScalar(lit ? 1.04 : 1);
    });
    column.material.opacity = delivered === 0 ? 0 : 0.06 + delivered * 0.05;
  }

  /** Slow idle motion: rings turn and bob so the tower feels alive without any physics. */
  function update(dt) {
    clock += dt;
    rings.forEach((ring, index) => {
      ring.rotation.z += dt * (0.12 + index * 0.03) * (index < delivered ? 1 : 0.4);
      ring.position.y = 2.6 + index * 0.95 + Math.sin(clock * 0.9 + index) * 0.05;
    });
    if (delivered > 0) column.material.opacity = 0.06 + delivered * 0.05 + Math.sin(clock * 2.1) * 0.02;
  }

  setDelivered(0);

  return { group, rings, setDelivered, update, get delivered() { return delivered; } };
}
