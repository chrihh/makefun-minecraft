// Screenshot staging: reads ?shot= and &seed=, and composes the camera for each
// scene the entry's screenshots come from. Every scene is built from the real
// seeded world (no hand-placed geometry), stands the player on actual grass,
// and leaves the camera where a render will look good. main.js applies the
// scene, renders once and only then sets window.__shotReady.

import { BLOCK, DEFAULT_SEED, PLAYER, WORLD } from './config.js';

export const SHOT_NAMES = ['start', 'play', 'playflip', 'end'];

const ISLE_TOP = { x: WORLD.sizeX / 2, z: WORLD.sizeZ / 2 };
const ISLE_UNDER = { x: WORLD.sizeX / 2 + 1.5, z: WORLD.sizeZ / 2 - 1.5 };

export function readShotQuery(search = window.location.search) {
  const params = new URLSearchParams(search);
  const requested = params.get('shot');
  const shot = SHOT_NAMES.includes(requested) ? requested : null;
  const rawSeed = Number(params.get('seed'));
  const seed = Number.isFinite(rawSeed) && rawSeed >= 0 ? Math.floor(rawSeed) : DEFAULT_SEED;
  return { shot, seed };
}

// The slow orbit used by the title screen (and by ?shot=start).
export function titleView() {
  return {
    center: new THREE.Vector3(ISLE_TOP.x, 46, ISLE_TOP.z),
    radius: 54,
    height: 20,
    angle: -0.9,
  };
}

function topSurface(world, x, z) {
  for (let y = WORLD.splitY - 1; y >= 0; y--) if (world.isSolid(x, y, z)) return y;
  return -1;
}

function underSurface(world, x, z) {
  for (let y = WORLD.splitY; y < WORLD.sizeY; y++) if (world.isSolid(x, y, z)) return y;
  return -1;
}

// Scan a few deterministic spots around a target until one is open grass with
// the headroom the scene needs.
function findGrassSpot(world, island, targetX, targetZ, headroom) {
  for (let ring = 0; ring < 7; ring++) {
    for (let step = 0; step < 12; step++) {
      const angle = (step / 12) * Math.PI * 2 + ring * 0.4;
      const radius = ring * 1.4;
      const x = Math.floor(targetX + Math.cos(angle) * radius);
      const z = Math.floor(targetZ + Math.sin(angle) * radius);
      const surface = island === 0 ? topSurface(world, x, z) : underSurface(world, x, z);
      if (surface < 0) continue;
      if (world.get(x, surface, z) !== BLOCK.GRASS) continue;

      let open = true;
      for (let i = 1; i <= headroom; i++) {
        const y = island === 0 ? surface + i : surface - i;
        if (world.get(x, y, z) !== BLOCK.AIR) {
          open = false;
          break;
        }
      }
      if (open) return { x: x + 0.5, z: z + 0.5, surface };
    }
  }
  return null;
}

// Point the view at a world direction. The roll has to be undone first: yaw and
// pitch live in the player's frame, which is upside down when gravity is.
function aim(player, dirX, dirY, dirZ) {
  const length = Math.hypot(dirX, dirY, dirZ) || 1;
  const x = dirX / length;
  const y = dirY / length;
  const z = dirZ / length;
  const c = Math.cos(-player.roll);
  const s = Math.sin(-player.roll);
  const localX = x * c - y * s;
  const localY = x * s + y * c;
  player.yaw = Math.atan2(-localX, -z);
  player.pitch = Math.max(-1.4, Math.min(1.4, Math.asin(Math.max(-1, Math.min(1, localY)))));
}

function lookAtPoint(player, px, py, pz) {
  const eye = player.camera.position;
  aim(player, px - eye.x, py - eye.y, pz - eye.z);
}

function stand(player, x, z, surface, island) {
  player.position.set(x, 0, z);
  if (island === 0) {
    player.gravity = 1;
    player.roll = 0;
    player.rollFrom = 0;
    player.rollTime = player.rollSeconds;
    player.position.y = surface + 1.02;
  } else {
    // Feet against the island's downward-facing ground: the box hangs below it.
    player.gravity = -1;
    player.roll = Math.PI;
    player.rollFrom = Math.PI;
    player.rollTime = player.rollSeconds;
    player.position.y = surface - PLAYER.height - 0.02;
  }
  player.velocity.set(0, 0, 0);
  player.applyCamera();
}

function orbitCamera(camera, view, angle) {
  camera.up.set(0, 1, 0);
  camera.position.set(
    view.center.x + Math.cos(angle) * view.radius,
    view.center.y + view.height,
    view.center.z + Math.sin(angle) * view.radius,
  );
  camera.lookAt(view.center);
}

// ctx: { camera, player, world, setWin(boolean), setTime(seconds) }
// Returns an orbit hint for the title screen (used by ?shot=start).
export function applyShotScene(name, ctx) {
  const { camera, player, world } = ctx;

  if (name === 'start') {
    const view = titleView();
    orbitCamera(camera, view, view.angle);
    return { orbitAngle: view.angle };
  }

  if (name === 'play') {
    const crystal = world.crystals.find((c) => c.island === 0) || { x: ISLE_TOP.x, y: WORLD.topSurfaceY - 3, z: ISLE_TOP.z };
    const pondX = ISLE_TOP.x + WORLD.pond.dx;
    const pondZ = ISLE_TOP.z + WORLD.pond.dz;

    // Stand past the pond, on the far side from the crystal, so the pond sits
    // between the camera and the glint: grass, water, trees, then the crystal.
    const toPond = Math.hypot(pondX - crystal.x, pondZ - crystal.z) || 1;
    const outX = (pondX - crystal.x) / toPond;
    const outZ = (pondZ - crystal.z) / toPond;
    const preferredX = pondX + outX * 8;
    const preferredZ = pondZ + outZ * 8;

    const spot = findGrassSpot(world, 0, preferredX, preferredZ, 2) || findGrassSpot(world, 0, world.spawn.x, world.spawn.z, 2);
    const x = spot ? spot.x : world.spawn.x;
    const z = spot ? spot.z : world.spawn.z;
    const surface = spot ? spot.surface : Math.floor(world.spawn.y) - 1;
    stand(player, x, z, surface, 0);
    lookAtPoint(player, crystal.x + 0.5, crystal.y + 0.5, crystal.z + 0.5);
    player.applyCamera();
    ctx.setTime(42);
    return null;
  }

  if (name === 'playflip') {
    // On the underside isle near its rim, looking in across it: the down-facing
    // ground sits at the bottom of the inverted view, the trees hang up through
    // the middle, and the top isle floats far "above" in the sky.
    let spot = null;
    for (let i = 0; i < 32 && !spot; i++) {
      const angle = (i / 32) * Math.PI * 2 + 0.4;
      const radius = WORLD.underRadius * 0.5;
      spot = findGrassSpot(world, 1, ISLE_UNDER.x + Math.cos(angle) * radius, ISLE_UNDER.z + Math.sin(angle) * radius, 3);
    }
    if (!spot) spot = findGrassSpot(world, 1, ISLE_UNDER.x, ISLE_UNDER.z, 3);

    if (spot) {
      stand(player, spot.x, spot.z, spot.surface, 1);
      // Look back across the isle: the down-facing ground runs along the bottom
      // of the inverted view and the forest hangs up out of it.
      aim(player, ISLE_UNDER.x - spot.x, 0, ISLE_UNDER.z - spot.z);
      player.pitch = 0.28; // toward the player's local up, i.e. world down
      player.applyCamera();
    }
    ctx.setTime(96);
    return null;
  }

  if (name === 'end') {
    const view = titleView();
    view.radius = 26;
    view.height = 10;
    view.center.y = 44;
    orbitCamera(camera, view, 2.2);
    ctx.setTime(187);
    ctx.setWin(true);
    return { orbitAngle: 2.1 };
  }

  return null;
}
