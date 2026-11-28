import { World } from './pkg/world.js';
import { Player } from './pkg/player.js';
import { AIR, EMBER, PLAYER } from './pkg/config.js';

const w = new World(7);
console.log('embers:', w.embers.length, w.embers.map(e => `${e.x},${e.y},${e.z}`).join(' | '));
console.log('all ember blocks present:', w.embers.every(e => w.get(e.x, e.y, e.z) === EMBER));
console.log('spawn:', w.spawn, 'blocked:', w.boxBlocked(w.spawn.x-0.3, w.spawn.y-0.9, w.spawn.z-0.3, w.spawn.x+0.3, w.spawn.y+0.9, w.spawn.z+0.3));
console.log('heights at centre:', w.lowerSurface(32,32), 'upper underside:', w.upperUnderside(32,32));

const p = new Player(w);
p.respawn();
let t = 0;
for (let i = 0; i < 240; i++) { p.update(1/60, 1, {forward:0,right:0,jump:false}); t += 1/60; }
console.log('after 4s fall: y=', p.pos.y.toFixed(3), 'onGround=', p.onGround, 'worldY expected feet ~', (p.pos.y - 0.9).toFixed(2));

const eye = p.eye();
const hit = w.raycast(eye.x, eye.y, eye.z, 0, -1, 0, 6);
console.log('down ray:', hit);

// walk test
const startX = p.pos.x;
for (let i = 0; i < 60; i++) p.update(1/60, 1, {forward:1,right:0,jump:false});
console.log('walked dx=', (p.pos.x-startX).toFixed(2), 'y=', p.pos.y.toFixed(2), 'ground=', p.onGround);

// jump
let peak = p.pos.y;
const before = p.pos.y;
p.update(1/60, 1, {forward:0,right:0,jump:true});
for (let i = 0; i < 90; i++) { p.update(1/60, 1, {forward:0,right:0,jump:false}); peak = Math.max(peak, p.pos.y); }
console.log('jump height=', (peak-before).toFixed(2), 'landed y=', p.pos.y.toFixed(2), 'ground=', p.onGround);

// flip: float and rise until the ceiling island stops us
p.placeAt(32.5, 30, 32.5);
let minY = 99, maxY = -99;
for (let i = 0; i < 300; i++) { p.update(1/60, -1, {forward:0,right:0,jump:false}); maxY = Math.max(maxY, p.pos.y); }
console.log('flipped fall: settled y=', p.pos.y.toFixed(2), 'onGround=', p.onGround, 'maxY=', maxY.toFixed(2));

// void
p.placeAt(32.5, -40, 32.5);
console.log('inVoid at y=-40:', p.inVoid());
