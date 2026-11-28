import { World } from './pkg/world.js';
import { Player } from './pkg/player.js';
const w = new World(7);
const p = new Player(w);
p.respawn();
for (let i = 0; i < 30; i++) p.update(1/60, 1, {forward:0,right:0,jump:false});
console.log('ground after settle:', p.onGround, 'y', p.pos.y.toFixed(3));
let peak = p.pos.y;
p.update(1/60, 1, {forward:0,right:0,jump:true});
for (let i = 0; i < 80; i++) { p.update(1/60, 1, {forward:0,right:0,jump:false}); peak = Math.max(peak, p.pos.y); }
console.log('jump height', (peak - 16.9).toFixed(2), 'landed', p.pos.y.toFixed(3), 'ground', p.onGround);
// flipped: stand on ceiling, jump "down" toward the floor island
p.placeAt(32.5, 47.09, 32.5);
for (let i = 0; i < 30; i++) p.update(1/60, -1, {forward:0,right:0,jump:false});
console.log('ceiling ground:', p.onGround, 'y', p.pos.y.toFixed(3), 'top', (p.pos.y+0.9).toFixed(3));
const before = p.pos.y;
p.update(1/60, -1, {forward:0,right:0,jump:true});
let low = p.pos.y;
for (let i = 0; i < 200; i++) { p.update(1/60, -1, {forward:0,right:0,jump:false}); low = Math.min(low, p.pos.y); }
console.log('flipped jump dropped', (before - low).toFixed(2), 'back to', p.pos.y.toFixed(3), 'ground', p.onGround);
