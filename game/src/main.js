// Wires everything together: the atlas, the seeded world and its two isle
// meshes, the renderer with a shifting sky, the player, input, sound, the block
// highlight, the HUD and the title/pause/win screens. ?shot=... takes over the
// camera for screenshots and sets window.__shotReady after the first render.

import { BLOCK, BLOCK_INFO, CRYSTALS, HOTBAR, PLAYER, SKY } from './config.js';
import { VoxelWorld } from './world.js';
import { createAtlasTexture } from './textures.js';
import { buildIslandMesh, createBlockMaterials, disposeIslandMesh } from './mesher.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Sound } from './sound.js';
import { applyShotScene, readShotQuery, titleView } from './shots.js';

const ui = {
  scene: document.getElementById('scene'),
  hud: document.getElementById('hud'),
  crosshair: document.getElementById('crosshair'),
  crystalCount: document.getElementById('crystal-count'),
  timer: document.getElementById('timer'),
  hotbar: document.getElementById('hotbar'),
  title: document.getElementById('title'),
  play: document.getElementById('play-button'),
  pause: document.getElementById('pause'),
  win: document.getElementById('win'),
  winTime: document.getElementById('win-time'),
  playAgain: document.getElementById('play-again'),
  seedLabel: document.getElementById('seed-label'),
};

const SLOT_COLORS = {
  [BLOCK.GRASS]: '#5ca83d',
  [BLOCK.DIRT]: '#8a5a34',
  [BLOCK.STONE]: '#8f9299',
  [BLOCK.PLANKS]: '#b5854a',
  [BLOCK.LOG]: '#6a4a2e',
  [BLOCK.LEAVES]: '#3d7f38',
};

const query = readShotQuery();
const SEED = query.seed;
const SHOT = query.shot;
const SHOT_MODE = Boolean(SHOT);

// --- renderer, scene, camera -------------------------------------------------

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.domElement.tabIndex = 0;
ui.scene.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 900);

const skyMaterial = new THREE.ShaderMaterial({
  uniforms: {
    topColor: { value: new THREE.Color(SKY.normal.skyTop) },
    bottomColor: { value: new THREE.Color(SKY.normal.skyBottom) },
    horizonOffset: { value: 20 },
    exponent: { value: 0.72 },
  },
  vertexShader: `
    varying vec3 vWorldPosition;
    void main() {
      vWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform vec3 topColor;
    uniform vec3 bottomColor;
    uniform float horizonOffset;
    uniform float exponent;
    varying vec3 vWorldPosition;
    void main() {
      float h = normalize(vWorldPosition + vec3(0.0, horizonOffset, 0.0)).y;
      gl_FragColor = vec4(mix(bottomColor, topColor, pow(clamp(h, 0.0, 1.0), exponent)), 1.0);
    }
  `,
  side: THREE.BackSide,
  depthWrite: false,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), skyMaterial);
skyDome.frustumCulled = false;
skyDome.renderOrder = -10;
scene.add(skyDome);

scene.fog = new THREE.Fog(SKY.normal.fog, SKY.normal.fogNear, SKY.normal.fogFar);

const hemi = new THREE.HemisphereLight(SKY.normal.skyBottom, SKY.normal.ground, 0.95);
const sun = new THREE.DirectionalLight(SKY.normal.sun, 1.05);
sun.position.set(60, 90, 40);
const fill = new THREE.DirectionalLight(0xb7d8f2, 0.55);
fill.position.set(-45, -75, -25);
scene.add(hemi, sun, fill);

// --- world and meshes --------------------------------------------------------

let world = new VoxelWorld(SEED);
const materials = createBlockMaterials(createAtlasTexture());
const isleMeshes = [null, null];

function rebuildIsle(island) {
  const pair = buildIslandMesh(world, island, materials);
  if (isleMeshes[island]) disposeIslandMesh(isleMeshes[island]);
  scene.add(pair.opaque);
  scene.add(pair.water);
  isleMeshes[island] = pair;
}

rebuildIsle(0);
rebuildIsle(1);

// Soft glints over buried crystals: a faint sense of where the gems sleep,
// drawn through rock so a hunt is possible without strip-mining an island.
const glints = new THREE.Group();
scene.add(glints);

const glintMaterial = new THREE.SpriteMaterial({
  map: makeGlintTexture(),
  color: 0x9df2ff,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: false,
});

function makeGlintTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(245,255,255,1)');
  gradient.addColorStop(0.26, 'rgba(170,250,255,1)');
  gradient.addColorStop(0.55, 'rgba(90,220,255,0.5)');
  gradient.addColorStop(1, 'rgba(40,150,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function clearGlints() {
  while (glints.children.length) glints.remove(glints.children[0]);
  for (const crystal of world.crystals) crystal.glint = null;
}

function spawnGlints() {
  for (const crystal of world.crystals) {
    if (crystal.collected) continue;
    const sprite = new THREE.Sprite(glintMaterial);
    sprite.position.set(crystal.x + 0.5, crystal.y + 0.5, crystal.z + 0.5);
    sprite.scale.set(3.2, 3.2, 1);
    glints.add(sprite);
    crystal.glint = sprite;
  }
}

function removeGlintAt(x, y, z) {
  for (const crystal of world.crystals) {
    if (crystal.glint && crystal.x === x && crystal.y === y && crystal.z === z) {
      glints.remove(crystal.glint);
      crystal.glint = null;
    }
  }
}

spawnGlints();

// --- highlight box -----------------------------------------------------------

const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006)),
  new THREE.LineBasicMaterial({ color: 0xf4feff, transparent: true, opacity: 0.9 }),
);
highlight.visible = false;
scene.add(highlight);

// --- player, input, sound ----------------------------------------------------

const player = new Player(world, camera);
const sound = new Sound();

const input = new Input(renderer.domElement, {
  onLook: (dx, dy) => {
    if (state === 'playing') player.look(dx, dy);
  },
  onMine: mine,
  onPlace: placeBlock,
  onSelect: selectSlot,
  onFlip: flipGravity,
  onRestart: restart,
  onLockChange: handleLockChange,
});

let state = 'title';
let selected = 0;
let elapsed = 0;
let cool = 0;
let appliedCool = -1;
let forcedFound = null;

// --- HUD ---------------------------------------------------------------------

function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}

function buildHotbar() {
  ui.hotbar.innerHTML = '';
  HOTBAR.forEach((item, index) => {
    const slot = document.createElement('div');
    slot.className = 'slot';
    slot.dataset.index = String(index);
    slot.innerHTML = `
      <span class="key">${index + 1}</span>
      <span class="swatch" style="background:${SLOT_COLORS[item.block] ?? '#8a8f99'}"></span>
      <span class="name">${item.label}</span>
    `;
    ui.hotbar.appendChild(slot);
  });
  updateHotbar();
}

function updateHotbar() {
  [...ui.hotbar.children].forEach((slot, index) => {
    slot.classList.toggle('selected', index === selected);
  });
}

function updateCrystalCount() {
  const found = forcedFound ?? CRYSTALS.total - world.crystalCount();
  ui.crystalCount.textContent = `Crystals ${found}/${CRYSTALS.total}`;
}

function updateTimer() {
  ui.timer.textContent = formatTime(elapsed);
}

function updateHud() {
  updateCrystalCount();
  updateTimer();
  updateHotbar();
}

function selectSlot(index) {
  if (index < 0 || index >= HOTBAR.length) return;
  selected = index;
  updateHotbar();
}

// --- overlays and flow -------------------------------------------------------

function showOverlay(element) {
  element.classList.add('visible');
}

function hideOverlay(element) {
  element.classList.remove('visible');
}

function setHudVisible(visible) {
  ui.hud.classList.toggle('visible', visible);
  ui.crosshair.classList.toggle('visible', visible);
}

function startRun() {
  state = 'playing';
  elapsed = 0;
  forcedFound = null;
  hideOverlay(ui.title);
  hideOverlay(ui.pause);
  hideOverlay(ui.win);
  setHudVisible(true);
  updateHud();
  player.onRespawn = () => {
    updateCrystalCount();
  };
}

function pause() {
  state = 'paused';
  setHudVisible(false);
  showOverlay(ui.pause);
}

function resume() {
  state = 'playing';
  hideOverlay(ui.pause);
  setHudVisible(true);
}

function win() {
  state = 'won';
  ui.winTime.textContent = formatTime(elapsed);
  setHudVisible(true);
  ui.crosshair.classList.remove('visible');
  showOverlay(ui.win);
  if (!SHOT_MODE) sound.win();
  input.exitLock();
}

function handleLockChange(locked) {
  if (locked) {
    if (state === 'title') startRun();
    else if (state === 'paused') resume();
  } else if (state === 'playing') {
    pause();
  }
}

function resetWorld() {
  world = new VoxelWorld(SEED);
  player.world = world;
  player.spawn();
  clearGlints();
  glints.visible = true;
  spawnGlints();
  rebuildIsle(0);
  rebuildIsle(1);
  forcedFound = null;
  elapsed = 0;
  updateHud();
}

function restart() {
  if (SHOT_MODE) return;
  resetWorld();
  if (input.locked) {
    state = 'playing';
    hideOverlay(ui.win);
    hideOverlay(ui.pause);
    setHudVisible(true);
  } else {
    state = 'title';
    setHudVisible(false);
    showOverlay(ui.title);
    hideOverlay(ui.win);
    hideOverlay(ui.pause);
  }
}

function playAgain() {
  resetWorld();
  hideOverlay(ui.win);
  hideOverlay(ui.pause);
  hideOverlay(ui.title);
  ui.crosshair.classList.remove('visible');
  state = 'title';
  input.requestLock();
}

// --- world edits -------------------------------------------------------------

function overlapsPlayer(cell) {
  const w = PLAYER.halfWidth;
  const p = player.position;
  return (
    cell.x + 1 > p.x - w &&
    cell.x < p.x + w &&
    cell.y + 1 > p.y &&
    cell.y < p.y + PLAYER.height &&
    cell.z + 1 > p.z - w &&
    cell.z < p.z + w
  );
}

function mine() {
  if (state !== 'playing') return;
  const target = player.raycast();
  if (!target) return;
  const { hit, block } = target;
  if (!BLOCK_INFO[block].breakable) return;

  const isCrystal = world.crystalAt(hit.x, hit.y, hit.z) !== -1;
  world.setBlock(hit.x, hit.y, hit.z, BLOCK.AIR);
  rebuildIsle(world.islandOf(hit.y));

  if (isCrystal) {
    world.collectCrystal(hit.x, hit.y, hit.z);
    removeGlintAt(hit.x, hit.y, hit.z);
    sound.crystal();
    updateCrystalCount();
    if (world.crystalCount() === 0) win();
  } else {
    sound.mine();
  }
}

function placeBlock() {
  if (state !== 'playing') return;
  const target = player.raycast();
  if (!target) return;
  const cell = target.place;
  if (!world.inBounds(cell.x, cell.y, cell.z)) return;
  if (world.get(cell.x, cell.y, cell.z) !== BLOCK.AIR) return;
  if (overlapsPlayer(cell)) return;

  const block = HOTBAR[selected].block;
  if (world.setBlock(cell.x, cell.y, cell.z, block)) {
    rebuildIsle(world.islandOf(cell.y));
    sound.place();
  }
}

function flipGravity() {
  if (state !== 'playing') return;
  if (!player.flipGravity()) return;
  sound.flip();
  updateHud();
}

function updateHighlight() {
  const target = player.raycast();
  if (!target) {
    highlight.visible = false;
    return;
  }
  highlight.visible = true;
  highlight.position.set(target.hit.x + 0.5, target.hit.y + 0.5, target.hit.z + 0.5);
}

// --- sky ---------------------------------------------------------------------

const palettes = {
  normal: {
    top: new THREE.Color(SKY.normal.skyTop),
    bottom: new THREE.Color(SKY.normal.skyBottom),
    fog: new THREE.Color(SKY.normal.fog),
    sun: new THREE.Color(SKY.normal.sun),
    hemi: new THREE.Color(SKY.normal.hemi),
    ground: new THREE.Color(SKY.normal.ground),
  },
  flipped: {
    top: new THREE.Color(SKY.flipped.skyTop),
    bottom: new THREE.Color(SKY.flipped.skyBottom),
    fog: new THREE.Color(SKY.flipped.fog),
    sun: new THREE.Color(SKY.flipped.sun),
    hemi: new THREE.Color(SKY.flipped.hemi),
    ground: new THREE.Color(SKY.flipped.ground),
  },
};

const skyTop = new THREE.Color();
const skyBottom = new THREE.Color();
const fogColor = new THREE.Color();
const sunColor = new THREE.Color();
const hemiColor = new THREE.Color();
const groundColor = new THREE.Color();

function applySky(amount) {
  const n = palettes.normal;
  const f = palettes.flipped;
  skyTop.lerpColors(n.top, f.top, amount);
  skyBottom.lerpColors(n.bottom, f.bottom, amount);
  fogColor.lerpColors(n.fog, f.fog, amount);
  sunColor.lerpColors(n.sun, f.sun, amount);
  hemiColor.lerpColors(n.hemi, f.hemi, amount);
  groundColor.lerpColors(n.ground, f.ground, amount);

  skyMaterial.uniforms.topColor.value.copy(skyTop);
  skyMaterial.uniforms.bottomColor.value.copy(skyBottom);
  scene.fog.color.copy(fogColor);
  scene.fog.near = SKY.normal.fogNear + (SKY.flipped.fogNear - SKY.normal.fogNear) * amount;
  scene.fog.far = SKY.normal.fogFar + (SKY.flipped.fogFar - SKY.normal.fogFar) * amount;
  hemi.color.copy(hemiColor);
  hemi.groundColor.copy(groundColor);
  sun.color.copy(sunColor);
}

function snapSky() {
  cool = player.flipped ? 1 : 0;
  appliedCool = cool;
  applySky(cool);
}

// --- title orbit -------------------------------------------------------------

const orbitView = titleView();
let orbitAngle = orbitView.angle;

function placeTitleCamera() {
  camera.up.set(0, 1, 0);
  camera.position.set(
    orbitView.center.x + Math.cos(orbitAngle) * orbitView.radius,
    orbitView.center.y + orbitView.height,
    orbitView.center.z + Math.sin(orbitAngle) * orbitView.radius,
  );
  camera.lookAt(orbitView.center);
}

// --- loop --------------------------------------------------------------------

let lastFrame = performance.now();
let hudClock = 0;

function updateGlints(time) {
  glintMaterial.opacity = 0.86 + 0.12 * Math.sin(time * 2.2);
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;

  if (state === 'playing') {
    elapsed += dt;
    player.update(dt, input.move);
    updateHighlight();
    hudClock += dt;
    if (hudClock > 0.1) {
      hudClock = 0;
      updateTimer();
    }
  } else if (state === 'title' && !SHOT_MODE) {
    orbitAngle += dt * 0.1;
    placeTitleCamera();
  }

  const targetCool = player.flipped ? 1 : 0;
  if (Math.abs(cool - targetCool) > 0.001) {
    cool += (targetCool - cool) * Math.min(1, dt * 5);
    if (Math.abs(cool - appliedCool) > 0.002) {
      appliedCool = cool;
      applySky(cool);
    }
  }

  updateGlints(now / 1000);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// --- resize ------------------------------------------------------------------

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  renderer.setSize(width, height);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

window.addEventListener('resize', resize);

// --- UI wiring ---------------------------------------------------------------

ui.seedLabel.textContent = String(SEED);
buildHotbar();
resize();

ui.play.addEventListener('click', (event) => {
  event.stopPropagation();
  input.requestLock();
});
ui.title.addEventListener('click', () => input.requestLock());
ui.pause.addEventListener('click', () => input.requestLock());
ui.playAgain.addEventListener('click', (event) => {
  event.stopPropagation();
  playAgain();
});
ui.win.addEventListener('click', (event) => {
  if (event.target === ui.win) playAgain();
});

// --- boot --------------------------------------------------------------------

if (SHOT_MODE) {
  state = 'shot';
  hideOverlay(ui.title);
  hideOverlay(ui.pause);
  hideOverlay(ui.win);
  setHudVisible(false);
  highlight.visible = false;

  const shotContext = {
    camera,
    player,
    get world() {
      return world;
    },
    setTime: (seconds) => {
      elapsed = Math.max(0, seconds);
      updateTimer();
    },
    setWin: (value) => {
      if (!value) return;
      forcedFound = CRYSTALS.total;
      glints.visible = false;
      ui.winTime.textContent = formatTime(elapsed);
      showOverlay(ui.win);
      updateCrystalCount();
    },
  };

  const view = applyShotScene(SHOT, shotContext);
  if (view && view.orbitAngle !== undefined) orbitAngle = view.orbitAngle;

  if (SHOT === 'start') {
    showOverlay(ui.title);
    setHudVisible(false);
  } else if (SHOT === 'play' || SHOT === 'playflip') {
    setHudVisible(true);
    ui.crosshair.classList.remove('visible');
  } else if (SHOT === 'end') {
    setHudVisible(true);
    ui.crosshair.classList.remove('visible');
    showOverlay(ui.win);
  }

  snapSky();
  updateHud();
  resize();
  renderer.render(scene, camera);
  window.__shotReady = true;
  requestAnimationFrame(frame);
} else {
  state = 'title';
  setHudVisible(false);
  showOverlay(ui.title);
  placeTitleCamera();
  snapSky();
  updateHud();
  requestAnimationFrame(frame);
}
