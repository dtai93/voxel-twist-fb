// LOADSTONE's block kinds, in one table. Each kind carries the numbers the twist leans on: mass,
// cantilever `span` and mining `hardness`. Every id, name and colour is original to this game.
// Pure data plus the tiny predicates the renderer and simulation share.

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const TIMBER = 4;
export const GIRDER = 5;
export const GLASS = 6;
export const LANTERN = 7;
export const ORE = 8;
export const BEDROCK = 9;
export const LEAF = 10;
export const BARK = 11;
/** Goal pieces and furniture: not part of the ordinary building palette. */
export const HEARTSTONE = 12;
export const FORGE = 13;
export const FLAG = 14;

/**
 * One record per id, in id order.
 * - `hardness`: seconds to mine (Infinity = never)
 * - `mass`: kilograms of load a block adds
 * - `span`: how many blocks it can cantilever over air before it must fall
 * - `tiles`: atlas slot names for its top, side and bottom faces
 */
export const BLOCK_KINDS = [
  { id: AIR, key: 'air', name: 'Air', color: '#000000', hardness: 0, mass: 0, span: 0, solid: false, opaque: false, glow: false, tiles: null },
  { id: GRASS, key: 'grass', name: 'Sod', color: '#6f9a4b', hardness: 0.35, mass: 900, span: 1, solid: true, opaque: true, glow: false, tiles: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' } },
  { id: DIRT, key: 'dirt', name: 'Loam', color: '#8a6340', hardness: 0.3, mass: 1100, span: 1, solid: true, opaque: true, glow: false, tiles: { top: 'dirt', side: 'dirt', bottom: 'dirt' } },
  { id: STONE, key: 'stone', name: 'Slate', color: '#7d828c', hardness: 1.2, mass: 2600, span: 2, solid: true, opaque: true, glow: false, tiles: { top: 'stone', side: 'stone', bottom: 'stone' } },
  { id: TIMBER, key: 'timber', name: 'Timber', color: '#a9763f', hardness: 0.65, mass: 500, span: 4, solid: true, opaque: true, glow: false, tiles: { top: 'timber_top', side: 'timber_side', bottom: 'timber_top' } },
  { id: GIRDER, key: 'girder', name: 'Girder', color: '#d0803c', hardness: 1.0, mass: 700, span: 12, solid: true, opaque: true, glow: false, tiles: { top: 'girder', side: 'girder', bottom: 'girder' } },
  { id: GLASS, key: 'glass', name: 'Pane', color: '#bcdce6', hardness: 0.2, mass: 1200, span: 1, solid: true, opaque: false, glow: false, tiles: { top: 'glass', side: 'glass', bottom: 'glass' } },
  { id: LANTERN, key: 'lantern', name: 'Lantern', color: '#ffcf7a', hardness: 0.5, mass: 400, span: 2, solid: true, opaque: true, glow: true, tiles: { top: 'lantern', side: 'lantern', bottom: 'lantern' } },
  { id: ORE, key: 'ore', name: 'Ember ore', color: '#86a0a0', hardness: 1.6, mass: 3200, span: 1, solid: true, opaque: true, glow: false, tiles: { top: 'ore', side: 'ore', bottom: 'ore' } },
  { id: BEDROCK, key: 'bedrock', name: 'Understone', color: '#3a3d47', hardness: Infinity, mass: Infinity, span: Infinity, solid: true, opaque: true, glow: false, tiles: { top: 'bedrock', side: 'bedrock', bottom: 'bedrock' } },
  { id: LEAF, key: 'leaf', name: 'Canopy', color: '#4f7d3d', hardness: 0.15, mass: 60, span: 0, solid: true, opaque: true, glow: false, tiles: { top: 'leaf', side: 'leaf', bottom: 'leaf' } },
  { id: BARK, key: 'bark', name: 'Bark', color: '#5a4531', hardness: 0.8, mass: 450, span: 3, solid: true, opaque: true, glow: false, tiles: { top: 'bark', side: 'bark', bottom: 'bark' } },
  { id: HEARTSTONE, key: 'heartstone', name: 'Heartstone', color: '#ff9a5c', hardness: Infinity, mass: 300, span: 2, solid: true, opaque: true, glow: true, tiles: { top: 'heartstone', side: 'heartstone', bottom: 'heartstone' } },
  { id: FORGE, key: 'forge', name: 'Forge', color: '#8a5a3a', hardness: 2.4, mass: 3600, span: 2, solid: true, opaque: true, glow: false, tiles: { top: 'forge_top', side: 'forge', bottom: 'forge' } },
  { id: FLAG, key: 'flag', name: 'Wayflag', color: '#f0b45a', hardness: 0.4, mass: 220, span: 2, solid: true, opaque: true, glow: true, tiles: { top: 'flag_top', side: 'flag', bottom: 'flag' } },
];

/** Hotbar order: five kinds only, because the run is about load, not recipes. Flags are checkpoints. */
export const PLACEABLE_KINDS = [STONE, TIMBER, GIRDER, FLAG, LANTERN];

/** The station that trades ember ore for girders. */
export const FORGE_KIND = FORGE;
/** Iron is a carried resource, never a block id. */
export const IRON = 'iron';

/** The definition for a block id; unknown ids read as air. */
export function blockKind(id) {
  return BLOCK_KINDS[id] ?? BLOCK_KINDS[AIR];
}

/** Does this block stop the player and hide whatever is behind it? */
export function isSolid(id) {
  return blockKind(id).solid;
}

/** Does this block hide a neighbour's face? Glass and air do not. */
export function isOpaque(id) {
  return blockKind(id).opaque;
}

/** Is this block a light source, drawn unlit? */
export function isGlow(id) {
  return blockKind(id).glow;
}

/** Can the player mine it at all? */
export function isMineable(id) {
  return id !== AIR && Number.isFinite(blockKind(id).hardness);
}

/** '#rrggbb' to [r, g, b] with each channel 0..1. */
export function colorToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
