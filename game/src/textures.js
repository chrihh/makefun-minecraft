// The whole look of the blocks, drawn pixel by pixel into one 64x64 canvas
// atlas: no image files, no network. Each tile is a 16x16 cell painted by its
// own tiny routine with a seeded random brush, so the speckle never moves
// between reloads. The returned CanvasTexture uses nearest-neighbour filtering
// for crisp voxel edges.

import { ATLAS, TILE } from './config.js';
import { mulberry32 } from './random.js';

export const ATLAS_PX = ATLAS.tilePx * ATLAS.cols;

// A few pixels of inset keep a nearest-filtered, non-mipmapped atlas from
// bleeding a neighbouring tile into a face edge.
const UV_INSET = 0.5 / ATLAS_PX;

export function tileUV(tile) {
  const col = tile % ATLAS.cols;
  const row = Math.floor(tile / ATLAS.cols);
  const u0 = (col * ATLAS.tilePx) / ATLAS_PX + UV_INSET;
  const u1 = ((col + 1) * ATLAS.tilePx) / ATLAS_PX - UV_INSET;
  // flipY is on for CanvasTexture, so the canvas' first row is the top in UV space.
  const v1 = 1 - (row * ATLAS.tilePx) / ATLAS_PX - UV_INSET;
  const v0 = 1 - ((row + 1) * ATLAS.tilePx) / ATLAS_PX + UV_INSET;
  return { u0, u1, v0, v1 };
}

function brush(ctx, rand) {
  const n = ATLAS.tilePx;
  const api = {
    fill(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, n, n);
    },
    px(x, y, color) {
      if (x < 0 || y < 0 || x >= n || y >= n) return;
      ctx.fillStyle = color;
      ctx.fillRect(x | 0, y | 0, 1, 1);
    },
    rect(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    },
    clear() {
      ctx.clearRect(0, 0, n, n);
    },
    speckle(colors, count, y0 = 0, y1 = n - 1) {
      for (let i = 0; i < count; i++) {
        const x = Math.floor(rand() * n);
        const y = y0 + Math.floor(rand() * (y1 - y0 + 1));
        api.px(x, y, colors[Math.floor(rand() * colors.length)]);
      }
    },
    rnd(a, b) {
      return a + Math.floor(rand() * (b - a + 1));
    },
  };
  return api;
}

const PAINTERS = [];

PAINTERS[TILE.grassTop] = (b) => {
  b.fill('#5ca83d');
  b.speckle(['#4e9636', '#6bbb4b', '#75c956', '#488a31', '#63b843'], 96);
  for (let i = 0; i < 9; i++) b.px(b.rnd(0, 15), b.rnd(0, 15), '#3d7a2a');
  for (let i = 0; i < 6; i++) b.px(b.rnd(0, 15), b.rnd(0, 15), '#88d465');
};

PAINTERS[TILE.grassSide] = (b) => {
  b.fill('#8a5a34');
  b.speckle(['#7b4e2b', '#9a6a41', '#6d442a', '#a5764b'], 70);
  for (let x = 0; x < 16; x++) {
    const drop = 3 + Math.floor(b.rnd(0, 2));
    for (let y = 0; y < drop; y++) b.px(x, y, y < drop - 1 ? '#5ca83d' : '#4b8f32');
    b.px(x, drop, '#3d7a2a');
  }
  for (let i = 0; i < 5; i++) b.px(b.rnd(0, 15), b.rnd(6, 15), '#5ca83d');
};

PAINTERS[TILE.dirt] = (b) => {
  b.fill('#8a5a34');
  b.speckle(['#7b4e2b', '#9a6a41', '#6d442a', '#a5764b', '#5f3b24'], 120);
  for (let i = 0; i < 5; i++) {
    const x = b.rnd(0, 13);
    const y = b.rnd(0, 13);
    b.rect(x, y, 2, 1, '#6b4526');
  }
};

PAINTERS[TILE.stone] = (b) => {
  b.fill('#8f9299');
  b.speckle(['#84878e', '#9b9ea5', '#787b82', '#a6a9b0'], 130);
  for (let i = 0; i < 7; i++) {
    const x = b.rnd(0, 12);
    const y = b.rnd(0, 12);
    b.rect(x, y, b.rnd(2, 4), b.rnd(1, 2), i % 2 ? '#7b7e85' : '#999ca3');
  }
  b.rect(2, 12, 5, 1, '#6f7279');
  b.rect(10, 4, 1, 4, '#6f7279');
};

PAINTERS[TILE.logSide] = (b) => {
  b.fill('#6a4a2e');
  for (let x = 0; x < 16; x++) {
    const shade = x % 4 === 0 ? '#54381f' : x % 3 === 0 ? '#775433' : '#6a4a2e';
    b.rect(x, 0, 1, 16, shade);
  }
  b.speckle(['#5c3f26', '#7d5a38', '#4b3220'], 44);
  b.rect(4, 2, 1, 5, '#3f2a1a');
  b.rect(11, 9, 1, 4, '#3f2a1a');
};

PAINTERS[TILE.logTop] = (b) => {
  b.fill('#b08a5a');
  const cx = 7.5;
  const cy = 7.5;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.hypot(x - cx, y - cy);
      const ring = Math.floor(d) % 4;
      const color = d > 7.2 ? '#6a4a2e' : ring === 0 ? '#8a6742' : ring === 1 ? '#b08a5a' : ring === 2 ? '#a07c50' : '#c39b68';
      b.px(x, y, color);
    }
  }
  b.px(7, 7, '#5c3f26');
  b.px(8, 8, '#5c3f26');
};

PAINTERS[TILE.leaves] = (b) => {
  b.fill('#3d7f38');
  b.speckle(['#4b9a44', '#2f6a2c', '#57a94e', '#356f31', '#2a5f28'], 150);
  for (let i = 0; i < 10; i++) {
    const x = b.rnd(0, 14);
    const y = b.rnd(0, 14);
    b.rect(x, y, 2, 1, i % 3 === 0 ? '#6fbb5f' : '#2a5f28');
  }
  for (let i = 0; i < 4; i++) b.px(b.rnd(0, 15), b.rnd(0, 15), '#8fd07a');
};

PAINTERS[TILE.planks] = (b) => {
  b.fill('#b5854a');
  b.speckle(['#a97a41', '#c09155', '#9c6f3a'], 60);
  for (let y = 0; y < 16; y += 4) b.rect(0, y, 16, 1, '#8a6130');
  b.rect(5, 0, 1, 4, '#8a6130');
  b.rect(11, 4, 1, 4, '#8a6130');
  b.rect(3, 8, 1, 4, '#8a6130');
  b.rect(9, 12, 1, 4, '#8a6130');
  b.px(2, 2, '#6f4d26');
  b.px(13, 10, '#6f4d26');
};

PAINTERS[TILE.sand] = (b) => {
  b.fill('#e2d298');
  b.speckle(['#d6c58a', '#f0e1ac', '#cbb97c', '#eadd9f'], 140);
  for (let i = 0; i < 6; i++) b.px(b.rnd(0, 15), b.rnd(0, 15), '#bfa96a');
};

PAINTERS[TILE.glass] = (b) => {
  b.clear();
  const edge = '#c6ecff';
  b.rect(0, 0, 16, 1, edge);
  b.rect(0, 15, 16, 1, edge);
  b.rect(0, 0, 1, 16, edge);
  b.rect(15, 0, 1, 16, edge);
  for (let i = 0; i < 5; i++) b.px(2 + i, 3 + i, '#eafaff');
  for (let i = 0; i < 3; i++) b.px(4 + i, 4 + i, '#9fd6ee');
  b.px(12, 3, '#eafaff');
  b.px(11, 12, '#9fd6ee');
};

PAINTERS[TILE.crystal] = (b) => {
  b.fill('#3a4657');
  b.speckle(['#33404f', '#455366', '#2b3644'], 70);
  // Faceted shards of sky crystal growing out of the dark rock.
  const shards = [
    [3, 9, 2, 5],
    [7, 4, 2, 7],
    [11, 8, 2, 6],
    [5, 12, 3, 3],
  ];
  for (const [x, y, w, h] of shards) {
    b.rect(x, y, w, h, '#4fd6ef');
    b.rect(x, y, w, 1, '#b9f7ff');
    b.rect(x, y + h - 1, w, 1, '#2f9ec0');
    b.rect(x, y, 1, h, '#8fefff');
  }
  b.px(8, 2, '#e6ffff');
  b.px(12, 6, '#e6ffff');
  b.px(4, 14, '#7fe9ff');
};

PAINTERS[TILE.water] = (b) => {
  b.fill('#3f7cc9');
  b.speckle(['#4a88d4', '#356fb8', '#5997de'], 80);
  for (let x = 0; x < 16; x++) {
    b.px(x, 4 + Math.floor(Math.sin(x * 0.9) * 1.5 + 1.5), '#7fb2ec');
    b.px(x, 10 + Math.floor(Math.sin(x * 0.7 + 2) * 1.5 + 1.5), '#2c62a8');
  }
  b.rect(2, 7, 3, 1, '#a8d0f5');
  b.rect(9, 13, 4, 1, '#a8d0f5');
};

// Draw the atlas and wrap it in a THREE.CanvasTexture (THREE is the vendored
// UMD global, so this module stays free of imports beyond our own config).
export function createAtlasTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, ATLAS_PX, ATLAS_PX);

  for (let tile = 0; tile < ATLAS.cols * ATLAS.cols; tile++) {
    const paint = PAINTERS[tile];
    if (!paint) continue;
    const ox = (tile % ATLAS.cols) * ATLAS.tilePx;
    const oy = Math.floor(tile / ATLAS.cols) * ATLAS.tilePx;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.beginPath();
    ctx.rect(0, 0, ATLAS.tilePx, ATLAS.tilePx);
    ctx.clip();
    paint(brush(ctx, mulberry32(0x9e37 + tile * 0x45d9)));
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}
