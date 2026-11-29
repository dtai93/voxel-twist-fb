// The builder's instrument: a lens painting every exposed block by how well it is held (green safe,
// amber working, red about to drop), plus a ghost of the block under the aim with its predicted
// stability. The tint is its own face mesh built one 16-cube chunk at a time, so it refreshes
// incrementally: an edit dirties the chunks around it and the loop spends a few milliseconds a frame
// rebuilding nearest-first. Turning the lens on never stalls a frame; the tint fills in. `rebuild`
// forces the whole visible set at once, which the shot harness uses so a capture catches it complete.

import * as THREE from 'three';
import { AIR, isOpaque } from '../sim/blocks.js';
import { stabilityLabel, stabilityVerdict } from '../sim/stability.js';

/** How far the tint reaches; beyond this the fog has taken over anyway. */
const LENS_RADIUS = 40;
const CHUNK = 16;
const REBUILD_BUDGET_MS = 6;
const VISIBLE_REFRESH_SECONDS = 0.4;
/** Lift the tint quad off its block face so the surface can never win the depth test. */
const TINT_LIFT = 0.055;

/** The six block faces as quads, counter-clockwise seen from outside. */
const FACES = [
  { normal: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { normal: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { normal: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { normal: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { normal: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { normal: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

/** A stability 0..100 as a green -> amber -> red colour, each channel 0..1. */
export function stabilityColor(value) {
  const t = Math.max(0, Math.min(1, value / 100));
  const stops = [
    [0.0, [1.0, 0.04, 0.01]],
    [0.2, [1.0, 0.2, 0.01]],
    [0.45, [0.95, 0.55, 0.01]],
    [0.68, [0.32, 0.8, 0.02]],
    [1.0, [0.02, 0.62, 0.1]],
  ];
  for (let i = 1; i < stops.length; i += 1) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1];
      const [t1, c1] = stops[i];
      const k = (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
    }
  }
  return stops[stops.length - 1][1];
}

/** A held block is a faint breath of green; a failing one is a red warning you cannot miss. */
function stabilityAlpha(value) {
  const t = Math.max(0, Math.min(1, value / 100));
  return 0.24 + 0.5 * Math.pow(1 - t, 2.2);
}

/**
 * Create the lens. `labelRoot` hosts the ghost's verdict label; the lens owns that node because it
 * projects it over a world cell every frame.
 */
export function createStabilityLens({ scene, world, field, labelRoot }) {
  const group = new THREE.Group();
  group.name = 'stability-lens';
  group.visible = false;
  scene.add(group);

  // An additive instrument glow: the tint brightens the block instead of washing it out, so a green
  // "held" span stays green and a red "falling" one burns even in direct golden sunlight.
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const chunkMeshes = new Map();
  const dirty = new Map();
  let visibleTimer = 0;
  let lastCenter = { x: Infinity, y: Infinity, z: Infinity };
  let faceCount = 0;

  const ghost = new THREE.Mesh(
    new THREE.BoxGeometry(1.02, 1.02, 1.02),
    new THREE.MeshBasicMaterial({ color: 0x7bf28a, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  ghost.name = 'placement-ghost';
  ghost.renderOrder = 4;
  const ghostEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.03, 1.03, 1.03)),
    new THREE.LineBasicMaterial({ color: 0xf6ffd9, transparent: true, opacity: 0.85 }),
  );
  ghostEdges.renderOrder = 5;
  ghost.add(ghostEdges);
  ghost.visible = false;
  group.add(ghost);

  const label = document.createElement('div');
  label.className = 'lens-label';
  label.hidden = true;
  labelRoot?.appendChild(label);

  const projected = new THREE.Vector3();
  let enabled = false;
  let ghostCell = null;

  function keyOf(cx, cy, cz) {
    return `${cx},${cy},${cz}`;
  }

  /** Build the tint for one chunk, or null when nothing in it is exposed near the camera. */
  function buildTint(cx, cy, cz, center) {
    const positions = [];
    const colors = [];
    const indices = [];
    const minX = Math.max(0, cx * CHUNK);
    const minY = Math.max(0, cy * CHUNK);
    const minZ = Math.max(0, cz * CHUNK);
    const maxX = Math.min(world.width - 1, minX + CHUNK - 1);
    const maxY = Math.min(world.height - 1, minY + CHUNK - 1);
    const maxZ = Math.min(world.depth - 1, minZ + CHUNK - 1);
    const radiusSq = LENS_RADIUS * LENS_RADIUS;

    for (let y = minY; y <= maxY; y += 1) {
      for (let z = minZ; z <= maxZ; z += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (world.get(x, y, z) === AIR) continue;
          const dx = x + 0.5 - center.x;
          const dy = y + 0.5 - center.y;
          const dz = z + 0.5 - center.z;
          if (dx * dx + dy * dy + dz * dz > radiusSq) continue;
          const value = field.values[world.indexOf(x, y, z)];
          const [r, g, b] = stabilityColor(value);
          const alpha = stabilityAlpha(value);
          let base = positions.length / 3;
          for (const face of FACES) {
            if (isOpaque(world.get(x + face.normal[0], y + face.normal[1], z + face.normal[2]))) continue;
            const shade = 0.82 + 0.18 * (face.normal[1] > 0 ? 1 : face.normal[1] < 0 ? 0.25 : 0.6);
            for (const corner of face.corners) {
              positions.push(
                x + corner[0] + face.normal[0] * TINT_LIFT,
                y + corner[1] + face.normal[1] * TINT_LIFT,
                z + corner[2] + face.normal[2] * TINT_LIFT,
              );
              colors.push(r * shade, g * shade, b * shade, alpha);
            }
            indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
            base += 4;
          }
        }
      }
    }

    if (indices.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    return geometry;
  }

  function disposeChunk(key) {
    const entry = chunkMeshes.get(key);
    if (!entry) return;
    group.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    faceCount -= entry.faces;
    chunkMeshes.delete(key);
  }

  function ensureChunk(cx, cy, cz, center) {
    const key = keyOf(cx, cy, cz);
    const geometry = buildTint(cx, cy, cz, center);
    const existing = chunkMeshes.get(key);
    if (!geometry) {
      if (existing) disposeChunk(key);
      return;
    }
    if (existing) {
      existing.mesh.geometry.dispose();
      existing.mesh.geometry = geometry;
      faceCount += geometry.index.count / 6 - existing.faces;
      existing.faces = geometry.index.count / 6;
      existing.mesh.visible = true;
      return;
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `lens-chunk-${key}`;
    mesh.renderOrder = 3;
    group.add(mesh);
    faceCount += geometry.index.count / 6;
    chunkMeshes.set(key, { mesh, faces: geometry.index.count / 6 });
  }

  /** Every chunk whose box could reach the tint radius from `center`, nearest first. */
  function visibleChunks(center) {
    const chunksX = Math.ceil(world.width / CHUNK);
    const chunksY = Math.ceil(world.height / CHUNK);
    const chunksZ = Math.ceil(world.depth / CHUNK);
    const cellX = center.x / CHUNK;
    const cellY = center.y / CHUNK;
    const cellZ = center.z / CHUNK;
    const reach = LENS_RADIUS / CHUNK + 1.5;
    const found = [];
    for (let cy = 0; cy < chunksY; cy += 1) {
      for (let cz = 0; cz < chunksZ; cz += 1) {
        for (let cx = 0; cx < chunksX; cx += 1) {
          const distance = Math.hypot(cx + 0.5 - cellX, cy + 0.5 - cellY, cz + 0.5 - cellZ);
          if (distance > reach) continue;
          found.push({ cx, cy, cz, distance });
        }
      }
    }
    found.sort((a, b) => a.distance - b.distance);
    return found;
  }

  /** Queue the chunks a changed cell can bend the rule in: its own and the 26 around it. */
  function invalidateCell(x, y, z) {
    const baseX = Math.floor(x / CHUNK);
    const baseY = Math.floor(y / CHUNK);
    const baseZ = Math.floor(z / CHUNK);
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const cx = baseX + dx;
          const cy = baseY + dy;
          const cz = baseZ + dz;
          dirty.set(keyOf(cx, cy, cz), { cx, cy, cz });
        }
      }
    }
  }

  /** Queue every chunk the lens holds: a tremor changed the decay scale globally. */
  function invalidateAll() {
    for (const key of chunkMeshes.keys()) {
      const [cx, cy, cz] = key.split(',').map(Number);
      dirty.set(key, { cx, cy, cz });
    }
  }

  function setEnabled(next, camera) {
    if (enabled === next) return;
    enabled = next;
    group.visible = Boolean(next);
    if (next && camera) {
      for (const chunk of visibleChunks(camera.position)) dirty.set(keyOf(chunk.cx, chunk.cy, chunk.cz), chunk);
      visibleTimer = VISIBLE_REFRESH_SECONDS;
      lastCenter = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    } else {
      ghost.visible = false;
      label.hidden = true;
    }
  }

  function toggle(camera) {
    setEnabled(!enabled, camera);
    return enabled;
  }

  /** Force the visible tint complete right now: the shots need a finished lens in one frame. */
  function rebuild(cameraPosition) {
    const started = performance.now();
    for (const chunk of visibleChunks(cameraPosition)) ensureChunk(chunk.cx, chunk.cy, chunk.cz, cameraPosition);
    dirty.clear();
    lastCenter = { x: cameraPosition.x, y: cameraPosition.y, z: cameraPosition.z };
    visibleTimer = VISIBLE_REFRESH_SECONDS;
    return { faces: faceCount, ms: performance.now() - started };
  }

  /** Change the ghost preview: a cell (or null) and the stability a block there would have. */
  function setGhost(cell, value) {
    ghostCell = cell ?? null;
    if (!ghostCell || !enabled) {
      ghost.visible = false;
      label.hidden = true;
      return;
    }
    const [r, g, b] = stabilityColor(value);
    ghost.material.color.setRGB(r, g, b);
    ghost.material.opacity = 0.24 + (value < 1 ? 0.16 : 0);
    ghost.visible = true;
    label.hidden = false;
    label.textContent = stabilityLabel(value);
    label.dataset.verdict = stabilityVerdict(value);
  }

  /** Spend a few milliseconds refreshing the tint nearest the camera, then place the label. */
  function update(dt, camera) {
    if (!enabled) return;
    const center = camera.position;
    visibleTimer -= dt;
    if (
      visibleTimer <= 0 ||
      Math.hypot(center.x - lastCenter.x, center.y - lastCenter.y, center.z - lastCenter.z) > 6
    ) {
      for (const chunk of visibleChunks(center)) {
        const key = keyOf(chunk.cx, chunk.cy, chunk.cz);
        if (!chunkMeshes.has(key)) dirty.set(key, chunk);
      }
      lastCenter = { x: center.x, y: center.y, z: center.z };
      visibleTimer = VISIBLE_REFRESH_SECONDS;
    }

    if (dirty.size > 0) {
      const queue = [...dirty.values()].sort(
        (a, b) =>
          Math.hypot(a.cx - center.x / CHUNK, a.cy - center.y / CHUNK, a.cz - center.z / CHUNK) -
          Math.hypot(b.cx - center.x / CHUNK, b.cy - center.y / CHUNK, b.cz - center.z / CHUNK),
      );
      const started = performance.now();
      for (const chunk of queue) {
        ensureChunk(chunk.cx, chunk.cy, chunk.cz, center);
        dirty.delete(keyOf(chunk.cx, chunk.cy, chunk.cz));
        if (performance.now() - started > REBUILD_BUDGET_MS) break;
      }
    }

    if (ghost.visible && ghostCell) {
      ghost.position.set(ghostCell.x + 0.5, ghostCell.y + 0.5, ghostCell.z + 0.5);
      projected.set(ghostCell.x + 0.5, ghostCell.y + 1.08, ghostCell.z + 0.5).project(camera);
      const behind = projected.z > 1;
      label.hidden = behind;
      if (!behind) {
        const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
        const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;
        label.style.transform = `translate(-50%, -100%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    }
  }

  return {
    setEnabled,
    toggle,
    rebuild,
    invalidateCell,
    invalidateAll,
    setGhost,
    update,
    isEnabled: () => enabled,
    get faceCount() {
      return faceCount;
    },
    get ghostCell() {
      return ghostCell;
    },
    get pendingChunks() {
      return dirty.size;
    },
    label,
  };
}
