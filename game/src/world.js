// The voxel store and the seeded generation of both isles. One flat Uint8Array
// holds every block of both isles; splitY decides which isle a change belongs
// to, so the renderer can rebuild just that isle's mesh after an edit.
//
// Layout, bottom to top (world y):
//   top isle      grass at topSurfaceY, soil and stone tapering down, trees up
//   open sky      the gap you fly through when gravity flips
//   underside isle  grass at underGroundY with the ground facing DOWN, soil and
//                   stone above it, trees hanging below it

import { BLOCK, BLOCK_INFO, CRYSTALS, DEFAULT_SEED, WORLD } from './config.js';
import { clamp, fbm2, makeNoise2D, mulberry32, randInt } from './random.js';

const SX = WORLD.sizeX;
const SY = WORLD.sizeY;
const SZ = WORLD.sizeZ;
const SPLIT_Y = WORLD.splitY;

export class VoxelWorld {
  constructor(seed = DEFAULT_SEED) {
    this.seed = seed >>> 0;
    this.data = new Uint8Array(SX * SY * SZ);
    this.crystals = [];
    this.dirty = new Set([0, 1]);
    this.spawn = { x: SX / 2, y: WORLD.topSurfaceY + 2, z: SZ / 2 };
    this.generate();
  }

  // --- voxel access ---------------------------------------------------------

  index(x, y, z) {
    return (y * SZ + z) * SX + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && x < SX && y >= 0 && y < SY && z >= 0 && z < SZ;
  }

  // Out of bounds reads as air: that is what makes the isles' outside faces draw.
  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return BLOCK.AIR;
    return this.data[this.index(x, y, z)];
  }

  islandOf(y) {
    return y >= SPLIT_Y ? 1 : 0;
  }

  isSolid(x, y, z) {
    return BLOCK_INFO[this.get(x, y, z)].solid;
  }

  // Public edit: records which isle mesh went stale.
  setBlock(x, y, z, block) {
    if (!this.inBounds(x, y, z)) return false;
    const at = this.index(x, y, z);
    if (this.data[at] === block) return false;
    this.data[at] = block;
    this.dirty.add(this.islandOf(y));
    return true;
  }

  markAllDirty() {
    this.dirty.add(0);
    this.dirty.add(1);
  }

  takeDirty() {
    const isles = [...this.dirty];
    this.dirty.clear();
    return isles;
  }

  // --- crystals -------------------------------------------------------------

  crystalAt(x, y, z) {
    return this.crystals.findIndex((c) => !c.collected && c.x === x && c.y === y && c.z === z);
  }

  // Called when a crystal block is mined; returns the collected record.
  collectCrystal(x, y, z) {
    const at = this.crystalAt(x, y, z);
    if (at === -1) return null;
    this.crystals[at].collected = true;
    return this.crystals[at];
  }

  crystalCount() {
    return this.crystals.filter((c) => !c.collected).length;
  }

  // --- generation -----------------------------------------------------------

  generate() {
    this.data.fill(BLOCK.AIR);
    this.crystals = [];
    this.dirty = new Set([0, 1]);

    const shape = makeNoise2D(this.seed ^ 0x1f123bb5);
    const hills = makeNoise2D(this.seed ^ 0x5bd1e995);

    this._buildTopIsle(shape, hills);
    this._buildUnderIsle(shape, hills);
    this._growForest(mulberry32(this.seed ^ 0x2c1b3c6d), 0);
    this._growForest(mulberry32(this.seed ^ 0x6a09e667), 1);
    this._hideCrystals(mulberry32(this.seed ^ 0x7f4a7c15), 0, CRYSTALS.perIsle);
    this._hideCrystals(mulberry32(this.seed ^ 0x2545f491), 1, CRYSTALS.perIsle);
    this.spawn = this._findSpawn();
  }

  _buildTopIsle(shape, hills) {
    const cx = SX / 2;
    const cz = SZ / 2;
    const pondX = cx + WORLD.pond.dx;
    const pondZ = cz + WORLD.pond.dz;

    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const px = x + 0.5;
        const pz = z + 0.5;
        const dx = px - cx;
        const dz = pz - cz;
        const dist = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const wobble = 0.82 + 0.34 * shape(Math.cos(angle) * 2.1 + 4.7, Math.sin(angle) * 2.1 - 8.3);
        const rim = WORLD.topRadius * wobble;
        if (dist > rim) continue;

        const edge = clamp(dist / rim, 0, 1);
        let hill = Math.round(fbm2(hills, x * 0.085, z * 0.085, 4) * 3.2 * (1 - edge * 0.55));

        // The pond sits in a shallow dish, so flatten the ground around it.
        const pondDist = Math.hypot(px - pondX, pz - pondZ);
        if (pondDist < WORLD.pond.radius + 3.5) {
          hill = Math.round(hill * clamp((pondDist - WORLD.pond.radius) / 3.5, 0, 1));
        }

        const surfaceY = WORLD.topSurfaceY + hill;
        const thickness = Math.max(2, Math.round((1 - edge) * 6.5 + 1.5));
        const bottomY = surfaceY - thickness;
        const beach = pondDist < WORLD.pond.radius + 1.6;

        for (let y = bottomY; y <= surfaceY; y++) {
          let id = BLOCK.STONE;
          if (y === surfaceY) id = beach ? BLOCK.SAND : BLOCK.GRASS;
          else if (y > surfaceY - 4) id = beach ? BLOCK.SAND : BLOCK.DIRT;
          this.data[this.index(x, y, z)] = id;
        }

        // A one-block pond: sand basin, water flush with the grass.
        if (pondDist < WORLD.pond.radius) {
          for (let y = WORLD.topSurfaceY + 1; y <= WORLD.topSurfaceY + 6; y++) {
            this.data[this.index(x, y, z)] = BLOCK.AIR;
          }
          this.data[this.index(x, WORLD.topSurfaceY, z)] = BLOCK.WATER;
          this.data[this.index(x, WORLD.topSurfaceY - 1, z)] = BLOCK.SAND;
          this.data[this.index(x, WORLD.topSurfaceY - 2, z)] = BLOCK.SAND;
          this.data[this.index(x, WORLD.topSurfaceY - 3, z)] = BLOCK.STONE;
        }
      }
    }
  }

  _buildUnderIsle(shape, hills) {
    // Offset a little from the top isle so a flip is a short leap, not a mirror fall.
    const cx = SX / 2 + 1.5;
    const cz = SZ / 2 - 1.5;

    for (let z = 0; z < SZ; z++) {
      for (let x = 0; x < SX; x++) {
        const px = x + 0.5;
        const pz = z + 0.5;
        const dx = px - cx;
        const dz = pz - cz;
        const dist = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const wobble = 0.8 + 0.36 * shape(Math.cos(angle) * 2.3 - 11.2, Math.sin(angle) * 2.3 + 3.1);
        const rim = WORLD.underRadius * wobble;
        if (dist > rim) continue;

        const edge = clamp(dist / rim, 0, 1);
        // Hanging bumps: this isle's "hills" point down, toward the top isle.
        const bulge = Math.round(fbm2(hills, x * 0.1 + 31.7, z * 0.1 - 17.3, 4) * 2.6 * (1 - edge * 0.4));
        const groundY = WORLD.underGroundY - bulge;
        const thickness = Math.max(2, Math.round((1 - edge) * 6.5 + 1.5));

        for (let y = groundY; y <= groundY + thickness; y++) {
          let id = BLOCK.STONE;
          if (y === groundY) id = BLOCK.GRASS;
          else if (y < groundY + 4) id = BLOCK.DIRT;
          this.data[this.index(x, y, z)] = id;
        }
      }
    }
  }

  // Topmost solid block of a column on the top isle (-1 if none).
  _topSurface(x, z) {
    for (let y = SPLIT_Y - 1; y >= 0; y--) {
      if (BLOCK_INFO[this.get(x, y, z)].solid) return y;
    }
    return -1;
  }

  // Lowest solid block of a column on the underside isle (-1 if none): that is
  // its walkable, downward-facing ground.
  _underSurface(x, z) {
    for (let y = SPLIT_Y; y < SY; y++) {
      if (BLOCK_INFO[this.get(x, y, z)].solid) return y;
    }
    return -1;
  }

  _growForest(rng, island) {
    const cx = SX / 2;
    const cz = SZ / 2;
    const radius = (island === 0 ? WORLD.topRadius : WORLD.underRadius) * 0.72;
    const pondX = cx + WORLD.pond.dx;
    const pondZ = cz + WORLD.pond.dz;
    const planted = [];

    for (let attempt = 0; attempt < 90 && planted.length < 8; attempt++) {
      const angle = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * radius;
      const x = Math.floor(cx + Math.cos(angle) * dist);
      const z = Math.floor(cz + Math.sin(angle) * dist);
      if (island === 0 && Math.hypot(x + 0.5 - pondX, z + 0.5 - pondZ) < WORLD.pond.radius + 2.5) continue;
      if (planted.some((t) => Math.hypot(t.x - x, t.z - z) < 3.5)) continue;

      const surface = island === 0 ? this._topSurface(x, z) : this._underSurface(x, z);
      if (surface < 0 || this.get(x, surface, z) !== BLOCK.GRASS) continue;

      const startY = island === 0 ? surface + 1 : surface - 1;
      if (this.get(x, startY, z) !== BLOCK.AIR) continue;

      this._plantTree(rng, x, z, startY, island === 0 ? 1 : -1);
      planted.push({ x, z });
    }
  }

  // dir = +1 grows upward (top isle), -1 hangs downward (underside isle).
  _plantTree(rng, x, z, startY, dir) {
    const trunkHeight = randInt(rng, 4, 5);
    const topY = startY + (trunkHeight - 1) * dir;

    for (let i = 0; i < trunkHeight; i++) {
      const y = startY + i * dir;
      if (this.inBounds(x, y, z) && this.get(x, y, z) === BLOCK.AIR) {
        this.data[this.index(x, y, z)] = BLOCK.LOG;
      }
    }

    for (let dy = -1; dy <= 1; dy++) {
      const spread = dy === 1 ? 1 : 2;
      const y = topY + dy * dir;
      for (let ox = -spread; ox <= spread; ox++) {
        for (let oz = -spread; oz <= spread; oz++) {
          if (Math.abs(ox) === spread && Math.abs(oz) === spread) continue;
          if (dy === 1 && Math.abs(ox) + Math.abs(oz) > 1) continue;
          if (!this.inBounds(x + ox, y, z + oz)) continue;
          if (this.get(x + ox, y, z + oz) !== BLOCK.AIR) continue;
          this.data[this.index(x + ox, y, z + oz)] = BLOCK.LEAVES;
        }
      }
    }

    const capY = topY + 2 * dir;
    if (this.inBounds(x, capY, z) && this.get(x, capY, z) === BLOCK.AIR) {
      this.data[this.index(x, capY, z)] = BLOCK.LEAVES;
    }
  }

  _crystalNear(x, y, z, radius) {
    return this.crystals.some((c) => Math.hypot(c.x - x, c.y - y, c.z - z) < radius);
  }

  // Bury CRYSTALS.perIsle crystal blocks a few blocks inside each isle's stone.
  _hideCrystals(rng, island, count) {
    const cx = SX / 2;
    const cz = SZ / 2;
    const spread = (island === 0 ? WORLD.topRadius : WORLD.underRadius) * 0.62;
    let placed = 0;

    for (let attempt = 0; attempt < 600 && placed < count; attempt++) {
      const angle = rng() * Math.PI * 2;
      const radius = Math.sqrt(rng()) * spread;
      const x = Math.floor(cx + Math.cos(angle) * radius);
      const z = Math.floor(cz + Math.sin(angle) * radius);
      const surface = island === 0 ? this._topSurface(x, z) : this._underSurface(x, z);
      if (surface < 0) continue;

      const depth = randInt(rng, 2, 4);
      const y = island === 0 ? surface - depth : surface + depth;
      if (!this.inBounds(x, y, z)) continue;

      const id = this.get(x, y, z);
      if (id !== BLOCK.STONE && id !== BLOCK.DIRT) continue;
      if (this._crystalNear(x, y, z, 5)) continue;

      this.data[this.index(x, y, z)] = BLOCK.CRYSTAL;
      this.crystals.push({ x, y, z, island, collected: false });
      placed++;
    }
  }

  _findSpawn() {
    const cx = SX / 2;
    const cz = SZ / 2;
    const candidates = [
      [cx + 1.5, cz + 1.5],
      [cx + 4.5, cz - 2.5],
      [cx - 3.5, cz + 4.5],
      [cx - 5.5, cz - 5.5],
    ];
    for (const [fx, fz] of candidates) {
      const x = Math.floor(fx);
      const z = Math.floor(fz);
      const top = this._topSurface(x, z);
      if (top < 0) continue;
      // Spawn on open grass only: not in a tree, the pond or its sand.
      if (this.get(x, top, z) !== BLOCK.GRASS) continue;
      if (this.get(x, top + 1, z) !== BLOCK.AIR || this.get(x, top + 2, z) !== BLOCK.AIR) continue;
      return { x: fx, y: top + 1.02, z: fz };
    }
    return { x: cx + 0.5, y: WORLD.topSurfaceY + 3, z: cz + 0.5 };
  }
}
