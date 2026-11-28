// Upfall Isles — every number the game shares: the voxel volume, the block ids
// with their look and behaviour, the texture atlas layout, the sky palette of
// both gravities, physics tuning and the crystal goal. Pure data (no THREE, no
// DOM), so the world generator can also be run under Node for a smoke test.

export const DEFAULT_SEED = 7;

// One voxel grid holds both isles. Anything at or below splitY belongs to the
// top isle; anything above it belongs to the upside-down isle hanging over it.
// Keeping both in one store means a single index() and one dirty flag per isle.
export const WORLD = {
  sizeX: 48,
  sizeY: 96,
  sizeZ: 48,
  splitY: 52,
  topSurfaceY: 38, // top isle grass block; its walkable face is y + 1
  underGroundY: 66, // underside isle grass block; its walkable face is y
  topRadius: 21,
  underRadius: 17.5,
  pond: { dx: 8.5, dz: -8.5, radius: 4.6 },
};

// Atlas tiles, numbered row-major in a 4x4 grid of 16px cells.
export const TILE = {
  grassTop: 0,
  grassSide: 1,
  dirt: 2,
  stone: 3,
  logSide: 4,
  logTop: 5,
  leaves: 6,
  planks: 7,
  sand: 8,
  glass: 9,
  crystal: 10,
  water: 11,
};

export const ATLAS = {
  tilePx: 16,
  cols: 4,
};

export const BLOCK = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  LOG: 4,
  LEAVES: 5,
  PLANKS: 6,
  SAND: 7,
  GLASS: 8,
  CRYSTAL: 9,
  WATER: 10,
};

// solid      — blocks the player; transparent — neighbours still draw their
// faces against it (so glass and water do not hide the world behind them);
// breakable  — the mining ray may remove it.
function info(name, options) {
  return {
    name,
    solid: true,
    transparent: false,
    breakable: true,
    tiles: null,
    ...options,
  };
}

const flat = (tile) => ({ top: tile, side: tile, bottom: tile });

export const BLOCK_INFO = [];
BLOCK_INFO[BLOCK.AIR] = info('air', { solid: false, transparent: true, breakable: false });
BLOCK_INFO[BLOCK.GRASS] = info('grass', {
  tiles: { top: TILE.grassTop, side: TILE.grassSide, bottom: TILE.dirt },
});
BLOCK_INFO[BLOCK.DIRT] = info('dirt', { tiles: flat(TILE.dirt) });
BLOCK_INFO[BLOCK.STONE] = info('stone', { tiles: flat(TILE.stone) });
BLOCK_INFO[BLOCK.LOG] = info('log', {
  tiles: { top: TILE.logTop, side: TILE.logSide, bottom: TILE.logTop },
});
BLOCK_INFO[BLOCK.LEAVES] = info('leaves', { tiles: flat(TILE.leaves) });
BLOCK_INFO[BLOCK.PLANKS] = info('planks', { tiles: flat(TILE.planks) });
BLOCK_INFO[BLOCK.SAND] = info('sand', { tiles: flat(TILE.sand) });
BLOCK_INFO[BLOCK.GLASS] = info('glass', {
  transparent: true,
  tiles: flat(TILE.glass),
});
BLOCK_INFO[BLOCK.CRYSTAL] = info('crystal ore', { tiles: flat(TILE.crystal) });
BLOCK_INFO[BLOCK.WATER] = info('water', {
  solid: false,
  transparent: true,
  breakable: false,
  tiles: flat(TILE.water),
});

// Hotbar 1..6: what right-click places.
export const HOTBAR = [
  { block: BLOCK.GRASS, label: 'Grass' },
  { block: BLOCK.DIRT, label: 'Dirt' },
  { block: BLOCK.STONE, label: 'Stone' },
  { block: BLOCK.PLANKS, label: 'Planks' },
  { block: BLOCK.LOG, label: 'Log' },
  { block: BLOCK.LEAVES, label: 'Leaves' },
];

export const CRYSTALS = {
  total: 6,
  perIsle: 3,
};

// Two palettes: warm daylight on the top isle, cold starlight once gravity is
// flipped, so a screenshot immediately reads as "upside down".
export const SKY = {
  normal: {
    skyTop: 0x7cc4ff,
    skyBottom: 0xe8f6ff,
    fog: 0xc9e7fb,
    fogNear: 36,
    fogFar: 138,
    sun: 0xfff1d0,
    hemi: 0xcfe6ff,
    ground: 0x6f8a55,
  },
  flipped: {
    skyTop: 0x2b4f78,
    skyBottom: 0x8fb7c9,
    fog: 0x4c7392,
    fogNear: 34,
    fogFar: 130,
    sun: 0xd6ecff,
    hemi: 0xbcd9ee,
    ground: 0x59788f,
  },
};

export const PLAYER = {
  halfWidth: 0.3,
  height: 1.78,
  eye: 1.62,
  walkSpeed: 4.3,
  airAccel: 9,
  groundAccel: 46,
  friction: 14,
  jump: 8.3,
  gravity: 25,
  maxFall: 42,
  reach: 6,
  flipSeconds: 0.55,
};
