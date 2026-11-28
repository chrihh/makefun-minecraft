// Turns voxels into meshes: one merged, indexed BufferGeometry per isle with
// hidden-face culling. A face is emitted only when its neighbour lets it show
// (air, glass, water), so the interior of an isle never reaches the GPU.
//
// Tile choice comes from the block's top/side/bottom tiles in config; the
// underside isle swaps top and bottom so its grass still faces the sky. Each
// vertex carries a baked shade (top brightest, bottom darkest, sides between)
// in its colour attribute, so the whole world needs one material per isle.
//
// Water is separate: a translucent mesh with only its top and side faces that
// touch air, built with depth-write off so it never hides the sand under it.

import { BLOCK, BLOCK_INFO, WORLD } from './config.js';
import { tileUV } from './textures.js';

// Cube face table: outward normal, four corners (CCW from outside), matching
// UVs, a shade factor and which tile of the block it uses.
const FACES = [
  {
    key: 'side',
    dir: [1, 0, 0],
    corners: [[1, 1, 0], [1, 1, 1], [1, 0, 0], [1, 0, 1]],
    uvs: [[0, 1], [1, 1], [0, 0], [1, 0]],
    shade: 0.82,
  },
  {
    key: 'side',
    dir: [-1, 0, 0],
    corners: [[0, 1, 1], [0, 1, 0], [0, 0, 1], [0, 0, 0]],
    uvs: [[0, 1], [1, 1], [0, 0], [1, 0]],
    shade: 0.82,
  },
  {
    key: 'top',
    dir: [0, 1, 0],
    corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]],
    uvs: [[0, 0], [1, 0], [0, 1], [1, 1]],
    shade: 1.0,
  },
  {
    key: 'bottom',
    dir: [0, -1, 0],
    corners: [[0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 0, 1]],
    uvs: [[0, 0], [1, 0], [0, 1], [1, 1]],
    shade: 0.55,
  },
  {
    key: 'side',
    dir: [0, 0, 1],
    corners: [[0, 1, 1], [0, 0, 1], [1, 1, 1], [1, 0, 1]],
    uvs: [[0, 1], [0, 0], [1, 1], [1, 0]],
    shade: 0.7,
  },
  {
    key: 'side',
    dir: [0, 0, -1],
    corners: [[1, 1, 0], [1, 0, 0], [0, 1, 0], [0, 0, 0]],
    uvs: [[0, 1], [0, 0], [1, 1], [1, 0]],
    shade: 0.7,
  },
];

const SX = WORLD.sizeX;
const SY = WORLD.sizeY;
const SZ = WORLD.sizeZ;

// One atlas texture, two materials: opaque blocks and translucent water.
export function createBlockMaterials(atlasTexture) {
  const opaque = new THREE.MeshLambertMaterial({
    map: atlasTexture,
    vertexColors: true,
    alphaTest: 0.5,
  });
  const water = new THREE.MeshLambertMaterial({
    map: atlasTexture,
    vertexColors: true,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { opaque, water };
}

function newBuffers() {
  return { position: [], normal: [], uv: [], color: [], index: [] };
}

function emptyGeometry() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([], 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([], 3));
  geometry.setIndex([]);
  return geometry;
}

function geometryFrom(buffers) {
  if (buffers.position.length === 0) return emptyGeometry();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buffers.normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buffers.uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers.color, 3));
  geometry.setIndex(buffers.index);
  geometry.computeBoundingSphere();
  return geometry;
}

function emitFace(buffers, x, y, z, face, uvRect) {
  const base = buffers.position.length / 3;
  for (let i = 0; i < 4; i++) {
    const corner = face.corners[i];
    buffers.position.push(x + corner[0], y + corner[1], z + corner[2]);
    buffers.normal.push(face.dir[0], face.dir[1], face.dir[2]);

    const uv = face.uvs[i];
    buffers.uv.push(uv[0] ? uvRect.u1 : uvRect.u0, uv[1] ? uvRect.v1 : uvRect.v0);
    buffers.color.push(face.shade, face.shade, face.shade);
  }
  buffers.index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
}

// Per-block tile choice, precomputed once per build (and once more for the
// upside-down isle, where top and bottom tiles trade places).
function buildTileTable(inverted) {
  const table = [];
  for (let block = 1; block < BLOCK_INFO.length; block++) {
    const blockInfo = BLOCK_INFO[block];
    if (!blockInfo || !blockInfo.tiles) continue;
    table[block] = FACES.map((face) => {
      if (face.key === 'top') return inverted ? blockInfo.tiles.bottom : blockInfo.tiles.top;
      if (face.key === 'bottom') return inverted ? blockInfo.tiles.top : blockInfo.tiles.bottom;
      return blockInfo.tiles.side;
    });
  }
  return table;
}

// Rebuild one isle (0 = top, 1 = underside) and hand back its two meshes.
// The previous meshes are dropped by the caller via disposeIslandMesh().
export function buildIslandMesh(world, island, materials) {
  const inverted = island === 1;
  const startY = island === 0 ? 0 : WORLD.splitY;
  const endY = island === 0 ? WORLD.splitY : SY;
  const tiles = buildTileTable(inverted);
  const opaqueBuffers = newBuffers();
  const waterBuffers = newBuffers();
  const uvCache = new Map();

  const uvFor = (tile) => {
    let rect = uvCache.get(tile);
    if (!rect) {
      rect = tileUV(tile);
      uvCache.set(tile, rect);
    }
    return rect;
  };

  for (let y = startY; y < endY; y++) {
    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const block = world.get(x, y, z);
        if (block === BLOCK.AIR) continue;

        if (block === BLOCK.WATER) {
          // Only the surface that touches air, and never the bottom face: you
          // look up at the pond from below, never down through its floor.
          for (let f = 0; f < FACES.length; f++) {
            const face = FACES[f];
            if (face.key === 'bottom') continue;
            if (world.get(x + face.dir[0], y + face.dir[1], z + face.dir[2]) !== BLOCK.AIR) continue;
            emitFace(waterBuffers, x, y, z, face, uvFor(tiles[block][f]));
          }
          continue;
        }

        if (!BLOCK_INFO[block].solid) continue;

        for (let f = 0; f < FACES.length; f++) {
          const face = FACES[f];
          const neighbour = world.get(x + face.dir[0], y + face.dir[1], z + face.dir[2]);
          if (!BLOCK_INFO[neighbour].transparent) continue;
          if (neighbour === block && block === BLOCK.GLASS) continue; // no doubled panes
          emitFace(opaqueBuffers, x, y, z, face, uvFor(tiles[block][f]));
        }
      }
    }
  }

  const opaque = new THREE.Mesh(geometryFrom(opaqueBuffers), materials.opaque);
  opaque.name = `isle-${island}-opaque`;
  opaque.userData.faceCount = opaqueBuffers.index.length / 6;

  const water = new THREE.Mesh(geometryFrom(waterBuffers), materials.water);
  water.name = `isle-${island}-water`;
  water.renderOrder = 1;
  water.userData.faceCount = waterBuffers.index.length / 6;

  return { opaque, water };
}

export function disposeIslandMesh(meshPair) {
  if (!meshPair) return;
  for (const mesh of [meshPair.opaque, meshPair.water]) {
    if (!mesh) continue;
    mesh.geometry.dispose();
    if (mesh.parent) mesh.parent.remove(mesh);
  }
}
