// What a structural failure looks like and feels like: dust puffs where a block breaks, tumbling
// debris cubes for everything the collapse system has in the air, a little screen shake that builds
// during a tremor, and a hook where a rumble sound will be attached in a later session. Visual only:
// nothing here feeds back into the simulation. All the "randomness" is a counter hash, so a replay
// of the same collapse puffs the same dust.

import * as THREE from 'three';
import { AIR, blockKind, colorToRgb } from '../sim/blocks.js';

const DEBRIS_CAPACITY = 512;
const DUST_CAPACITY = 480;
const DUST_LIFE = 0.55;

/** A cheap deterministic 0..1 sequence: the same collapse always throws the same dust. */
function puffNoise(index, salt) {
  let h = Math.imul(index + 1, 374761393) ^ Math.imul(salt + 7, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Create the effects rig around `scene`. Returns the handles the game loop needs: burst/emit,
 * per-frame update and the camera shake offset, plus the placeholder rumble listener.
 */
export function createEffects({ scene }) {
  const dummy = new THREE.Object3D();
  const debrisMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.86, 0.86, 0.86),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    DEBRIS_CAPACITY,
  );
  debrisMesh.name = 'falling-debris';
  debrisMesh.count = 0;
  debrisMesh.frustumCulled = false;
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  debrisMesh.setColorAt(0, new THREE.Color(0xffffff));
  debrisMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(debrisMesh);

  // Dust: one Points object with a fixed pool, positions parked far below the world when dead.
  const dustPositions = new Float32Array(DUST_CAPACITY * 3);
  const dustColors = new Float32Array(DUST_CAPACITY * 3);
  dustPositions.fill(-9999);
  const dustGeometry = new THREE.BufferGeometry();
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute('color', new THREE.BufferAttribute(dustColors, 3));
  const dustMesh = new THREE.Points(
    dustGeometry,
    new THREE.PointsMaterial({
      size: 0.22,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      sizeAttenuation: true,
    }),
  );
  dustMesh.name = 'block-dust';
  dustMesh.frustumCulled = false;
  scene.add(dustMesh);

  const dust = [];
  for (let i = 0; i < DUST_CAPACITY; i += 1) {
    dust.push({ x: -9999, y: -9999, z: -9999, vx: 0, vy: 0, vz: 0, life: 0, color: [0.7, 0.65, 0.55] });
  }
  let dustCursor = 0;
  let puffCounter = 0;

  const rumbleListeners = [];
  let trauma = 0;
  let clock = 0;
  let shakeX = 0;
  let shakeY = 0;

  /** Throw a handful of dust motes from a block that just broke, fell or landed. */
  function burst(x, y, z, id = AIR, count = 5) {
    const [r, g, b] = id === AIR ? [0.72, 0.67, 0.58] : colorToRgb(blockKind(id).color);
    for (let i = 0; i < count; i += 1) {
      puffCounter += 1;
      const mote = dust[dustCursor];
      dustCursor = (dustCursor + 1) % DUST_CAPACITY;
      const angle = puffNoise(puffCounter, 1) * Math.PI * 2;
      const speed = 0.6 + puffNoise(puffCounter, 2) * 2.1;
      mote.x = x + 0.5 + (puffNoise(puffCounter, 3) - 0.5) * 0.7;
      mote.y = y + 0.5 + (puffNoise(puffCounter, 4) - 0.5) * 0.7;
      mote.z = z + 0.5 + (puffNoise(puffCounter, 5) - 0.5) * 0.7;
      mote.vx = Math.cos(angle) * speed;
      mote.vz = Math.sin(angle) * speed;
      mote.vy = 0.9 + puffNoise(puffCounter, 6) * 2.2;
      mote.life = DUST_LIFE * (0.7 + puffNoise(puffCounter, 7) * 0.6);
      const shade = 0.75 + puffNoise(puffCounter, 8) * 0.4;
      mote.color = [Math.min(1, r * shade), Math.min(1, g * shade), Math.min(1, b * shade)];
    }
  }

  /** A collapse event from sim/collapse.js: a block left the world. */
  function blockCollapsed(x, y, z, id) {
    burst(x, y, z, id, 4);
  }

  /** Add a jolt to the camera; tremor start and heavy collapses call this. */
  function addShake(amount) {
    trauma = Math.min(1.4, trauma + amount);
  }

  /** Placeholder for the WebAudio rumble of a later session. */
  function triggerRumble(strength = 1) {
    for (const listener of rumbleListeners) listener(strength);
  }

  function onRumble(listener) {
    rumbleListeners.push(listener);
  }

  /** Draw the collapse system's live debris as instanced cubes. */
  function syncDebris(pieces) {
    const count = Math.min(pieces.length, DEBRIS_CAPACITY);
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const piece = pieces[i];
      dummy.position.set(piece.x, piece.y, piece.z);
      dummy.rotation.set(piece.rot * 0.7, piece.rot, piece.rot * 1.3);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      debrisMesh.setMatrixAt(i, dummy.matrix);
      const [r, g, b] = colorToRgb(blockKind(piece.id).color);
      color.setRGB(r, g, b);
      debrisMesh.setColorAt(i, color);
    }
    debrisMesh.count = count;
    debrisMesh.instanceMatrix.needsUpdate = true;
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  }

  /** Step dust, shake and debris visuals by dt. */
  function update(dt, pieces = []) {
    clock += dt;
    syncDebris(pieces);

    let live = 0;
    for (let i = 0; i < dust.length; i += 1) {
      const mote = dust[i];
      if (mote.life <= 0) {
        dustPositions[i * 3] = -9999;
        dustPositions[i * 3 + 1] = -9999;
        dustPositions[i * 3 + 2] = -9999;
        continue;
      }
      live += 1;
      mote.life -= dt;
      mote.vy -= 5.2 * dt;
      mote.vx *= 1 - 1.8 * dt;
      mote.vz *= 1 - 1.8 * dt;
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      mote.z += mote.vz * dt;
      dustPositions[i * 3] = mote.x;
      dustPositions[i * 3 + 1] = mote.y;
      dustPositions[i * 3 + 2] = mote.z;
      dustColors[i * 3] = mote.color[0];
      dustColors[i * 3 + 1] = mote.color[1];
      dustColors[i * 3 + 2] = mote.color[2];
    }
    dustGeometry.attributes.position.needsUpdate = true;
    dustGeometry.attributes.color.needsUpdate = true;

    trauma = Math.max(0, trauma - dt * 1.35);
    const strength = trauma * trauma;
    shakeX = Math.sin(clock * 47.0) * 0.11 * strength;
    shakeY = Math.cos(clock * 39.0) * 0.09 * strength;

    return { dust: live, debris: debrisMesh.count, trauma };
  }

  /** The camera offset for this frame: small, quick, and zero when nothing is shaking. */
  function shakeOffset() {
    return { x: shakeX, y: shakeY, z: shakeX * 0.4 };
  }

  return { update, burst, blockCollapsed, addShake, shakeOffset, triggerRumble, onRumble, debrisMesh };
}
