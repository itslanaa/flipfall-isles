// Ember shards: the pickup a broken block sometimes sheds. Purely data — the renderer draws
// whatever is alive, the HUD counts what the player has banked. No DOM, no three.js.

import { EMBER } from './config.js';

export class EmberField {
  constructor() {
    /** @type {{x:number,y:number,z:number,phase:number,age:number,alive:boolean}[]} */
    this.items = [];
  }

  reset() {
    this.items.length = 0;
  }

  /** A broken block sheds a shard about one time in three. */
  roll(x, y, z, rng = Math.random) {
    if (rng() >= EMBER.dropChance) return null;
    return this.spawn(x, y, z, rng);
  }

  spawn(x, y, z, rng = Math.random) {
    const shard = {
      x: x + 0.5,
      y: y + 0.55,
      z: z + 0.5,
      phase: rng() * Math.PI * 2,
      age: 0,
      alive: true,
    };
    this.items.push(shard);
    return shard;
  }

  /**
   * Age the shards and collect the ones the player is standing in.
   * @returns {number} how many were picked up this frame
   */
  update(dt, player) {
    const p = player.pos;
    const r = EMBER.pickupRadius;
    let picked = 0;
    for (const s of this.items) {
      if (!s.alive) continue;
      s.age += dt;
      if (s.age > EMBER.lifetime) {
        s.alive = false;
        continue;
      }
      const dx = s.x - p.x;
      const dy = s.y - p.y;
      const dz = s.z - p.z;
      if (dx * dx + dy * dy + dz * dz < r * r) {
        s.alive = false;
        picked += 1;
      }
    }
    if (this.items.length > 80) this.items = this.items.filter((s) => s.alive);
    return picked;
  }

  get liveCount() {
    return this.items.filter((s) => s.alive).length;
  }
}
