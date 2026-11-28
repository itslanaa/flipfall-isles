import { World } from './pkg/world.js';
import { Player } from './pkg/player.js';
const w = new World(7);
const p = new Player(w);
p.respawn();
for (let i = 0; i < 30; i++) p.update(1/60, 1, {forward:0,right:0,jump:false});
for (let i = 0; i < 55; i++) {
  p.update(1/60, 1, {forward:1,right:0,jump:false});
  if (i >= 38) {
    const x = Math.floor(p.pos.x), z = Math.floor(p.pos.z);
    const col = [];
    for (let y = 12; y <= 18; y++) col.push(w.solid(x, y, z) ? '#' : '.');
    console.log(i, 'y', p.pos.y.toFixed(3), 'feet', (p.pos.y-0.9).toFixed(3), 'cell', x, z, col.join(''), 'vy', p.vel.y.toFixed(2));
  }
}
