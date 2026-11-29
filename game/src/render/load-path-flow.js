// The twist turned into light: bright particles running along each block's supporting chain, from
// the loaded block down through the structure to its anchor. Particles are green when the load is
// comfortable, amber when the joint is working, and red and fast at a failing joint; a faint line
// underneath shows the whole chain. The lens turns this on, so a player can see which block carries
// which weight and exactly where a pillar belongs.
//
// Visual only: sim/load-path.js decides the paths, this module only draws them. Paths refresh a few
// times a second (or whenever the load field changes), so a frame never pays for a full rescan.

import * as THREE from 'three';
import { gatherLoadPaths, loadPathColor, weakestJoint } from '../sim/load-path.js';

const MAX_PARTICLES = 1400;
const PATH_REFRESH_SECONDS = 0.35;
const MAX_PATHS = 26;
const PARTICLE_SIZE = 0.5;
/** Particles ride a little above the block tops, or they would be hidden inside the structure. */
const RIDE_HEIGHT = 1.14;

/**
 * Build the load-path display. `update(dt, camera, active)` recomputes paths near the camera while
 * the lens is on and moves the particles along them.
 */
export function createLoadPathFlow({ scene, world, field }) {
  const group = new THREE.Group();
  group.name = 'load-path-flow';
  group.visible = false;
  scene.add(group);

  const positions = new Float32Array(MAX_PARTICLES * 3);
  const colors = new Float32Array(MAX_PARTICLES * 3);
  positions.fill(-9999);
  const particleGeometry = new THREE.BufferGeometry();
  particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particleGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const particles = new THREE.Points(
    particleGeometry,
    new THREE.PointsMaterial({
      size: PARTICLE_SIZE,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
      toneMapped: false,
    }),
  );
  particles.name = 'load-path-particles';
  particles.frustumCulled = false;
  group.add(particles);

  const linePositions = new Float32Array(MAX_PATHS * 64 * 2 * 3);
  const lineColors = new Float32Array(MAX_PATHS * 64 * 2 * 3);
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  lineGeometry.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
  const lines = new THREE.LineSegments(
    lineGeometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  lines.name = 'load-path-lines';
  lines.frustumCulled = false;
  group.add(lines);

  // The single callout the player should act on: the joint that runs out of support, marked with a
  // standing red diamond so it reads even when the particles are tiny on screen.
  const weakMarker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.MeshBasicMaterial({ color: 0xff5a3c, transparent: true, opacity: 0.95, toneMapped: false }),
  );
  weakMarker.name = 'load-path-weak-joint';
  weakMarker.visible = false;
  group.add(weakMarker);

  let paths = [];
  let enabled = false;
  let clock = 0;
  let refreshTimer = 0;
  let lastVersion = -1;
  let particleCount = 0;
  let weak = null;

  /** Lay out one path's particles and segments into the shared arrays. */
  function emitPath(path, pathIndex) {
    const cells = path.cells;
    const [r, g, b] = loadPathColor(path.stress);
    const glow = 0.55 + path.stress * 0.6;
    const pointCount = Math.max(2, Math.min(10, Math.round(path.length * 0.55)));
    const speed = 0.28 + path.stress * 1.15;

    for (let i = 0; i < pointCount && particleCount < MAX_PARTICLES; i += 1) {
      // Spread the particles along the chain and slide them toward the anchor.
      const progress = (i / pointCount + clock * speed) % 1;
      const cell = cells[Math.min(cells.length - 1, Math.floor(progress * cells.length))];
      const next = cells[Math.min(cells.length - 1, Math.floor(progress * cells.length) + 1)] ?? cell;
      const mix = (progress * cells.length) % 1;
      const at = particleCount * 3;
      positions[at] = cell.x + 0.5 + (next.x - cell.x) * mix;
      positions[at + 1] = cell.y + RIDE_HEIGHT + (next.y - cell.y) * mix + Math.sin(clock * 5 + i * 1.7) * 0.16;
      positions[at + 2] = cell.z + 0.5 + (next.z - cell.z) * mix;
      // The leading particles at a failing joint pulse brighter than the anchored tail.
      const pulse = 0.82 + 0.18 * Math.sin(clock * 9 + progress * 12);
      colors[at] = Math.min(1, r * glow * pulse);
      colors[at + 1] = Math.min(1, g * glow * pulse);
      colors[at + 2] = Math.min(1, b * glow * pulse);
      particleCount += 1;
    }

    // The chain itself, as short segments between consecutive cells.
    const baseSegment = pathIndex * 64;
    let segment = 0;
    for (let i = 0; i < cells.length - 1 && segment < 63; i += 1) {
      const from = cells[i];
      const to = cells[i + 1];
      const at = (baseSegment + segment) * 6;
      linePositions[at] = from.x + 0.5;
      linePositions[at + 1] = from.y + RIDE_HEIGHT;
      linePositions[at + 2] = from.z + 0.5;
      linePositions[at + 3] = to.x + 0.5;
      linePositions[at + 4] = to.y + RIDE_HEIGHT;
      linePositions[at + 5] = to.z + 0.5;
      lineColors[at] = r * 0.8;
      lineColors[at + 1] = g * 0.8;
      lineColors[at + 2] = b * 0.8;
      lineColors[at + 3] = r;
      lineColors[at + 4] = g;
      lineColors[at + 5] = b;
      segment += 1;
    }
    for (let i = segment; i < 64; i += 1) {
      const at = (baseSegment + i) * 6;
      linePositions[at] = -9999;
      linePositions[at + 5] = -9999;
    }
  }

  function rebuild(center) {
    paths = gatherLoadPaths(world, field, center, { radius: 24, maxPaths: MAX_PATHS, maxSteps: 48 });
    lastVersion = field.version;
    refreshTimer = PATH_REFRESH_SECONDS;
    weak = weakestJoint(paths);
    if (weak) {
      weakMarker.position.set(weak.x + 0.5, weak.y + 1.05, weak.z + 0.5);
      weakMarker.visible = true;
    } else {
      weakMarker.visible = false;
    }
    return { paths: paths.length, weak };
  }

  function setEnabled(next) {
    enabled = Boolean(next);
    group.visible = enabled;
    if (!enabled) weakMarker.visible = false;
  }

  /** Advance the particles, refreshing paths when they are stale. */
  function update(dt, camera, active = enabled) {
    if (!active) {
      group.visible = false;
      return;
    }
    group.visible = true;
    enabled = true;
    clock += dt;
    refreshTimer -= dt;
    if (refreshTimer <= 0 || lastVersion !== field.version) rebuild(camera.position);

    particleCount = 0;
    paths.forEach((path, index) => emitPath(path, index));
    for (let i = particleCount; i < MAX_PARTICLES; i += 1) positions[i * 3] = -9999;
    particleGeometry.attributes.position.needsUpdate = true;
    particleGeometry.attributes.color.needsUpdate = true;
    lineGeometry.attributes.position.needsUpdate = true;
    lineGeometry.attributes.color.needsUpdate = true;
    particles.material.size = PARTICLE_SIZE;
    if (weak) {
      const pulse = 0.85 + Math.sin(clock * 6) * 0.15;
      weakMarker.material.opacity = pulse;
      weakMarker.scale.setScalar(0.9 + Math.sin(clock * 6) * 0.12);
    }
  }

  return {
    group,
    update,
    setEnabled,
    rebuild,
    isEnabled: () => enabled,
    get pathCount() {
      return paths.length;
    },
    get particleCountValue() {
      return particleCount;
    },
    get weakJoint() {
      return weak;
    },
    get pathsValue() {
      return paths;
    },
  };
}
