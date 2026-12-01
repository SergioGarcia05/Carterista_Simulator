import { LOOT_ITEMS } from './data.js';
import { sound } from './audio.js';

const PW = 420;
const PH = 560;

export class PocketMinigame {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;

    this.active = false;
    this.rafId = null;
    this.lastTs = 0;

    this.hand = { x: PW / 2, y: 68, radius: 18 };
    this.loot = { x: PW / 2, y: 455, radius: 26, grabbed: false, item: null };
    this.obstacles = [];
    this.zipperHalfGap = 54;
    this.zipperY = 148;

    this.suspicion = 0;
    this.gazeState = 'calm';
    this.gazeTimer = 3.0;
    this.silkTimer = 0;
    this.ambientMask = false;
    this.difficulty = 1;
    this.upgrades = {};

    this.pointer = { active: false, id: null, lastX: 0, lastY: 0, speed: 0 };
    this._bindEvents();
  }

  _bindEvents() {
    const toLogical = (clientX, clientY) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((clientX - rect.left) / rect.width) * PW,
        y: ((clientY - rect.top) / rect.height) * PH
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      sound.init();
      this.canvas.setPointerCapture(e.pointerId);
      const pt = toLogical(e.clientX, e.clientY);
      this.pointer.active = true;
      this.pointer.id = e.pointerId;
      this.pointer.lastX = pt.x;
      this.pointer.lastY = pt.y;
      this.pointer.speed = 0;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.active || !this.pointer.active || e.pointerId !== this.pointer.id) return;
      const pt = toLogical(e.clientX, e.clientY);
      const dx = pt.x - this.pointer.lastX;
      const dy = pt.y - this.pointer.lastY;
      this.pointer.lastX = pt.x;
      this.pointer.lastY = pt.y;

      const moveDist = Math.hypot(dx, dy);
      this.pointer.speed = Math.max(this.pointer.speed, moveDist);

      this.hand.x = Math.max(52, Math.min(PW - 52, this.hand.x + dx));
      this.hand.y = Math.max(46, Math.min(PH - 46, this.hand.y + dy));

      if (this.loot.grabbed) {
        this.loot.x = this.hand.x;
        this.loot.y = this.hand.y + 14;
      }
    });

    const release = (e) => {
      if (e.pointerId === this.pointer.id) {
        this.pointer.active = false;
        this.pointer.id = null;
        this.pointer.speed = 0;
      }
    };
    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
  }

  start(npc, state, ambientMask = false) {
    this.active = true;
    this.npc = npc;
    this.upgrades = state.upgrades;
    this.difficulty = npc.type.difficulty;
    this.ambientMask = ambientMask;

    this.suspicion = 0;
    this.silkTimer = 0;
    this.gazeState = 'calm';
    this.gazeTimer = 2.6 + Math.random() * 1.4;

    this.hand.x = PW / 2 + 24;
    this.hand.y = 74;
    this.pointer.active = false;
    this.pointer.speed = 0;

    const item = LOOT_ITEMS[npc.itemId];
    this.loot = {
      x: PW / 2 + (Math.random() - 0.5) * 90,
      y: 448 + Math.random() * 32,
      radius: 26,
      grabbed: false,
      item
    };

    this.zipperHalfGap = Math.max(38, 66 - this.difficulty * 12);

    this.obstacles = [];
    const obsCount = Math.min(6, 2 + Math.floor(this.difficulty * 1.7));
    const types = [
      { kind: 'keys', icon: '🔑', r: 22, noise: 26 },
      { kind: 'coins', icon: '🪙', r: 19, noise: 18 },
      { kind: 'phone', icon: '📳', r: 23, noise: 24 }
    ];
    for (let i = 0; i < obsCount; i++) {
      const t = types[i % types.length];
      this.obstacles.push({
        ...t,
        x: 92 + Math.random() * (PW - 184),
        y: 210 + (i / obsCount) * 185 + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * (24 + this.difficulty * 14),
        cooldown: 0
      });
    }

    this.lastTs = performance.now();
    this._syncUI();

    const loop = (ts) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this._update(dt);
      this._render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.active = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  useDecoy() {
    if (!this.active) return;
    this.gazeState = 'calm';
    this.gazeTimer = 3.5;
    this.suspicion = Math.max(0, this.suspicion - 24);
    sound.decoy();
    this._syncUI();
  }

  useBlade() {
    if (!this.active) return;
    this.zipperHalfGap = Math.min(130, this.zipperHalfGap + 45);
    this.obstacles = this.obstacles.slice(0, Math.max(0, this.obstacles.length - 2));
    sound.zipper();
  }

  useSilk() {
    if (!this.active) return;
    this.silkTimer = 5.0;
    sound.grab();
  }

  _update(dt) {
    if (this.silkTimer > 0) this.silkTimer = Math.max(0, this.silkTimer - dt);

    this.gazeTimer -= dt;
    if (this.gazeTimer <= 0) {
      if (this.gazeState === 'calm') {
        this.gazeState = 'warning';
        this.gazeTimer = 1.05 + (this.upgrades.clinical_eye || 0) * 0.22;
        sound.warning();
      } else if (this.gazeState === 'warning') {
        this.gazeState = 'looking';
        this.gazeTimer = 1.65 + Math.random() * 0.7;
      } else {
        this.gazeState = 'calm';
        this.gazeTimer = Math.max(1.8, 3.2 - this.difficulty * 0.35 + Math.random());
      }
      this._syncUI();
    }

    const noiseScale =
      (this.silkTimer > 0 ? 0.45 : 1) *
      (this.ambientMask ? 0.6 : 1) *
      Math.max(0.45, 1 - (this.upgrades.silk_gloves || 0) * 0.1);

    const speed = this.pointer.speed;
    this.pointer.speed *= 0.65;
    const safeSpeed = 7 + (this.upgrades.steady_fingers || 0) * 1.8;

    if (this.gazeState === 'looking' && speed > 1.4) {
      this.suspicion += speed * 4.2 * dt * 16;
    } else if (speed > safeSpeed) {
      this.suspicion += (speed - safeSpeed) * 1.9 * noiseScale * dt * 10;
    } else {
      this.suspicion = Math.max(0, this.suspicion - dt * 5.5);
    }

    const insidePocket = this.hand.y > this.zipperY;
    if (insidePocket && (this.hand.x < 68 || this.hand.x > PW - 68 || this.hand.y > PH - 56)) {
      this.suspicion += 22 * noiseScale * dt;
    }

    if (Math.abs(this.hand.y - this.zipperY) < 18) {
      const distFromCenter = Math.abs(this.hand.x - PW / 2);
      if (distFromCenter > this.zipperHalfGap - this.hand.radius * 0.6) {
        this.suspicion += 38 * noiseScale * dt;
        if (Math.random() < 0.25) sound.zipper();
      }
    }

    for (const obs of this.obstacles) {
      obs.x += obs.vx * dt;
      if (obs.x < 78 || obs.x > PW - 78) obs.vx *= -1;
      if (obs.cooldown > 0) obs.cooldown -= dt;

      const d = Math.hypot(this.hand.x - obs.x, this.hand.y - obs.y);
      if (d < this.hand.radius + obs.r) {
        this.suspicion += obs.noise * noiseScale * dt * 1.9;
        if (obs.cooldown <= 0) {
          obs.cooldown = 0.45;
          sound.jingle();
        }
      }
    }

    if (!this.loot.grabbed) {
      const dLoot = Math.hypot(this.hand.x - this.loot.x, this.hand.y - this.loot.y);
      if (dLoot < this.hand.radius + this.loot.radius + 4) {
        this.loot.grabbed = true;
        sound.grab();
      }
    } else if (this.loot.y <= 92) {
      this.stop();
      sound.success();
      this.callbacks.onSuccess?.(this.npc);
      return;
    }

    if (this.suspicion >= 100) {
      this.suspicion = 100;
      this._syncUI();
      this.stop();
      sound.alert();
      this.callbacks.onCaught?.(this.npc);
      return;
    }

    this._syncUI();
  }

  _syncUI() {
    this.callbacks.onUIUpdate?.({
      suspicion: Math.min(100, Math.round(this.suspicion)),
      gazeState: this.gazeState,
      grabbed: this.loot.grabbed,
      silkActive: this.silkTimer > 0
    });
  }

  _render() {
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(1, Math.round(rect.width * dpr));
    const ch = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }

    ctx.save();
    // Transparent canvas so live street & passing pedestrians stay visible behind!
    ctx.clearRect(0, 0, cw, ch);

    const scale = Math.min(cw / PW, ch / PH);
    const offsetX = (cw - PW * scale) / 2;
    const offsetY = (ch - PH * scale) / 2;
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Victim's shoulders / coat silhouette behind pocket
    const coatColor = this.npc?.coatColor || '#1e293b';
    ctx.fillStyle = coatColor;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.roundRect(24, 96, PW - 48, PH - 100, 44);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Victim's head turning at top when warning / looking
    ctx.save();
    const headX = this.gazeState === 'calm' ? PW / 2 : this.gazeState === 'warning' ? PW / 2 + 18 : PW / 2 + 30;
    ctx.fillStyle = '#eab696';
    ctx.beginPath();
    ctx.arc(headX, 52, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.npc?.hairColor || '#1e1b18';
    if (this.gazeState === 'calm') {
      ctx.beginPath();
      ctx.arc(headX, 52, 27, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(headX, 46, 27, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = this.gazeState === 'looking' ? '#ef4444' : '#0f172a';
      ctx.beginPath();
      ctx.arc(headX - 8, 54, 3.5, 0, Math.PI * 2);
      ctx.arc(headX + 8, 54, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Extraction Safe Zone top banner
    ctx.fillStyle = 'rgba(16, 185, 129, 0.2)';
    ctx.fillRect(36, 78, PW - 72, 56);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(36, 78, PW - 72, 56);
    ctx.setLineDash([]);

    ctx.fillStyle = '#a7f3d0';
    ctx.font = '700 12px "Space Grotesk", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      this.loot.grabbed ? '⬆️ SACA EL BOTÍN AQUÍ' : '⬇️ DESLIZA TU MANO AL FONDO DEL BOLSILLO',
      PW / 2,
      110
    );

    // Cutaway X-Ray Pocket Interior
    ctx.fillStyle = 'rgba(12, 17, 29, 0.92)';
    ctx.beginPath();
    ctx.roundRect(42, this.zipperY, PW - 84, PH - this.zipperY - 26, 36);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Zipper / Pocket mouth bars
    const leftEnd = PW / 2 - this.zipperHalfGap;
    const rightStart = PW / 2 + this.zipperHalfGap;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(46, this.zipperY);
    ctx.lineTo(leftEnd, this.zipperY);
    ctx.moveTo(rightStart, this.zipperY);
    ctx.lineTo(PW - 46, this.zipperY);
    ctx.stroke();

    ctx.fillStyle = '#e5b842';
    ctx.fillRect(leftEnd - 8, this.zipperY - 6, 8, 12);
    ctx.fillRect(rightStart, this.zipperY - 6, 8, 12);

    // Obstacles
    for (const obs of this.obstacles) {
      ctx.save();
      ctx.fillStyle = obs.cooldown > 0 ? 'rgba(239, 68, 68, 0.35)' : 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, obs.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.font = '22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.icon, obs.x, obs.y + 1);
      ctx.restore();
    }

    // Target Loot
    ctx.save();
    ctx.fillStyle = this.loot.grabbed ? 'rgba(46, 196, 182, 0.28)' : 'rgba(229, 184, 66, 0.24)';
    ctx.beginPath();
    ctx.arc(this.loot.x, this.loot.y, this.loot.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = this.loot.grabbed ? '#2ec4b6' : '#e5b842';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.font = '26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.loot.item.icon, this.loot.x, this.loot.y + 1);
    ctx.restore();

    // Left foreground thief hand holding pocket flap steady
    this._drawForearmHand(ctx, 42, PH + 20, leftEnd - 14, this.zipperY + 8, false, false);

    // Right foreground thief arm + gloved hand reaching directly inside pocket!
    this._drawForearmHand(ctx, PW - 45, PH + 35, this.hand.x, this.hand.y, true, this.loot.grabbed);

    ctx.restore();
  }

  _drawForearmHand(ctx, shoulderX, shoulderY, hx, hy, isActiveRight, gripped) {
    ctx.save();

    // Arm / coat sleeve connecting foreground bottom corner to the hand
    const ang = Math.atan2(hy - shoulderY, hx - shoulderX);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = isActiveRight ? 26 : 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(hx - Math.cos(ang) * 20, hy - Math.sin(ang) * 20);
    ctx.stroke();

    // Gold cuff accent near wrist
    ctx.strokeStyle = '#e5b842';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hx - Math.cos(ang) * 26 - Math.sin(ang) * 10, hy - Math.sin(ang) * 26 + Math.cos(ang) * 10);
    ctx.lineTo(hx - Math.cos(ang) * 26 + Math.sin(ang) * 10, hy - Math.sin(ang) * 26 - Math.cos(ang) * 10);
    ctx.stroke();

    // Silk aura if active
    if (isActiveRight && this.silkTimer > 0) {
      ctx.strokeStyle = '#a7f3d0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(hx, hy, this.hand.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Gloved Hand Palm + Fingers
    ctx.translate(hx, hy);
    ctx.rotate(ang + Math.PI / 2);

    ctx.fillStyle = this.gazeState === 'looking' && isActiveRight ? '#fca5a5' : '#e2e8f0';
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-15, -14, 30, 30, 11);
    ctx.fill();
    ctx.stroke();

    if (gripped) {
      // Closed fist gripping item
      ctx.fillStyle = '#cbd5e1';
      for (let i = -10; i <= 10; i += 7) {
        ctx.beginPath();
        ctx.roundRect(i - 3, -18, 6, 12, 3);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // Open nimble fingers reaching
      const offsets = [-12, -4, 4, 12];
      const lengths = [16, 20, 19, 14];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#f1f5f9';
        ctx.beginPath();
        ctx.roundRect(offsets[i] - 3, -14 - lengths[i] + 4, 6, lengths[i], 3);
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}
