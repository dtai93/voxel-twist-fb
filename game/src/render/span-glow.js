// A staging prop for the cover: a soft additive shell around a set of cells, so one span can read as
// held (green) and another as failed (red) in the same frame. It is never enabled during play; the
// shot harness shows it, and the load lens remains the real in-game instrument.

import * as THREE from 'three';

/** Create the glow group beside the scene. */
export function createSpanGlow({ scene }) {
  const group = new THREE.Group();
  group.name = 'span-glow';
  group.visible = false;
  scene.add(group);

  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const meshes = [];

  function clear() {
    for (const mesh of meshes) group.remove(mesh);
    meshes.length = 0;
  }

  /**
   * Glow one or more layers; a hot core plus a wider halo sells the bloom without a post pass.
   * `layers` is [{ cells, color, opacity }], so a green span and a red one share a frame.
   */
  function show(layers = []) {
    clear();
    for (const layer of layers) {
      const { cells = [], color = 0x5cff86, opacity = 0.5 } = layer;
      // The core paints the block its verdict colour (additive would wash pale blocks white); the
      // halo is additive so it still reads as light rather than a flat sticker.
      const core = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        toneMapped: false,
      });
      const halo = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: opacity * 0.35,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      for (const cell of cells) {
        const hot = new THREE.Mesh(geometry, core);
        hot.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
        hot.scale.setScalar(1.045);
        hot.renderOrder = 3;
        group.add(hot);
        meshes.push(hot);
        const soft = new THREE.Mesh(geometry, halo);
        soft.position.copy(hot.position);
        soft.scale.setScalar(1.26);
        soft.renderOrder = 3;
        group.add(soft);
        meshes.push(soft);
      }
    }
    group.visible = true;
  }

  function hide() {
    group.visible = false;
    clear();
  }

  return { show, hide, group };
}
