// Turns the voxel grid into three.js geometry, one 16x16x16 chunk at a time. The mesher only emits
// a face when the neighbouring cell does not hide it, paints faces from a small procedural texture
// atlas drawn on a canvas at start-up, and shades each vertex with a face-direction tint plus a
// simple ambient occlusion term so corners read. Glass goes to a translucent group and lanterns to
// an unlit emissive group; everything else is one opaque mesh. Rebuilds are on demand: the world's
// dirty chunk list is all this needs to keep the picture current after a block changes.

import * as THREE from 'three';
import { AIR, GLASS, blockKind, isGlow, isOpaque } from '../sim/blocks.js';
import { CHUNK_SIZE, chunkKey, WORLD_SIZE_Y } from '../sim/world.js';

const ATLAS_COLUMNS = 5;
const TILE_PIXELS = 16;
const ATLAS_PIXELS = ATLAS_COLUMNS * TILE_PIXELS;

/** The atlas slots, in drawing order. Block faces name one of these. */
const TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone',
  'timber_side', 'timber_top', 'bark', 'leaf',
  'girder', 'glass', 'lantern', 'ore',
  'bedrock', 'heartstone', 'forge', 'forge_top',
  'flag', 'flag_top',
];

const TILE_INDEX = new Map(TILE_NAMES.map((name, index) => [name, index]));

const TILE_COLORS = {
  grass_top: '#6f9a4b',
  grass_side: '#8a6340',
  grass_blade: '#6f9a4b',
  dirt: '#8a6340',
  stone: '#7d828c',
  timber_side: '#a9763f',
  timber_top: '#b98a55',
  bark: '#5a4531',
  leaf: '#4f7d3d',
  girder: '#c3bcae',
  glass: '#bcdce6',
  lantern: '#ffcf7a',
  ore: '#7d828c',
  ore_fleck: '#6fe0c6',
  bedrock: '#3a3d47',
  heartstone: '#ff9a5c',
  heartstone_core: '#ffe6b8',
  forge: '#6c6157',
  forge_coal: '#ff7a3c',
  flag: '#f0b45a',
  flag_cloth: '#c8743a',
};

/**
 * The six faces of a block: outward normal, four corners in counter-clockwise order seen from
 * outside (so the two triangles 0-1-2 / 0-2-3 face outwards), the atlas slot each face uses
 * (top/side/bottom) and its directional shade. Ore and leaf reuse the side slot for every face.
 */
const FACES = [
  { normal: [1, 0, 0], axis: 0, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], slot: 'side', shade: 0.9 },
  { normal: [-1, 0, 0], axis: 0, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], slot: 'side', shade: 0.8 },
  { normal: [0, 1, 0], axis: 1, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], slot: 'top', shade: 1.0 },
  { normal: [0, -1, 0], axis: 1, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], slot: 'bottom', shade: 0.55 },
  { normal: [0, 0, 1], axis: 2, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], slot: 'side', shade: 0.96 },
  { normal: [0, 0, -1], axis: 2, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], slot: 'side', shade: 0.76 },
];

const QUAD_UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Ambient occlusion by how many of the three blocks around a vertex are solid: 0 dark, 3 open. */
const AO_BRIGHTNESS = [0.52, 0.7, 0.85, 1.0];

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Deterministic pixel hash in [0, 1) for the procedural tiles. */
function pixelNoise(x, y, salt) {
  let h = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + Math.imul(salt + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function shadeHex(hex, factor, alpha = 1) {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
  return alpha >= 1
    ? `rgb(${clamp(r * factor)},${clamp(g * factor)},${clamp(b * factor)})`
    : `rgba(${clamp(r * factor)},${clamp(g * factor)},${clamp(b * factor)},${alpha})`;
}

function setPixel(ctx, ox, oy, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

/** Fill a tile with base colour plus per-pixel grain. */
function fillGrain(ctx, ox, oy, color, grain, salt) {
  for (let y = 0; y < TILE_PIXELS; y += 1) {
    for (let x = 0; x < TILE_PIXELS; x += 1) {
      const factor = 1 + (pixelNoise(x, y, salt) - 0.5) * grain;
      setPixel(ctx, ox, oy, x, y, shadeHex(color, factor));
    }
  }
}

function paintTile(ctx, name, ox, oy) {
  const salt = TILE_NAMES.indexOf(name) * 17 + 3;
  switch (name) {
    case 'grass_top': {
      fillGrain(ctx, ox, oy, TILE_COLORS.grass_top, 0.28, salt);
      for (let i = 0; i < 14; i += 1) {
        const x = Math.floor(pixelNoise(i, 3, salt) * TILE_PIXELS);
        const y = Math.floor(pixelNoise(i, 9, salt) * TILE_PIXELS);
        setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.grass_top, 0.78));
      }
      return;
    }
    case 'grass_side': {
      fillGrain(ctx, ox, oy, TILE_COLORS.grass_side, 0.24, salt);
      for (let x = 0; x < TILE_PIXELS; x += 1) {
        const depth = 3 + Math.floor(pixelNoise(x, 1, salt) * 3);
        for (let y = 0; y < depth; y += 1) {
          const factor = 1 + (pixelNoise(x, y, salt + 5) - 0.5) * 0.22;
          setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.grass_blade, factor));
        }
      }
      return;
    }
    case 'dirt': {
      fillGrain(ctx, ox, oy, TILE_COLORS.dirt, 0.26, salt);
      for (let i = 0; i < 7; i += 1) {
        const x = Math.floor(pixelNoise(i, 1, salt) * 14);
        const y = Math.floor(pixelNoise(i, 5, salt) * 14);
        setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.dirt, 1.22));
      }
      return;
    }
    case 'stone': {
      fillGrain(ctx, ox, oy, TILE_COLORS.stone, 0.16, salt);
      for (let i = 0; i < 4; i += 1) {
        const startX = Math.floor(pixelNoise(i, 2, salt) * 12);
        const startY = Math.floor(pixelNoise(i, 7, salt) * 12);
        for (let step = 0; step < 4; step += 1) setPixel(ctx, ox, oy, startX + step, startY + Math.floor(step / 2), shadeHex(TILE_COLORS.stone, 0.72));
      }
      return;
    }
    case 'timber_side': {
      fillGrain(ctx, ox, oy, TILE_COLORS.timber_side, 0.18, salt);
      for (let x = 1; x < TILE_PIXELS; x += 4) {
        for (let y = 0; y < TILE_PIXELS; y += 1) setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.timber_side, 0.8));
      }
      for (let i = 0; i < 3; i += 1) {
        const x = 2 + Math.floor(pixelNoise(i, 4, salt) * 11);
        const y = 3 + Math.floor(pixelNoise(i, 8, salt) * 9);
        setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.timber_side, 0.66));
        setPixel(ctx, ox, oy, x + 1, y, shadeHex(TILE_COLORS.timber_side, 0.74));
      }
      return;
    }
    case 'timber_top': {
      fillGrain(ctx, ox, oy, TILE_COLORS.timber_top, 0.14, salt);
      for (let y = 0; y < TILE_PIXELS; y += 1) {
        for (let x = 0; x < TILE_PIXELS; x += 1) {
          const d = Math.hypot(x - 7.5, y - 7.5);
          if (Math.sin(d * 1.7) > 0.45) setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.timber_top, 0.82));
        }
      }
      return;
    }
    case 'bark': {
      fillGrain(ctx, ox, oy, TILE_COLORS.bark, 0.3, salt);
      for (let x = 0; x < TILE_PIXELS; x += 1) {
        if (pixelNoise(x, 2, salt) > 0.62) {
          for (let y = 0; y < TILE_PIXELS; y += 1) if (pixelNoise(x, y, salt + 2) > 0.25) setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.bark, 0.7));
        }
      }
      return;
    }
    case 'leaf': {
      fillGrain(ctx, ox, oy, TILE_COLORS.leaf, 0.4, salt);
      for (let i = 0; i < 10; i += 1) {
        const x = Math.floor(pixelNoise(i, 3, salt) * 15);
        const y = Math.floor(pixelNoise(i, 6, salt) * 15);
        setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.leaf, 0.6));
        setPixel(ctx, ox, oy, x + 1, y + 1, shadeHex(TILE_COLORS.leaf, 1.28));
      }
      return;
    }
    case 'girder': {
      fillGrain(ctx, ox, oy, TILE_COLORS.girder, 0.12, salt);
      for (let i = 0; i < TILE_PIXELS; i += 1) {
        setPixel(ctx, ox, oy, i, 0, shadeHex(TILE_COLORS.girder, 0.46));
        setPixel(ctx, ox, oy, i, TILE_PIXELS - 1, shadeHex(TILE_COLORS.girder, 0.46));
        setPixel(ctx, ox, oy, 0, i, shadeHex(TILE_COLORS.girder, 0.46));
        setPixel(ctx, ox, oy, TILE_PIXELS - 1, i, shadeHex(TILE_COLORS.girder, 0.46));
      }
      for (let y = 2; y < 14; y += 1) {
        for (let x = 2; x < 14; x += 1) if ((x + y) % 7 < 2) setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.girder, 0.6));
      }
      for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12], [7, 7], [8, 8]]) {
        setPixel(ctx, ox, oy, x, y, shadeHex('#f4e6c8', 1));
      }
      for (let i = 2; i < 14; i += 1) setPixel(ctx, ox, oy, i, 7, shadeHex('#8f7a58', 0.9));
      return;
    }
    case 'glass': {
      fillGrain(ctx, ox, oy, TILE_COLORS.glass, 0.1, salt);
      for (let i = 1; i < TILE_PIXELS - 1; i += 1) {
        setPixel(ctx, ox, oy, i, 1, shadeHex(TILE_COLORS.glass, 1.22));
        setPixel(ctx, ox, oy, 1, i, shadeHex(TILE_COLORS.glass, 1.22));
      }
      for (let i = 0; i < 6; i += 1) setPixel(ctx, ox, oy, 4 + i, 10 - i, shadeHex(TILE_COLORS.glass, 1.35));
      return;
    }
    case 'lantern': {
      fillGrain(ctx, ox, oy, TILE_COLORS.lantern, 0.1, salt);
      for (let y = 0; y < TILE_PIXELS; y += 1) {
        for (let x = 0; x < TILE_PIXELS; x += 1) {
          if (x < 2 || y < 2 || x > TILE_PIXELS - 3 || y > TILE_PIXELS - 3) {
            setPixel(ctx, ox, oy, x, y, shadeHex('#6b4a2a', 1 + (pixelNoise(x, y, salt) - 0.5) * 0.2));
            continue;
          }
          const glow = 1.25 - Math.hypot(x - 7.5, y - 7.5) * 0.06;
          setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.lantern, glow));
        }
      }
      for (let i = 3; i < 13; i += 1) {
        setPixel(ctx, ox, oy, i, 8, shadeHex('#a9763f', 1));
        setPixel(ctx, ox, oy, 8, i, shadeHex('#a9763f', 1));
      }
      return;
    }
    case 'ore': {
      fillGrain(ctx, ox, oy, TILE_COLORS.ore, 0.14, salt);
      for (let i = 0; i < 6; i += 1) {
        const x = 2 + Math.floor(pixelNoise(i, 3, salt) * 11);
        const y = 2 + Math.floor(pixelNoise(i, 8, salt) * 11);
        setPixel(ctx, ox, oy, x, y, TILE_COLORS.ore_fleck);
        setPixel(ctx, ox, oy, x + 1, y, shadeHex(TILE_COLORS.ore_fleck, 0.78));
        setPixel(ctx, ox, oy, x, y + 1, shadeHex(TILE_COLORS.ore_fleck, 0.66));
        setPixel(ctx, ox, oy, x + 1, y - 1, shadeHex(TILE_COLORS.ore_fleck, 1.3));
      }
      return;
    }
    case 'heartstone': {
      // A faceted ember crystal: concentric bright rings around a white-hot core.
      fillGrain(ctx, ox, oy, TILE_COLORS.heartstone, 0.16, salt);
      for (let y = 0; y < TILE_PIXELS; y += 1) {
        for (let x = 0; x < TILE_PIXELS; x += 1) {
          const d = Math.hypot(x - 7.5, y - 7.5) / 7.5;
          if (d > 1.02) setPixel(ctx, ox, oy, x, y, shadeHex('#7a3a22', 1));
          else if (d < 0.34) setPixel(ctx, ox, oy, x, y, TILE_COLORS.heartstone_core);
          else if (d < 0.72) setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.heartstone, 1.18 + (pixelNoise(x, y, salt) - 0.5) * 0.18));
        }
      }
      for (let i = 0; i < 5; i += 1) setPixel(ctx, ox, oy, 2 + i * 3, 2 + ((i * 5) % 11), shadeHex(TILE_COLORS.heartstone_core, 1));
      return;
    }
    case 'forge': {
      fillGrain(ctx, ox, oy, TILE_COLORS.forge, 0.24, salt);
      for (let y = 4; y < 13; y += 1) {
        for (let x = 3; x < 13; x += 1) setPixel(ctx, ox, oy, x, y, shadeHex('#2a2420', 1));
      }
      for (let i = 0; i < 7; i += 1) {
        const x = 4 + Math.floor(pixelNoise(i, 2, salt) * 8);
        const y = 6 + Math.floor(pixelNoise(i, 6, salt) * 6);
        setPixel(ctx, ox, oy, x, y, TILE_COLORS.forge_coal);
        setPixel(ctx, ox, oy, x, y + 1, shadeHex(TILE_COLORS.forge_coal, 0.7));
      }
      return;
    }
    case 'forge_top': {
      fillGrain(ctx, ox, oy, TILE_COLORS.forge, 0.2, salt);
      for (let y = 5; y < 12; y += 1) {
        for (let x = 5; x < 12; x += 1) setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.forge_coal, 0.9 + (pixelNoise(x, y, salt) - 0.5) * 0.4));
      }
      for (let i = 0; i < 4; i += 1) setPixel(ctx, ox, oy, 6 + i * 2, 8, TILE_COLORS.heartstone_core);
      return;
    }
    case 'flag': {
      fillGrain(ctx, ox, oy, '#40382c', 0.2, salt);
      for (let x = 6; x <= 8; x += 1) {
        for (let y = 0; y < TILE_PIXELS; y += 1) setPixel(ctx, ox, oy, x, y, shadeHex('#8f7a58', 1));
      }
      for (let y = 1; y < 10; y += 1) {
        for (let x = 9; x < 15; x += 1) setPixel(ctx, ox, oy, x, y, shadeHex(TILE_COLORS.flag_cloth, 1 + (pixelNoise(x, y, salt) - 0.5) * 0.2));
      }
      for (let i = 0; i < 4; i += 1) setPixel(ctx, ox, oy, 11 + (i % 2), 3 + i, shadeHex(TILE_COLORS.flag, 1));
      return;
    }
    case 'flag_top': {
      fillGrain(ctx, ox, oy, '#40382c', 0.2, salt);
      for (let y = 2; y < 14; y += 1) {
        for (let x = 7; x < 9; x += 1) setPixel(ctx, ox, oy, x, y, shadeHex('#8f7a58', 1));
      }
      for (let x = 8; x < 15; x += 1) setPixel(ctx, ox, oy, x, 3, shadeHex(TILE_COLORS.flag, 1));
      return;
    }
    case 'bedrock':
    default: {
      fillGrain(ctx, ox, oy, TILE_COLORS.bedrock, 0.46, salt);
      for (let y = 0; y < TILE_PIXELS; y += 4) {
        for (let x = 0; x < TILE_PIXELS; x += 4) {
          const factor = 0.85 + pixelNoise(x, y, salt + 9) * 0.35;
          ctx.fillStyle = shadeHex(TILE_COLORS.bedrock, factor);
          ctx.fillRect(ox + x, oy + y, 4, 4);
        }
      }
      return;
    }
  }
}

/**
 * Draw the whole atlas on a canvas and wrap it in a nearest-filtered texture: crisp voxel pixels at
 * any distance, and no mip levels to bleed from one tile into the next.
 */
export function createTextureAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PIXELS;
  canvas.height = ATLAS_PIXELS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let index = 0; index < TILE_NAMES.length; index += 1) {
    const ox = (index % ATLAS_COLUMNS) * TILE_PIXELS;
    const oy = Math.floor(index / ATLAS_COLUMNS) * TILE_PIXELS;
    paintTile(ctx, TILE_NAMES[index], ox, oy);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return { texture, canvas };
}

/** The atlas rectangle of a tile name, in UV space, with a half texel inset. */
function tileRect(tileName) {
  const index = TILE_INDEX.get(tileName) ?? TILE_INDEX.get('stone');
  const col = index % ATLAS_COLUMNS;
  const row = Math.floor(index / ATLAS_COLUMNS);
  const insetU = 0.5 / ATLAS_PIXELS;
  const insetV = 0.5 / ATLAS_PIXELS;
  const u0 = (col * TILE_PIXELS) / ATLAS_PIXELS + insetU;
  const v1 = 1 - (row * TILE_PIXELS) / ATLAS_PIXELS - insetV;
  const u1 = ((col + 1) * TILE_PIXELS) / ATLAS_PIXELS - insetU;
  const v0 = 1 - ((row + 1) * TILE_PIXELS) / ATLAS_PIXELS + insetV;
  return { u0, v0, u1, v1 };
}

const TILE_RECTS = new Map(TILE_NAMES.map((name) => [name, tileRect(name)]));

/**
 * A per-block brightness: deeper blocks sit in dimmer air, and a deterministic jitter breaks up big
 * flat faces so a canyon wall reads as rock rather than a painted slab. Lanterns skip this.
 */
function voxelShade(x, y, z) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const jitter = ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  const depth = Math.max(0, Math.min(1, (y - 4) / 26));
  return (0.8 + 0.2 * depth) * (0.96 + jitter * 0.08);
}

/** How many of the blocks touching a face corner are solid: 0..3, used for ambient occlusion. */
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

/** Empty vertex buffers for one draw group. */
function newBuffers() {
  return { positions: [], normals: [], uvs: [], colors: [], indices: [] };
}

function bufferCount(buffers) {
  return buffers.indices.length / 6;
}

function pushFace(buffers, world, x, y, z, face, tileName, tint) {
  const rect = TILE_RECTS.get(tileName) ?? TILE_RECTS.get('stone');
  const vertexBase = buffers.positions.length / 3;
  for (let corner = 0; corner < 4; corner += 1) {
    const offset = face.corners[corner];
    buffers.positions.push(x + offset[0], y + offset[1], z + offset[2]);
    buffers.normals.push(face.normal[0], face.normal[1], face.normal[2]);
    const [uvx, uvy] = QUAD_UVS[corner];
    buffers.uvs.push(rect.u0 + uvx * (rect.u1 - rect.u0), rect.v0 + uvy * (rect.v1 - rect.v0));
    const ao = tint.ao ? AO_BRIGHTNESS[cornerOcclusion(world, x, y, z, face, offset)] : 1;
    const brightness = face.shade * ao * tint.brightness;
    buffers.colors.push(brightness, brightness, brightness);
  }
  buffers.indices.push(vertexBase, vertexBase + 1, vertexBase + 2, vertexBase, vertexBase + 2, vertexBase + 3);
}

/** The atlas slot a block uses on a given face, honouring top/side/bottom tiles. */
function tileFor(id, slot) {
  const tiles = blockKind(id).tiles;
  if (!tiles) return 'stone';
  if (tiles[slot]) return tiles[slot];
  return tiles.side ?? 'stone';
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
          const nx = x + face.normal[0];
          const ny = y + face.normal[1];
          const nz = z + face.normal[2];
          const neighbour = world.get(nx, ny, nz);
          if (isOpaque(neighbour)) continue;
          if (translucent && neighbour === GLASS) continue;
          if (glowing) pushFace(glow, world, x, y, z, face, tileFor(id, face.slot), { ao: false, brightness: 1.2 });
          else if (translucent) pushFace(glass, world, x, y, z, face, tileFor(id, face.slot), { ao: true, brightness: shade });
          else pushFace(opaque, world, x, y, z, face, tileFor(id, face.slot), { ao: true, brightness: shade });
        }
      }
    }
  }
  return {
    opaque: bufferCount(opaque),
    glass: bufferCount(glass),
    glow: bufferCount(glow),
    geometry: { opaque: toGeometry(opaque), glass: toGeometry(glass), glow: toGeometry(glow) },
  };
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

/**
 * Owns the three.js meshes for the world: builds them at start-up, rebuilds only the chunks the
 * world reports dirty, and disposes geometry it replaces. Each chunk becomes up to three meshes
 * (opaque, glass, glow) sharing one material per group.
 */
export function createChunkMeshManager(scene, world) {
  const atlas = createTextureAtlas();
  const opaqueMaterial = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true });
  const glassMaterial = new THREE.MeshLambertMaterial({
    map: atlas.texture,
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });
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
    for (const [cx, cy, cz] of dirtyChunks) {
      if (cy < 0 || cy >= WORLD_SIZE_Y / CHUNK_SIZE) continue;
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
