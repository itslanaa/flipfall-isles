// The falling body: an axis-aligned box that walks, jumps and collides with the voxel grid.
// Gravity's direction is handed in every frame, so the same code walks a floor and a ceiling.

import { PLAYER } from './config.js';

const STEP_MARGIN = 1e-4;

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.halfWidth = PLAYER.width / 2;
    this.halfHeight = PLAYER.height / 2;
    this.blocksPlaced = 0;
    /** Which way gravity pulls this frame: +1 down, -1 up. The eye rides with it. */
    this.gravityDir = 1;
    /** Air jumps the Sunforge has sold this run. */
    this.extraJumps = 0;
    this.jumpsUsed = 0;
  }

  placeAt(x, y, z) {
    this.pos.x = x;
    this.pos.y = y;
    this.pos.z = z;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.onGround = false;
  }

  respawn() {
    const s = this.world.spawn;
    this.placeAt(s.x, s.y, s.z);
  }

  /**
   * The eye sits at head height whichever way gravity points: above the body centre falling
   * down, below it hanging from a ceiling. Without this the flipped view is face-first into
   * the crust.
   */
  eye() {
    return {
      x: this.pos.x,
      y: this.pos.y + PLAYER.eyeAboveCentre * this.gravityDir,
      z: this.pos.z,
    };
  }

  blocked() {
    const p = this.pos;
    return this.world.boxBlocked(
      p.x - this.halfWidth, p.y - this.halfHeight, p.z - this.halfWidth,
      p.x + this.halfWidth, p.y + this.halfHeight, p.z + this.halfWidth,
    );
  }

  /** True when a box this size would fit at the given centre. */
  fits(x, y, z) {
    const hw = this.halfWidth - 0.02;
    const hh = this.halfHeight - 0.02;
    return !this.world.boxBlocked(x - hw, y - hh, z - hw, x + hw, y + hh, z + hw);
  }

  /** Push the box out of whatever it just entered, snapping to the face it crossed. */
  snapOut(axis, direction) {
    const p = this.pos;
    const x0 = Math.floor(p.x - this.halfWidth + STEP_MARGIN);
    const x1 = Math.floor(p.x + this.halfWidth - STEP_MARGIN);
    const y0 = Math.floor(p.y - this.halfHeight + STEP_MARGIN);
    const y1 = Math.floor(p.y + this.halfHeight - STEP_MARGIN);
    const z0 = Math.floor(p.z - this.halfWidth + STEP_MARGIN);
    const z1 = Math.floor(p.z + this.halfWidth - STEP_MARGIN);

    let face = direction > 0 ? Infinity : -Infinity;
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          if (!this.world.solid(x, y, z)) continue;
          const v = axis === 'x' ? x : axis === 'y' ? y : z;
          face = direction > 0 ? Math.min(face, v) : Math.max(face, v);
        }
      }
    }
    if (!Number.isFinite(face)) return;

    if (axis === 'y') p.y = direction > 0 ? face - this.halfHeight : face + 1 + this.halfHeight;
    else if (axis === 'x') p.x = direction > 0 ? face - this.halfWidth : face + 1 + this.halfWidth;
    else p.z = direction > 0 ? face - this.halfWidth : face + 1 + this.halfWidth;
  }

  /** Move along one axis in small slices, stopping at the first block. Returns true on contact. */
  sweep(axis, amount) {
    if (amount === 0) return false;
    const slices = Math.max(1, Math.ceil(Math.abs(amount) / 0.18));
    const slice = amount / slices;
    for (let i = 0; i < slices; i++) {
      const before = this.pos[axis];
      this.pos[axis] += slice;
      if (!this.blocked()) continue;
      this.snapOut(axis, Math.sign(slice));
      if (this.blocked()) this.pos[axis] = before;
      return true;
    }
    return false;
  }

  /**
   * @param {number} dt seconds
   * @param {number} gravityDir +1 pulls down, -1 pulls up
   * @param {{forward:number, right:number, jump:boolean}} move
   */
  update(dt, gravityDir, move) {
    const p = PLAYER;
    this.gravityDir = gravityDir;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const wishX = -sin * move.forward + cos * move.right;
    const wishZ = -cos * move.forward - sin * move.right;
    const len = Math.hypot(wishX, wishZ);
    const speed = p.speed * (this.onGround ? 1 : 1);
    const targetX = len > 0 ? (wishX / len) * speed : 0;
    const targetZ = len > 0 ? (wishZ / len) * speed : 0;
    const grip = this.onGround ? 16 : 5.5;
    const k = Math.min(1, grip * dt);
    this.vel.x += (targetX - this.vel.x) * k;
    this.vel.z += (targetZ - this.vel.z) * k;

    if (move.jump && this.onGround) {
      this.vel.y = p.jump * gravityDir;
      this.onGround = false;
      this.jumpsUsed = 1;
    } else if (move.jumpTap && !this.onGround && this.jumpsUsed < 1 + this.extraJumps) {
      // A bought air jump: one more push away from the surface, spent on a fresh tap.
      this.vel.y = p.jump * gravityDir * 0.94;
      this.jumpsUsed += 1;
    }

    this.vel.y -= p.gravity * gravityDir * dt;
    if (Math.abs(this.vel.y) > p.terminal) this.vel.y = Math.sign(this.vel.y) * p.terminal;

    const dy = this.vel.y * dt;
    const hitY = this.sweep('y', dy);
    // Moving with gravity means the contact is underfoot (or overhead, when flipped).
    if (hitY && Math.sign(dy) === -gravityDir) {
      this.onGround = true;
      this.vel.y = 0;
    } else if (hitY) {
      this.vel.y = 0; // bumped the back of a ceiling or a floor while rising
    } else {
      this.onGround = false;
    }
    if (this.onGround) this.jumpsUsed = 0;

    if (this.sweep('x', this.vel.x * dt)) this.vel.x = 0;
    if (this.sweep('z', this.vel.z * dt)) this.vel.z = 0;

    // Keep the body inside the grid's footprint; the isles end before the edge anyway.
    const edge = 1.2;
    const s = this.world.size;
    this.pos.x = Math.min(s - edge, Math.max(edge, this.pos.x));
    this.pos.z = Math.min(s - edge, Math.max(edge, this.pos.z));
  }

  inVoid() {
    return this.pos.y < -24 || this.pos.y > this.world.size + 24;
  }
}
