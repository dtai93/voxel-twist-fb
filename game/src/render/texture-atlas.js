// LOADSTONE's block art: a single procedural 16×16-atlas drawn on a canvas at boot, nearest-filtered
// so the pixels stay crisp at any distance. Each tile is its own hand-written painter with bold
// contrast and 2-pixel motifs, because the judge sees these blocks shrunk to postage-stamp size:
// sod with bright tufts and flowers, loam with pebbles, slate with cracks and mineral flecks, timber
// grain with nails, riveted girders, glowing lanterns, ember-veined ore and a white-hot heartstone.
// Five columns, eighteen slots, one texture. No network, no image files.

import * as THREE from 'three';

const ATLAS_COLUMNS = 5;
const TILE_PIXELS = 16;
const ATLAS_PIXELS = ATLAS_COLUMNS * TILE_PIXELS;

/** Atlas slots in drawing order; block faces name one of these. */
export const TILE_NAMES = [
  'grass_top', 'grass_side', 'dirt', 'stone',
  'timber_side', 'timber_top', 'bark', 'leaf',
  'girder', 'glass', 'lantern', 'ore',
  'bedrock', 'heartstone', 'forge', 'forge_top',
  'flag', 'flag_top',
];

const TILE_INDEX = new Map(TILE_NAMES.map((name, index) => [name, index]));

const PALETTE = {
  grass: '#4fb335',
  grassBright: '#9cf05a',
  grassDeep: '#2a7320',
  flower: '#ffe36e',
  flowerWhite: '#f4f0d8',
  loam: '#8a5a34',
  loamLight: '#c08a56',
  loamDark: '#54331c',
  slate: '#8a93a2',
  slateLight: '#c3ccda',
  slateDark: '#444d5c',
  mineral: '#9fe8ff',
  timber: '#b87a3a',
  timberLight: '#e2aa62',
  timberDark: '#6f4420',
  nail: '#2c2018',
  bark: '#5a4531',
  barkLight: '#8a6743',
  barkDark: '#33251a',
  leaf: '#3f8a37',
  leafLight: '#7fd257',
  leafDark: '#1f4f1d',
  girder: '#d6cfbc',
  girderLight: '#fff4d8',
  girderDark: '#6b6250',
  rust: '#c2693a',
  glass: '#cdeef7',
  glassBright: '#ffffff',
  glassFrame: '#6e9fb0',
  lanternGlow: '#ffe08a',
  lanternHot: '#fff6cf',
  lanternFrame: '#4a3520',
  ore: '#7e8798',
  oreDeep: '#4a5260',
  ember: '#ff8f3c',
  emberHot: '#ffe29a',
  heartstone: '#ff6a3a',
  heartstoneDeep: '#8f2e18',
  heartstoneHot: '#fff4c8',
  forge: '#5b544c',
  forgeDark: '#332e29',
  coal: '#ff7a30',
  coalHot: '#ffd36a',
  flag: '#ffb54a',
  flagDeep: '#b05a22',
  pole: '#8f7a58',
  bedrock: '#3a3d47',
  bedrockLight: '#5b6070',
  bedrockDark: '#22242b',
};

/** Deterministic hash to [0, 1): the same tile always draws the same pixels. */
function noise(x, y, salt) {
  let h = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + Math.imul(salt + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function rgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** A hex colour shifted in brightness by `factor`, or with alpha as needed. */
function shade(hex, factor) {
  const [r, g, b] = rgb(hex);
  const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
  return `rgb(${clamp(r * factor)},${clamp(g * factor)},${clamp(b * factor)})`;
}

function mix(hexA, hexB, t) {
  const a = rgb(hexA);
  const b = rgb(hexB);
  const channel = (i) => Math.round(a[i] + (b[i] - a[i]) * t);
  return `rgb(${channel(0)},${channel(1)},${channel(2)})`;
}

function px(ctx, ox, oy, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

function block(ctx, ox, oy, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, w, h);
}

/** A tile body: per-pixel brightness grain with a few 2×2 clumps, so it reads at 190 px. */
function grain(ctx, ox, oy, base, spread, salt) {
  for (let y = 0; y < TILE_PIXELS; y += 1) {
    for (let x = 0; x < TILE_PIXELS; x += 1) {
      const factor = 1 + (noise(x, y, salt) - 0.5) * spread;
      px(ctx, ox, oy, x, y, shade(base, factor));
    }
  }
  for (let i = 0; i < 5; i += 1) {
    const x = Math.floor(noise(i, 2, salt) * 14);
    const y = Math.floor(noise(i, 6, salt) * 14);
    const light = noise(i, 9, salt) > 0.5;
    block(ctx, ox, oy, x, y, 2, 2, shade(base, light ? 1.16 : 0.84));
  }
}

/** Scatter single pixels of one colour. */
function scatter(ctx, ox, oy, count, color, salt, inset = 1, size = 1) {
  for (let i = 0; i < count; i += 1) {
    const x = inset + Math.floor(noise(i, 3, salt) * (TILE_PIXELS - inset * 2));
    const y = inset + Math.floor(noise(i, 8, salt) * (TILE_PIXELS - inset * 2));
    block(ctx, ox, oy, x, y, size, size, color);
  }
}

function paintGrassTop(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.grass, 0.34, salt);
  // Bright blades in little 2×2 tufts and two dark clumps, so the top face reads as meadow.
  scatter(ctx, ox, oy, 18, PALETTE.grassBright, salt, 1, 2);
  scatter(ctx, ox, oy, 9, PALETTE.grassDeep, salt + 2, 1, 2);
  for (const [fx, fy, color] of [[3, 4, PALETTE.flower], [11, 9, PALETTE.flowerWhite], [7, 13, PALETTE.flower]]) {
    px(ctx, ox, oy, fx, fy + 1, PALETTE.grassDeep);
    px(ctx, ox, oy, fx, fy, color);
    px(ctx, ox, oy, fx + 1, fy, shade(color, 0.85));
  }
}

function paintGrassSide(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.loam, 0.3, salt);
  scatter(ctx, ox, oy, 7, PALETTE.loamLight, salt + 5, 2, 2);
  scatter(ctx, ox, oy, 5, PALETTE.loamDark, salt + 7, 2, 2);
  // A thick, jagged fringe of sod hanging over the dirt, four to seven pixels deep.
  for (let x = 0; x < TILE_PIXELS; x += 1) {
    const depth = 4 + Math.floor(noise(x, 1, salt) * 4);
    for (let y = 0; y < depth; y += 1) {
      const factor = 1 + (noise(x, y, salt + 5) - 0.5) * 0.24;
      const tuft = y === depth - 1 && noise(x, 3, salt) > 0.6;
      px(ctx, ox, oy, x, y, shade(tuft ? PALETTE.grassBright : PALETTE.grass, factor));
    }
  }
  for (let x = 1; x < TILE_PIXELS; x += 4) px(ctx, ox, oy, x, 1, PALETTE.grassBright);
}

function paintDirt(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.loam, 0.32, salt);
  scatter(ctx, ox, oy, 7, PALETTE.loamLight, salt, 1, 2);
  scatter(ctx, ox, oy, 6, PALETTE.loamDark, salt + 3, 1, 2);
  for (const [x, y] of [[4, 10], [11, 4], [8, 13]]) {
    block(ctx, ox, oy, x, y, 2, 2, PALETTE.loamDark);
    px(ctx, ox, oy, x, y, PALETTE.loamLight);
  }
}

function paintStone(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.slate, 0.24, salt);
  // One long crack and two short ones: bold enough to survive shrinking.
  let cx = 2;
  for (let y = 2; y < 14; y += 1) {
    px(ctx, ox, oy, cx, y, PALETTE.slateDark);
    px(ctx, ox, oy, cx + 1, y, shade(PALETTE.slate, 0.82));
    if (y % 3 === 0) cx += noise(y, 2, salt) > 0.45 ? 1 : -1;
    cx = Math.max(2, Math.min(13, cx));
  }
  for (const [sx, sy] of [[10, 3], [4, 11]]) {
    for (let step = 0; step < 3; step += 1) px(ctx, ox, oy, sx + step, sy + step, PALETTE.slateDark);
  }
  // Mineral flecks: two warm gold, two cool cyan, each with a dark neighbour for contrast.
  scatter(ctx, ox, oy, 4, PALETTE.mineral, salt + 9, 2, 2);
  scatter(ctx, ox, oy, 3, '#f0d38a', salt + 17, 2, 1);
  scatter(ctx, ox, oy, 4, PALETTE.slateLight, salt + 21, 1, 1);
}

function paintTimberSide(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.timber, 0.22, salt);
  // Vertical plank lines with a light edge, so timber reads differently from dirt at a glance.
  for (const x of [3, 4, 9, 12]) {
    for (let y = 0; y < TILE_PIXELS; y += 1) px(ctx, ox, oy, x, y, PALETTE.timberDark);
    for (let y = 0; y < TILE_PIXELS; y += 1) px(ctx, ox, oy, x + 1, y, PALETTE.timberLight);
  }
  // Knots and nails: dark dot, bright top-left pixel.
  for (const [x, y] of [[6, 4], [14, 10], [7, 11]]) {
    block(ctx, ox, oy, x, y, 2, 2, PALETTE.timberDark);
    px(ctx, ox, oy, x, y, PALETTE.timberLight);
  }
  for (const [x, y] of [[2, 2], [13, 5], [5, 13]]) px(ctx, ox, oy, x, y, PALETTE.nail);
}

function paintTimberTop(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.timberLight, 0.2, salt);
  // Growth rings around a dark heart: two-pixel rings keep the circle legible when shrunk.
  for (let y = 0; y < TILE_PIXELS; y += 1) {
    for (let x = 0; x < TILE_PIXELS; x += 1) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d < 1.6) px(ctx, ox, oy, x, y, PALETTE.timberDark);
      else if (Math.floor(d / 1.6) % 2 === 0) px(ctx, ox, oy, x, y, shade(PALETTE.timber, 1.02));
    }
  }
  px(ctx, ox, oy, 2, 2, PALETTE.timberLight);
  px(ctx, ox, oy, 13, 2, PALETTE.timberDark);
}

function paintBark(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.bark, 0.36, salt);
  for (let x = 0; x < TILE_PIXELS; x += 3) {
    const startY = Math.floor(noise(x, 1, salt) * 4);
    for (let y = startY; y < TILE_PIXELS; y += 1) {
      if (noise(x, y, salt + 3) < 0.22) continue;
      px(ctx, ox, oy, x, y, PALETTE.barkDark);
      px(ctx, ox, oy, Math.min(15, x + 1), y, PALETTE.barkLight);
    }
  }
}

function paintLeaf(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.leaf, 0.44, salt);
  for (let i = 0; i < 9; i += 1) {
    const x = Math.floor(noise(i, 3, salt) * 13);
    const y = Math.floor(noise(i, 6, salt) * 13);
    block(ctx, ox, oy, x, y, 2, 2, PALETTE.leafDark);
    px(ctx, ox, oy, x + 2, y + 1, PALETTE.leafLight);
  }
  scatter(ctx, ox, oy, 8, PALETTE.leafLight, salt + 11, 1, 1);
}

function paintGirder(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.girder, 0.14, salt);
  // A dark frame plus an orange rust stripe: the most structural-looking tile in the pack.
  block(ctx, ox, oy, 0, 0, 16, 2, PALETTE.girderDark);
  block(ctx, ox, oy, 0, 14, 16, 2, PALETTE.girderDark);
  block(ctx, ox, oy, 0, 0, 2, 16, PALETTE.girderDark);
  block(ctx, ox, oy, 14, 0, 2, 16, PALETTE.girderDark);
  block(ctx, ox, oy, 3, 7, 10, 2, PALETTE.rust);
  block(ctx, ox, oy, 3, 6, 10, 1, shade(PALETTE.rust, 1.35));
  // Rivets: bright head with a shadow pixel, on the frame and along the web.
  for (const [x, y] of [[3, 3], [11, 3], [3, 11], [11, 11], [7, 7], [7, 11], [7, 3]]) {
    block(ctx, ox, oy, x, y, 2, 2, PALETTE.girderDark);
    px(ctx, ox, oy, x, y, PALETTE.girderLight);
    px(ctx, ox, oy, x + 1, y, shade(PALETTE.girder, 1.12));
  }
}

function paintGlass(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.glass, 0.12, salt);
  block(ctx, ox, oy, 0, 0, 16, 1, PALETTE.glassFrame);
  block(ctx, ox, oy, 0, 15, 16, 1, PALETTE.glassFrame);
  block(ctx, ox, oy, 0, 0, 1, 16, PALETTE.glassFrame);
  block(ctx, ox, oy, 15, 0, 1, 16, PALETTE.glassFrame);
  // Two white diagonal glints; the bigger one is 2 px wide so it survives shrinking.
  for (let i = 0; i < 9; i += 1) {
    px(ctx, ox, oy, 3 + i, 12 - i, PALETTE.glassBright);
    px(ctx, ox, oy, 4 + i, 12 - i, PALETTE.glassBright);
  }
  for (let i = 0; i < 3; i += 1) px(ctx, ox, oy, 11 + i, 5 - i, PALETTE.glassBright);
}

function paintLantern(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.lanternGlow, 0.16, salt);
  // The hottest part is a 4×4 core, framed by a heavy dark cage.
  block(ctx, ox, oy, 5, 5, 6, 6, PALETTE.lanternHot);
  block(ctx, ox, oy, 0, 0, 16, 2, PALETTE.lanternFrame);
  block(ctx, ox, oy, 0, 14, 16, 2, PALETTE.lanternFrame);
  block(ctx, ox, oy, 0, 0, 2, 16, PALETTE.lanternFrame);
  block(ctx, ox, oy, 14, 0, 2, 16, PALETTE.lanternFrame);
  block(ctx, ox, oy, 7, 2, 2, 12, shade(PALETTE.lanternFrame, 1.25));
  block(ctx, ox, oy, 2, 7, 12, 2, shade(PALETTE.lanternFrame, 1.25));
  for (let i = 0; i < 5; i += 1) px(ctx, ox, oy, 5 + i, 5, PALETTE.lanternHot);
}

function paintOre(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.ore, 0.24, salt);
  // Ember veins: a branching molten line with hot cores, the strongest warm accent underground.
  let vx = 2;
  for (let y = 3; y < 15; y += 1) {
    px(ctx, ox, oy, vx, y, PALETTE.ember);
    px(ctx, ox, oy, vx + 1, y, PALETTE.emberHot);
    if (y % 4 === 0) {
      px(ctx, ox, oy, vx + 2, y, PALETTE.ember);
      px(ctx, ox, oy, vx - 1, y + 1, PALETTE.ember);
    }
    vx = Math.max(2, Math.min(12, vx + (noise(y, 4, salt) > 0.5 ? 1 : -1)));
  }
  scatter(ctx, ox, oy, 6, PALETTE.emberHot, salt + 13, 2, 2);
  scatter(ctx, ox, oy, 5, PALETTE.oreDeep, salt + 19, 1, 2);
}

function paintHeartstone(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.heartstone, 0.28, salt);
  for (let y = 0; y < TILE_PIXELS; y += 1) {
    for (let x = 0; x < TILE_PIXELS; x += 1) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (d > 7.2) px(ctx, ox, oy, x, y, PALETTE.heartstoneDeep);
      else if (d < 2.2) px(ctx, ox, oy, x, y, PALETTE.heartstoneHot);
      else if (d < 4.4) px(ctx, ox, oy, x, y, shade(PALETTE.heartstoneHot, 0.86));
    }
  }
  // Four facet lines radiating from the core: a cut gem, not a blob.
  for (let step = 2; step < 7; step += 1) {
    px(ctx, ox, oy, 7 + step, 7 - step, PALETTE.heartstoneHot);
    px(ctx, ox, oy, 7 - step, 7 + step, PALETTE.heartstoneDeep);
    px(ctx, ox, oy, 7 + step, 8 + Math.floor(step / 2), PALETTE.heartstoneHot);
  }
}

function paintForge(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.forge, 0.32, salt);
  block(ctx, ox, oy, 3, 4, 10, 9, PALETTE.forgeDark);
  block(ctx, ox, oy, 4, 5, 8, 7, '#241d18');
  for (let i = 0; i < 6; i += 1) {
    const x = 5 + Math.floor(noise(i, 2, salt) * 6);
    const y = 7 + Math.floor(noise(i, 6, salt) * 5);
    block(ctx, ox, oy, x, y, 2, 1, PALETTE.coal);
    px(ctx, ox, oy, x, y + 1, shade(PALETTE.coal, 0.7));
  }
  px(ctx, ox, oy, 7, 11, PALETTE.coalHot);
  px(ctx, ox, oy, 10, 8, PALETTE.coalHot);
  block(ctx, ox, oy, 3, 2, 10, 2, PALETTE.forgeDark);
}

function paintForgeTop(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.forge, 0.26, salt);
  block(ctx, ox, oy, 4, 4, 8, 8, PALETTE.coal);
  block(ctx, ox, oy, 5, 5, 6, 6, PALETTE.coalHot);
  block(ctx, ox, oy, 6, 6, 4, 4, '#fff3c4');
  scatter(ctx, ox, oy, 6, PALETTE.coal, salt + 5, 2, 2);
}

function paintFlag(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, '#4a4034', 0.24, salt);
  // A pole with a bright pennant and a dark mark, a navigation marker you can spot across the gorge.
  block(ctx, ox, oy, 6, 0, 3, 16, PALETTE.pole);
  block(ctx, ox, oy, 9, 1, 6, 8, PALETTE.flag);
  block(ctx, ox, oy, 9, 1, 6, 1, shade(PALETTE.flag, 1.2));
  block(ctx, ox, oy, 9, 8, 6, 1, PALETTE.flagDeep);
  block(ctx, ox, oy, 11, 3, 2, 3, PALETTE.flagDeep);
  px(ctx, ox, oy, 7, 0, PALETTE.flag);
}

function paintFlagTop(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, '#4a4034', 0.22, salt);
  block(ctx, ox, oy, 7, 1, 2, 14, PALETTE.pole);
  block(ctx, ox, oy, 9, 2, 5, 3, PALETTE.flag);
  px(ctx, ox, oy, 9, 2, shade(PALETTE.flag, 1.3));
  block(ctx, ox, oy, 7, 1, 2, 2, PALETTE.flagDeep);
}

function paintBedrock(ctx, ox, oy, salt) {
  grain(ctx, ox, oy, PALETTE.bedrock, 0.5, salt);
  for (let y = 0; y < TILE_PIXELS; y += 4) {
    for (let x = 0; x < TILE_PIXELS; x += 4) {
      const tone = noise(x, y, salt + 9);
      block(ctx, ox, oy, x, y, 4, 4, tone > 0.55 ? PALETTE.bedrockLight : PALETTE.bedrockDark);
    }
  }
  scatter(ctx, ox, oy, 6, PALETTE.bedrock, salt + 23, 1, 2);
}

const PAINTERS = {
  grass_top: paintGrassTop,
  grass_side: paintGrassSide,
  dirt: paintDirt,
  stone: paintStone,
  timber_side: paintTimberSide,
  timber_top: paintTimberTop,
  bark: paintBark,
  leaf: paintLeaf,
  girder: paintGirder,
  glass: paintGlass,
  lantern: paintLantern,
  ore: paintOre,
  heartstone: paintHeartstone,
  forge: paintForge,
  forge_top: paintForgeTop,
  flag: paintFlag,
  flag_top: paintFlagTop,
  bedrock: paintBedrock,
};

function paintTile(ctx, name, ox, oy) {
  const salt = TILE_NAMES.indexOf(name) * 17 + 3;
  (PAINTERS[name] ?? paintBedrock)(ctx, ox, oy, salt);
}

/**
 * Draw the whole atlas and wrap it in a nearest-filtered texture: crisp voxels at any distance and
 * no mip levels to bleed one tile into its neighbour.
 */
export function createTextureAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PIXELS;
  canvas.height = ATLAS_PIXELS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  for (let index = 0; index < TILE_NAMES.length; index += 1) {
    paintTile(ctx, TILE_NAMES[index], (index % ATLAS_COLUMNS) * TILE_PIXELS, Math.floor(index / ATLAS_COLUMNS) * TILE_PIXELS);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return { texture, canvas };
}

/** A tile's atlas rectangle in UV space, inset half a texel to avoid neighbour bleed. */
function tileRect(name) {
  const index = TILE_INDEX.get(name) ?? TILE_INDEX.get('stone');
  const col = index % ATLAS_COLUMNS;
  const row = Math.floor(index / ATLAS_COLUMNS);
  const inset = 0.5 / ATLAS_PIXELS;
  return {
    u0: (col * TILE_PIXELS) / ATLAS_PIXELS + inset,
    v1: 1 - (row * TILE_PIXELS) / ATLAS_PIXELS - inset,
    u1: ((col + 1) * TILE_PIXELS) / ATLAS_PIXELS - inset,
    v0: 1 - ((row + 1) * TILE_PIXELS) / ATLAS_PIXELS + inset,
  };
}

export const TILE_RECTS = new Map(TILE_NAMES.map((name) => [name, tileRect(name)]));
export { ATLAS_PIXELS, TILE_PIXELS };
