// The DOM layer: title card, shard counter, clock, gravity readout, hotbar, toasts and the
// end screen. Nothing in here knows how the game works; main.js feeds it numbers.

import { BLOCKS, HOTBAR } from './config.js';

const $ = (id) => document.getElementById(id);

/** Seconds to m:ss. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Hud {
  constructor() {
    this.el = {
      title: $('title'),
      hud: $('hud'),
      playBtn: $('playBtn'),
      best: $('bestScore'),
      shards: $('shardCount'),
      shardTotal: $('shardTotal'),
      heartsDisplay: $('heartsDisplay'),
      clock: $('clock'),
      gravity: $('gravityText'),
      gravityWrap: $('gravityFlag'),
      hotbar: $('hotbar'),
      toast: $('toast'),
      pause: $('pause'),
      end: $('end'),
      endTime: $('endTime'),
      endBest: $('endBest'),
      endPlaced: $('endPlaced'),
      flash: $('flash'),
      gameover: $('gameover'),
      goTime: $('goTime'),
      goShards: $('goShards'),
    };
    this.toastTimer = 0;
    this.cache = {};
    this.maxHearts = 3;
    this.buildHotbar();
    this.setShards(0, 0);
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    this.slots = HOTBAR.map((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const swatch = document.createElement('i');
      const top = `#${BLOCKS[id].faces.top.toString(16).padStart(6, '0')}`;
      const side = `#${BLOCKS[id].faces.side.toString(16).padStart(6, '0')}`;
      swatch.style.background = `linear-gradient(180deg, ${top} 0%, ${top} 45%, ${side} 45%, ${side} 100%)`;
      const label = document.createElement('span');
      label.textContent = `${i + 1} ${BLOCKS[id].name}`;
      slot.append(swatch, label);
      this.el.hotbar.append(slot);
      return slot;
    });
    this.setSelected(0);
  }

  setSelected(index) {
    this.slots?.forEach((slot, i) => slot.classList.toggle('sel', i === index));
  }

  showTitle(bestSeconds) {
    this.el.best.textContent = bestSeconds ? formatTime(bestSeconds) : '—';
    this.el.title.classList.remove('hidden');
    this.el.hud.classList.remove('on');
    this.el.end.classList.remove('on');
    this.el.pause.classList.remove('on');
  }

  hideTitle() {
    this.el.title.classList.add('hidden');
    this.el.hud.classList.add('on');
  }

  hideHud() {
    this.el.hud.classList.remove('on');
  }

  setShards(taken, total) {
    if (this.cache.shards === `${taken}/${total}`) return;
    this.cache.shards = `${taken}/${total}`;
    this.el.shards.textContent = String(taken);
    this.el.shardTotal.textContent = String(total);
  }

  setHearts(count) {
    const displayed = Math.max(0, Math.min(this.maxHearts, count));
    if (this.cache.hearts === displayed) return;
    this.cache.hearts = displayed;
    this.el.heartsDisplay.replaceChildren(...Array.from({ length: this.maxHearts }, (_, i) => {
      const heart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      heart.setAttribute('viewBox', '0 0 24 22');
      heart.setAttribute('class', i < displayed ? 'heart' : 'heart off');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M12 21 3.6 12.7C-1.6 7.4 2.2 0 9.3 0c1.5 0 2.4.6 2.7 1.2C12.3.6 13.2 0 14.7 0c7.1 0 10.9 7.4 5.7 12.7Z');
      heart.append(path);
      return heart;
    }));
  }

  setClock(seconds) {
    const text = formatTime(seconds);
    if (this.cache.clock === text) return;
    this.cache.clock = text;
    this.el.clock.textContent = text;
  }

  setGravity(label) {
    if (this.cache.gravity === label) return;
    this.cache.gravity = label;
    this.el.gravity.textContent = label;
    this.el.gravityWrap.classList.toggle('up', label === 'Up');
  }

  toast(text, ms = 1500) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('on'), ms);
  }

  flash() {
    const node = this.el.flash;
    node.style.transition = 'none';
    node.style.opacity = '0.35';
    requestAnimationFrame(() => {
      node.style.transition = 'opacity 420ms ease-out';
      node.style.opacity = '0';
    });
  }

  showPause(on) {
    this.el.pause.classList.toggle('on', on);
  }

  showEnd({ time, best, placed }) {
    this.el.endTime.textContent = formatTime(time);
    this.el.endBest.textContent = formatTime(best);
    this.el.endPlaced.textContent = String(placed);
    this.el.end.classList.add('on');
    this.hideHud();
  }

  hideEnd() {
    this.el.end.classList.remove('on');
  }

  showGameOver(time, taken, total) {
    this.el.goTime.textContent = formatTime(time);
    this.el.goShards.textContent = `${taken} / ${total}`;
    this.el.gameover.style.display = 'flex';
    this.hideHud();
  }

  hideGameOver() {
    this.el.gameover.style.display = 'none';
  }
}
