// Turns the voxel grid into three.js geometry, one 16-cube chunk at a time. A face is emitted only
// when its neighbour does not hide it, and is painted from the atlas in texture-atlas.js. Every
// vertex carries a face-direction shade and a three-sample ambient occlusion term, so sunlit tops
// glow, shaded flanks fall to cool blue and corners read. Glass goes to a translucent group, glow
// blocks to an unlit group, everything else to one opaque mesh. Rebuilds are incremental: the
// world's dirty list is all it takes.

import * as THREE from 'three';
import { AIR, GLASS, blockKind, isGlow, isOpaque } from '../sim/blocks.js';
import { CHUNK_SIZE, chunkKey } from '../sim/world.js';
import { TILE_RECTS, createTextureAtlas } from './texture-atlas.js';

/**
 * The six cube faces: outward normal, the axis it faces along, four corners counter-clockwise seen
 * from outside, the atlas slot it samples (top/side/bottom) and its directional shade. The shades
 * are tuned for a low sun in the west: tops hot, east faces lit, west faces in cool shade.
 */
const FACES = [
  { normal: [1, 0, 0], axis: 0, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], slot: 'side', shade: 1.02 },
  { normal: [-1, 0, 0], axis: 0, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], slot: 'side', shade: 0.8 },
  { normal: [0, 1, 0], axis: 1, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], slot: 'top', shade: 1.14 },
  { normal: [0, -1, 0], axis: 1, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], slot: 'bottom', shade: 0.5 },
  { normal: [0, 0, 1], axis: 2, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], slot: 'side', shade: 1.06 },
  { normal: [0, 0, -1], axis: 2, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], slot: 'side', shade: 0.86 },
];

const QUAD_UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Ambient occlusion by how many of the three blocks around a vertex are solid: 0 dark, 3 open. */
const AO_BRIGHTNESS = [0.58, 0.74, 0.88, 1.0];

/**
 * Per-block brightness: shallow blocks sit in brighter air, deep ones in shade, and a deterministic
 * jitter breaks up flat faces so a wall reads as rock. Glow blocks skip this.
 */
function voxelShade(x, y, z) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const jitter = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  const depth = Math.max(0, Math.min(1, (y - 4) / 26));
  return (0.86 + 0.16 * depth) * (0.97 + jitter * 0.06);
}

/** How many blocks touching a face corner are solid, 0..3: ambient occlusion. */
function cornerOcclusion(world, x, y, z, face, corner) {
  const base = [x + face.normal[0], y + face.normal[1], z + face.normal[2]];
  const axes = [0, 1, 2].filter((axis) => axis !== face.axis);
  const signA = corner[axes[0]] === 1 ? 1 : -1;
  const signB = corner[axes[1]] === 1 ? 1 : -1;
  const sample = (stepA, stepB) => {
    const cell = base.slice();
    if (stepA) cell[axes[0]] += signA;
    if (stepB) cell[axes[1]] += signB;
    return world.opaqueAt(cell[0], cell[1], cell[2]) ? 1 : 0;
  };
  const sideA = sample(1, 0);
  const sideB = sample(0, 1);
  if (sideA && sideB) return 0;
  return 3 - (sideA + sideB + sample(1, 1));
}

/** Empty vertex arrays for one draw group. */
function newBuffers() {
  return { positions: [], normals: [], uvs: [], colors: [], indices: [] };
}

function faceCountOf(buffers) {
  return buffers.indices.length / 6;
}

function pushFace(buffers, world, x, y, z, face, tileName, tint) {
  const rect = TILE_RECTS.get(tileName) ?? TILE_RECTS.get('stone');
  const base = buffers.positions.length / 3;
  // A proof-load mule dips the cells under its feet; the field does not change, only the deck does.
  const sag = world.sagAt(x, y, z);
  for (let corner = 0; corner < 4; corner += 1) {
    const offset = face.corners[corner];
    buffers.positions.push(x + offset[0], y + offset[1] + sag, z + offset[2]);
    buffers.normals.push(face.normal[0], face.normal[1], face.normal[2]);
    const [uvx, uvy] = QUAD_UVS[corner];
    buffers.uvs.push(rect.u0 + uvx * (rect.u1 - rect.u0), rect.v0 + uvy * (rect.v1 - rect.v0));
    const ao = tint.ao ? AO_BRIGHTNESS[cornerOcclusion(world, x, y, z, face, offset)] : 1;
    const brightness = face.shade * ao * tint.brightness;
    buffers.colors.push(brightness, brightness, brightness);
  }
  buffers.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** The atlas slot a block uses on a face, honouring top/side/bottom tiles. */
function tileFor(id, slot) {
  const tiles = blockKind(id).tiles;
  if (!tiles) return 'stone';
  return tiles[slot] ?? tiles.side ?? 'stone';
}

function toGeometry(buffers) {
  if (buffers.indices.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buffers.positions), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buffers.normals), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buffers.uvs), 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(buffers.colors), 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(buffers.indices), 1));
  geometry.computeBoundingSphere();
  return geometry;
}

/** Build the three draw groups (opaque, glass, glow) for one chunk, in world coordinates. */
export function buildChunkGeometry(world, cx, cy, cz) {
  const opaque = newBuffers();
  const glass = newBuffers();
  const glow = newBuffers();
  const originX = cx * CHUNK_SIZE;
  const originY = cy * CHUNK_SIZE;
  const originZ = cz * CHUNK_SIZE;

  for (let y = originY; y < originY + CHUNK_SIZE; y += 1) {
    for (let z = originZ; z < originZ + CHUNK_SIZE; z += 1) {
      for (let x = originX; x < originX + CHUNK_SIZE; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const glowing = isGlow(id);
        const translucent = id === GLASS;
        const shade = glowing ? 1 : voxelShade(x, y, z);
        for (const face of FACES) {
          const neighbour = world.get(x + face.normal[0], y + face.normal[1], z + face.normal[2]);
          if (isOpaque(neighbour)) continue;
          if (translucent && neighbour === GLASS) continue;
          const tile = tileFor(id, face.slot);
          if (glowing) pushFace(glow, world, x, y, z, face, tile, { ao: false, brightness: 1.28 });
          else if (translucent) pushFace(glass, world, x, y, z, face, tile, { ao: true, brightness: shade });
          else pushFace(opaque, world, x, y, z, face, tile, { ao: true, brightness: shade });
        }
      }
    }
  }
  return {
    opaque: faceCountOf(opaque),
    glass: faceCountOf(glass),
    glow: faceCountOf(glow),
    geometry: { opaque: toGeometry(opaque), glass: toGeometry(glass), glow: toGeometry(glow) },
  };
}

/**
 * Owns the meshes for the world: builds at boot, rebuilds only the chunks the world reports dirty,
 * and disposes replaced geometry. Each chunk becomes up to three meshes sharing one material per
 * group. Vertex colours multiply into the atlas, which is what gives the golden-hour contrast.
 */
export function createChunkMeshManager(scene, world) {
  const atlas = createTextureAtlas();
  const opaqueMaterial = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true });
  const glassMaterial = new THREE.MeshLambertMaterial({
    map: atlas.texture,
    vertexColors: true,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, toneMapped: false });
  const groups = [['opaque', opaqueMaterial], ['glass', glassMaterial], ['glow', glowMaterial]];
  const chunks = new Map();
  const stats = { chunks: 0, faces: 0, rebuilds: 0 };

  function disposeEntry(entry) {
    for (const [group] of groups) {
      const mesh = entry[group];
      if (!mesh) continue;
      scene.remove(mesh);
      mesh.geometry.dispose();
    }
  }

  function rebuildChunk(cx, cy, cz) {
    const key = chunkKey(cx, cy, cz);
    const previous = chunks.get(key);
    if (previous) disposeEntry(previous);
    const built = buildChunkGeometry(world, cx, cy, cz);
    const entry = { opaque: null, glass: null, glow: null };
    for (const [group, material] of groups) {
      const geometry = built.geometry[group];
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = `chunk-${key}-${group}`;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
      entry[group] = mesh;
    }
    stats.faces += built.opaque + built.glass + built.glow;
    stats.rebuilds += 1;
    chunks.set(key, entry);
    return entry;
  }

  function update(dirtyChunks) {
    const chunksY = world.height / CHUNK_SIZE;
    for (const [cx, cy, cz] of dirtyChunks) {
      if (cy < 0 || cy >= chunksY) continue;
      rebuildChunk(cx, cy, cz);
    }
  }

  function rebuildAll() {
    for (const entry of chunks.values()) disposeEntry(entry);
    chunks.clear();
    stats.faces = 0;
    stats.rebuilds = 0;
    const chunksX = world.width / CHUNK_SIZE;
    const chunksY = world.height / CHUNK_SIZE;
    const chunksZ = world.depth / CHUNK_SIZE;
    for (let cy = 0; cy < chunksY; cy += 1) {
      for (let cz = 0; cz < chunksZ; cz += 1) {
        for (let cx = 0; cx < chunksX; cx += 1) rebuildChunk(cx, cy, cz);
      }
    }
    stats.chunks = chunks.size;
    return stats;
  }

  return { atlas, materials: { opaqueMaterial, glassMaterial, glowMaterial }, update, rebuildAll, stats, chunks };
}
