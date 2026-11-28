import { World } from './pkg/world.js';
import { Player } from './pkg/player.js';
const w = new World(7);
const p = new Player(w);
p.respawn();
for (let i = 0; i < 30; i++) p.update(1/60, 1, {forward:0,right:0,jump:false});
console.log('settled', p.pos.y.toFixed(4), 'blocked', p.blocked(), 'vel', p.vel.y.toFixed(3));
for (let i = 0; i < 60; i++) {
  p.update(1/60, 1, {forward:1,right:0,jump:false});
  if (i < 12 || i % 10 === 0) console.log(i, 'pos', p.pos.x.toFixed(2), p.pos.y.toFixed(3), p.pos.z.toFixed(2), 'vel', p.vel.x.toFixed(2), p.vel.y.toFixed(2), p.vel.z.toFixed(2), 'blk', p.blocked(), 'g', p.onGround);
}
