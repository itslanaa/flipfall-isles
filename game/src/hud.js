// The DOM layer: title card, sunstone and ember counters, clock, gravity readout, hotbar,
// toasts, the Sunforge shop and the end screens. Nothing in here knows how the game works;
// main.js feeds it numbers.

import { BLOCKS, EMBER, HOTBAR } from './config.js';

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
      bestTime: $('bestTime'),
      bestScoreTitle: $('bestScoreTitle'),
      shards: $('shardCount'),
      shardTotal: $('shardTotal'),
      embers: $('emberCount'),
      boonsRow: $('boonsRow'),
      boonsList: $('boonsList'),
      heartsDisplay: $('heartsDisplay'),
      clock: $('clock'),
      gravity: $('gravityText'),
      gravityWrap: $('gravityFlag'),
      hotbar: $('hotbar'),
      toast: $('toast'),
      prompt: $('prompt'),
      pause: $('pause'),
      end: $('end'),
      endTime: $('endTime'),
      endBest: $('endBest'),
      endScore: $('endScore'),
      endShards: $('endShards'),
      endRestart: $('endRestart'),
      flash: $('flash'),
      damage: $('damage'),
      shop: $('shop'),
      shopEmbers: $('shopEmbers'),
      buyHeart: $('buyHeart'),
      buyShield: $('buyShield'),
      buyJump: $('buyJump'),
      gameover: $('gameover'),
      goTime: $('goTime'),
      goShards: $('goShards'),
      goScore: $('goScore'),
      goBest: $('goBest'),
      goRestart: $('goRestart'),
      waveDisplay: $('waveDisplay'),
      waveBar: $('waveBar'),
      waveWarn: $('waveWarn'),
      scoreDisplay: $('scoreDisplay'),
      comboDisplay: $('comboDisplay'),
    };
    this.toastTimer = 0;
    this.cache = {};
    this.maxHearts = 3;
    this.onBuy = null;
    this.onRestart = null;
    this.buildHotbar();
    this.setShards(0, 0);
    this.setEmbers(0);
    for (const [node, item] of [
      [this.el.buyHeart, 'heart'],
      [this.el.buyShield, 'shield'],
      [this.el.buyJump, 'jump'],
    ]) {
      node.addEventListener('click', () => this.onBuy?.(item));
    }
    for (const node of [this.el.endRestart, this.el.goRestart]) {
      node?.addEventListener('click', () => this.onRestart?.());
    }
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

  showTitle(bestSeconds, bestScore = 0) {
    if (this.el.bestTime) this.el.bestTime.textContent = bestSeconds ? formatTime(bestSeconds) : '—';
    if (this.el.bestScoreTitle) this.el.bestScoreTitle.textContent = bestScore > 0 ? String(bestScore) : '—';
    this.el.title.classList.remove('hidden');
    this.el.title.style.display = '';
    this.el.hud.classList.remove('on');
    this.el.end.classList.remove('on');
    this.el.pause.classList.remove('on');
    this.el.shop.classList.remove('on');
    this.el.gameover.classList.remove('on');
    this.setPrompt(false);
  }

  hideTitle() {
    this.el.title.classList.add('hidden');
    this.el.title.style.display = 'none';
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

  setEmbers(count) {
    if (this.cache.embers === count) return;
    this.cache.embers = count;
    this.el.embers.textContent = String(count);
    this.el.shopEmbers.textContent = String(count);
  }

  setScore(count) {
    if (this.cache.score === count) return;
    this.cache.score = count;
    this.el.scoreDisplay.textContent = String(count);
  }

  setCombo(mult) {
    if (this.cache.combo === mult) return;
    this.cache.combo = mult;
    this.el.comboDisplay.textContent = mult > 1 ? `x${mult} COMBO` : '';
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

  /** Small pills for bought boons; the row disappears when there are none. */
  setBoons({ shield, airJump }) {
    const key = `${shield ? 's' : ''}${airJump ? 'a' : ''}`;
    if (this.cache.boons === key) return;
    this.cache.boons = key;
    const chips = [];
    if (shield) {
      const chip = document.createElement('i');
      chip.className = 'boon';
      chip.textContent = 'Shield';
      chips.push(chip);
    }
    if (airJump) {
      const chip = document.createElement('i');
      chip.className = 'boon air';
      chip.textContent = 'Air jump';
      chips.push(chip);
    }
    this.el.boonsList.replaceChildren(...chips);
    this.el.boonsRow.hidden = chips.length === 0;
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

  setWave(n) {
    if (this.cache.wave === n) return;
    this.cache.wave = n;
    if (this.el.waveDisplay) this.el.waveDisplay.textContent = `WAVE ${n}`;
  }

  setWaveCountdown(toNext, total) {
    const pct = total > 0 ? Math.max(0, Math.min(100, (toNext / total) * 100)) : 0;
    if (this.el.waveBar) this.el.waveBar.style.width = `${pct}%`;
  }

  showWaveWarning(text) {
    if (this.el.waveWarn) {
      this.el.waveWarn.textContent = text;
      this.el.waveWarn.classList.add('on');
    }
  }

  hideWaveWarning() {
    this.el.waveWarn?.classList.remove('on');
  }

  setPrompt(on) {
    this.el.prompt.classList.toggle('on', on);
  }

  toast(text, ms = 1500) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.el.toast.classList.remove('on'), ms);
  }

  flash() {
    this.pulse(this.el.flash, 0.35, 420);
  }

  /** Red wash when a wisp or the void takes a heart. */
  damage() {
    this.pulse(this.el.damage, 0.4, 520);
  }

  pulse(node, peak, ms) {
    node.style.transition = 'none';
    node.style.opacity = String(peak);
    requestAnimationFrame(() => {
      node.style.transition = `opacity ${ms}ms ease-out`;
      node.style.opacity = '0';
    });
  }

  showPause(on) {
    this.el.pause.classList.toggle('on', on);
  }

  showEnd({ score, bestScore, time, placed }) {
    this.el.endScore.textContent = String(score);
    this.el.endBest.textContent = String(bestScore);
    this.el.endTime.textContent = formatTime(time);
    if (this.el.endShards) this.el.endShards.textContent = '12 / 12';
    this.el.end.classList.add('on');
    this.hideHud();
  }

  hideEnd() {
    this.el.end.classList.remove('on');
  }

  /** The Sunforge: balance, and which rows are already held or still out of reach. */
  showShop(state) {
    this.el.shop.classList.add('on');
    this.refreshShop(state);
  }

  refreshShop({ shards, hearts, shield, airJump }) {
    this.setEmbers(shards);
    const rows = [
      [this.el.buyHeart, EMBER.heartCost, hearts >= this.maxHearts],
      [this.el.buyShield, EMBER.shieldCost, shield],
      [this.el.buyJump, EMBER.jumpCost, airJump],
    ];
    for (const [node, cost, sold] of rows) {
      node.classList.toggle('sold', Boolean(sold));
      node.classList.toggle('poor', !sold && shards < cost);
    }
  }

  hideShop() {
    this.el.shop.classList.remove('on');
  }

  showGameOver(time, taken, total, score, bestScore) {
    this.el.goTime.textContent = formatTime(time);
    this.el.goShards.textContent = `${taken} / ${total}`;
    if (this.el.goScore) this.el.goScore.textContent = String(score);
    if (this.el.goBest) this.el.goBest.textContent = String(bestScore);
    this.el.gameover.classList.add('on');
    this.hideHud();
    this.setPrompt(false);
  }

  hideGameOver() {
    this.el.gameover.classList.remove('on');
  }
}
