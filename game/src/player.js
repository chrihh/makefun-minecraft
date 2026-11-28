// The player: a small AABB walked through the voxel grid, gravity that can
// point down (+1, standing on the top isle) or up (-1, standing on the
// underside isle), a smooth camera roll when it flips, and a voxel raycast that
// names the block being looked at plus the empty cell in front of it.
//
// position is the bottom-centre of the box in world space, whichever way
// gravity points; the camera eye is derived, so a flip does not move the body.

import { BLOCK, BLOCK_INFO, PLAYER, WORLD } from './config.js';

const SX = WORLD.sizeX;
const SZ = WORLD.sizeZ;
const SKIN = 1e-4;
const ROLL_AXIS = new THREE.Vector3(0, 0, 1);

const approach = (value, target, maxDelta) => {
  if (value < target) return Math.min(value + maxDelta, target);
  if (value > target) return Math.max(value - maxDelta, target);
  return value;
};

export class Player {
  constructor(world, camera, options = {}) {
    this.world = world;
    this.camera = camera;

    this.sensitivity = options.sensitivity ?? 0.0023;
    this.rollSeconds = options.rollSeconds ?? PLAYER.flipSeconds;

    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.gravity = 1; // +1 = normal (pulls down), -1 = flipped (pulls up)
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.rollFrom = 0;
    this.rollTime = this.rollSeconds;
    this.grounded = false;
    this.respawns = 0;
    this.onRespawn = null;

    this._euler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._rollQuat = new THREE.Quaternion();
    this._lookQuat = new THREE.Quaternion();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._wish = new THREE.Vector3();

    this.spawn();
  }

  get flipped() {
    return this.gravity < 0;
  }

  // Unit vector the player's head points along.
  upVector(target = new THREE.Vector3()) {
    return target.set(0, this.gravity, 0);
  }

  spawn() {
    const s = this.world.spawn;
    this.position.set(s.x, s.y, s.z);
    this.velocity.set(0, 0, 0);
    this.gravity = 1;
    this.roll = 0;
    this.rollFrom = 0;
    this.rollTime = this.rollSeconds;
    this.grounded = false;
    this.yaw = 0;
    this.pitch = -0.06;
  }

  respawn() {
    this.spawn();
    this.respawns++;
    this.applyCamera();
    if (this.onRespawn) this.onRespawn();
  }

  look(dx, dy) {
    this.yaw -= dx * this.sensitivity;
    this.pitch -= dy * this.sensitivity;
    const limit = Math.PI / 2 - 0.02;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
  }

  // Swap gravity and roll the view over. Returns false while a roll is running.
  flipGravity() {
    if (this.rollTime < this.rollSeconds) return false;
    this.rollFrom = this.roll;
    this.rollTime = 0;
    this.gravity *= -1;
    this.grounded = false;
    return true;
  }

  // --- frame -----------------------------------------------------------------

  update(dt, move = {}) {
    dt = Math.min(dt, 0.05);
    this._updateRoll(dt);
    this._applyMovement(dt, move);

    this._moveAxis('x', this.velocity.x * dt);
    this._moveAxis('z', this.velocity.z * dt);
    this._moveAxis('y', this.velocity.y * dt);

    this._refreshGrounded();

    if (this._outOfWorld()) this.respawn();
    this.applyCamera();
  }

  // --- movement --------------------------------------------------------------

  _applyMovement(dt, move) {
    const forwardInput = (move.forward ? 1 : 0) - (move.back ? 1 : 0);
    const sideInput = (move.right ? 1 : 0) - (move.left ? 1 : 0);

    // Horizontal basis from the current roll and yaw, flattened to the plane
    // perpendicular to world up; that is the plane both isles lie in.
    this._rollQuat.setFromAxisAngle(ROLL_AXIS, this.roll);
    this._lookQuat.setFromEuler(this._euler.set(0, this.yaw, 0, 'YXZ'));
    const orientation = this._rollQuat.multiply(this._lookQuat);
    this._forward.set(0, 0, -1).applyQuaternion(orientation).setY(0);
    this._right.set(1, 0, 0).applyQuaternion(orientation).setY(0);
    if (this._forward.lengthSq() > 0) this._forward.normalize();
    if (this._right.lengthSq() > 0) this._right.normalize();

    this._wish
      .copy(this._forward)
      .multiplyScalar(forwardInput)
      .addScaledVector(this._right, sideInput);
    if (this._wish.lengthSq() > 1) this._wish.normalize();
    this._wish.multiplyScalar(PLAYER.walkSpeed);

    const accel = this.grounded ? PLAYER.groundAccel : PLAYER.airAccel;
    if (forwardInput === 0 && sideInput === 0 && this.grounded) {
      this.velocity.x = approach(this.velocity.x, 0, PLAYER.friction * dt);
      this.velocity.z = approach(this.velocity.z, 0, PLAYER.friction * dt);
    } else {
      this.velocity.x = approach(this.velocity.x, this._wish.x, accel * dt);
      this.velocity.z = approach(this.velocity.z, this._wish.z, accel * dt);
    }

    // Gravity pulls opposite the player's up; -gravity * G in world y.
    this.velocity.y -= this.gravity * PLAYER.gravity * dt;
    this.velocity.y = Math.max(-PLAYER.maxFall, Math.min(PLAYER.maxFall, this.velocity.y));

    if (move.jump && this.grounded) {
      this.velocity.y = this.gravity * PLAYER.jump;
      this.grounded = false;
    }
  }

  _moveAxis(axis, delta) {
    if (!delta) return;
    const steps = Math.min(16, Math.max(1, Math.ceil(Math.abs(delta) / 0.2)));
    const step = delta / steps;
    for (let i = 0; i < steps; i++) {
      const before = this.position[axis];
      this.position[axis] += step;
      if (this._collides()) {
        this.position[axis] = before;
        this.velocity[axis] = 0;
        return;
      }
    }
  }

  _collidesAt(position = this.position) {
    const w = PLAYER.halfWidth;
    const minX = Math.floor(position.x - w);
    const maxX = Math.floor(position.x + w - SKIN);
    const minY = Math.floor(position.y);
    const maxY = Math.floor(position.y + PLAYER.height - SKIN);
    const minZ = Math.floor(position.z - w);
    const maxZ = Math.floor(position.z + w - SKIN);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (this.world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  _collides() {
    return this._collidesAt(this.position);
  }

  _refreshGrounded() {
    const y = this.position.y;
    this.position.y += -this.gravity * 0.06; // probe toward gravity's floor
    const touching = this._collides();
    this.position.y = y;
    this.grounded = touching && Math.abs(this.velocity.y) < 1.2;
    if (touching && this.velocity.y * -this.gravity > 0) this.velocity.y = 0;
  }

  // --- flip animation --------------------------------------------------------

  _updateRoll(dt) {
    const target = this.gravity < 0 ? Math.PI : 0;
    if (this.rollTime >= this.rollSeconds) {
      this.roll = target;
      return;
    }
    this.rollTime = Math.min(this.rollSeconds, this.rollTime + dt);
    const k = this.rollTime / this.rollSeconds;
    const eased = k * k * (3 - 2 * k);
    this.roll = this.rollFrom + (target - this.rollFrom) * eased;
  }

  applyCamera() {
    const lift = PLAYER.eye - PLAYER.height / 2;
    this.camera.position.set(
      this.position.x,
      this.position.y + PLAYER.height / 2 + Math.cos(this.roll) * lift,
      this.position.z,
    );
    this._rollQuat.setFromAxisAngle(ROLL_AXIS, this.roll);
    this._lookQuat.setFromEuler(this._euler.set(this.pitch, this.yaw, 0, 'YXZ'));
    this.camera.quaternion.copy(this._rollQuat).multiply(this._lookQuat);
  }

  // --- world interaction -----------------------------------------------------

  _outOfWorld() {
    const p = this.position;
    return (
      p.y > WORLD.sizeY ||
      p.y < -10 ||
      p.x < -8 ||
      p.x > SX + 8 ||
      p.z < -8 ||
      p.z > SZ + 8
    );
  }

  // Voxel traversal (Amanatides & Woo) along the view ray. Returns the first
  // block worth mining, the empty cell just before it, and the face normal.
  raycast(maxDistance = PLAYER.reach) {
    const origin = this.camera.position;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
    const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

    const deltaX = stepX ? Math.abs(1 / dir.x) : Infinity;
    const deltaY = stepY ? Math.abs(1 / dir.y) : Infinity;
    const deltaZ = stepZ ? Math.abs(1 / dir.z) : Infinity;

    let maxX = stepX > 0 ? (x + 1 - origin.x) / dir.x : stepX < 0 ? (x - origin.x) / dir.x : Infinity;
    let maxY = stepY > 0 ? (y + 1 - origin.y) / dir.y : stepY < 0 ? (y - origin.y) / dir.y : Infinity;
    let maxZ = stepZ > 0 ? (z + 1 - origin.z) / dir.z : stepZ < 0 ? (z - origin.z) / dir.z : Infinity;

    let normal = { x: 0, y: 0, z: 0 };
    let distance = 0;

    for (let i = 0; i < 96 && distance <= maxDistance; i++) {
      const block = this.world.get(x, y, z);
      if (block !== BLOCK.AIR && block !== BLOCK.WATER && BLOCK_INFO[block].solid) {
        return {
          hit: { x, y, z },
          block,
          place: { x: x + normal.x, y: y + normal.y, z: z + normal.z },
          normal,
          distance,
        };
      }

      if (maxX < maxY && maxX < maxZ) {
        x += stepX;
        distance = maxX;
        maxX += deltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (maxY < maxZ) {
        y += stepY;
        distance = maxY;
        maxY += deltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        distance = maxZ;
        maxZ += deltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
    }
    return null;
  }
}
