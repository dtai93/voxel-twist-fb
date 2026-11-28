// The block kinds LOADSTONE is built from: the id table, the physical properties the twist will
// lean on (mass and span strength), how long each takes to mine, and the texture slots each face
// takes. Pure data and tiny helpers: no three.js, no DOM.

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
/** The run's collectables and furniture: not ordinary building stock. */
export const HEARTSTONE = 12;
export const FORGE = 13;
export const FLAG = 14;

/**
 * One entry per kind, indexed by id. `hardness` is seconds of mining, `mass` kilograms per block,
 * `span` how many blocks of cantilever the kind can carry before the twist makes it fall, and
 * `tiles` the atlas tile names for its top, side and bottom faces.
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

/**
 * The kinds a player can put back down, in hotbar order. Five is the whole palette: the point of the
 * run is load, not a hundred recipes. Flags are the respawn checkpoints.
 */
export const PLACEABLE_KINDS = [STONE, TIMBER, GIRDER, FLAG, LANTERN];

/** The kind that turns mined ember ore into girders when the player stands at it. */
export const FORGE_KIND = FORGE;
/** Iron is a resource, not a block: never written into the grid. */
export const IRON = 'iron';

/** The definition of a block id (clamped to air for anything unknown). */
export function blockKind(id) {
  return BLOCK_KINDS[id] ?? BLOCK_KINDS[AIR];
}

/** Whether a block id stops the player and hides the face behind it. */
export function isSolid(id) {
  return blockKind(id).solid;
}

/** Whether a block id hides the face of its neighbour: glass and air do not. */
export function isOpaque(id) {
  return blockKind(id).opaque;
}

/** Whether a block id is a light source drawn unlit. */
export function isGlow(id) {
  return blockKind(id).glow;
}

/** Whether a block id can be mined at all. */
export function isMineable(id) {
  return id !== AIR && Number.isFinite(blockKind(id).hardness);
}

/** Parse a '#rrggbb' colour into [r, g, b] each in 0..1. */
export function colorToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}
