// Gravity's direction and the roll of the horizon. Flipping does not teleport anything: the
// pull simply reverses, and the camera turns over while you fall the other way.

import { FLIP } from './config.js';

const smoothstep = (t) => t * t * (3 - 2 * t);

export class GravityFlip {
  constructor() {
    this.dir = 1;          // +1 pulls down, -1 pulls up
    this.roll = 0;         // radians; 0 upright, PI upside down
    this.progress = 1;     // 0..1 through the roll animation
    this.from = 0;
    this.to = 0;
    this.cooldown = 0;
  }

  get flipped() {
    return this.dir === -1;
  }

  get label() {
    return this.dir === 1 ? 'Down' : 'Up';
  }

  reset() {
    this.dir = 1;
    this.roll = 0;
    this.from = 0;
    this.to = 0;
    this.progress = 1;
    this.cooldown = 0;
  }

  /** Returns true when the flip actually happened. */
  flip() {
    if (this.cooldown > 0) return false;
    this.dir = -this.dir;
    this.from = this.roll;
    this.to = this.dir === 1 ? 0 : Math.PI;
    this.progress = 0;
    this.cooldown = FLIP.cooldown;
    return true;
  }

  update(dt) {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.progress < 1) {
      this.progress = Math.min(1, this.progress + dt / FLIP.duration);
      this.roll = this.from + (this.to - this.from) * smoothstep(this.progress);
      if (this.progress >= 1) this.roll = this.to;
    }
  }
}
