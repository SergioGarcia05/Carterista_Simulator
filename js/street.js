import { NPC_TYPES, LOOT_ITEMS } from './data.js';
import { sound } from './audio.js';

const WORLD_W = 960;
const WORLD_H = 960;

export class StreetEngine {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks; // { onTargetChange, onPickpocket, onCaught, onAmbientChange }

    this.running = false;
    this.paused = false;
    this.rafId = null;
    this.lastTs = 0;

    this.location = null;
    this.upgrades = {};
    this.heat = 0;

    this.player = {
      x: WORLD_W / 2,
      y: WORLD_H / 2,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      radius: 16,
      sprinting: false
    };

    this.npcs = [];
    this.police = [];
    this.decoys = [];
    this.particles = [];
    this.activeTarget = null;
    this.ambientTimer = 10;
    this.ambientActive = 0;

    // Input state
    this.keys = new Set();
    this.joystick = { active: false, pointerId: null, originX: 0, originY: 0, dx: 0, dy: 0 };
    this.cam = { x: WORLD_W / 2, y: WORLD_H / 2 };

    this._bindEvents();
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space' && this.running && !this.paused && this.activeTarget?.canPick) {
        e.preventDefault();
        this.triggerPickpocket();
      }
      if (e.code === 'Digit1' && this.running && !this.paused) {
        this.callbacks.onUseDecoyRequest?.();
      }
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.running || this.paused) return;
      sound.init();
      this.canvas.setPointerCapture(e.pointerId);
      this.joystick.active = true;
      this.joystick.pointerId = e.pointerId;
      this.joystick.originX = e.clientX;
      this.joystick.originY = e.clientY;
      this.joystick.dx = 0;
      this.joystick.dy = 0;
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.joystick.active || e.pointerId !== this.joystick.pointerId) return;
      const maxR = 54;
      let dx = e.clientX - this.joystick.originX;
      let dy = e.clientY - this.joystick.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      this.joystick.dx = dx / maxR;
      this.joystick.dy = dy / maxR;
    });

    const endJoy = (e) => {
      if (e.pointerId === this.joystick.pointerId) {
        this.joystick.active = false;
        this.joystick.pointerId = null;
        this.joystick.dx = 0;
        this.joystick.dy = 0;
      }
    };
    this.canvas.addEventListener('pointerup', endJoy);
    this.canvas.addEventListener('pointercancel', endJoy);
  }

  destroy() {
    this.stop();
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  configure(location, state) {
    this.location = location;
    this.upgrades = state.upgrades;
    this.heat = state.heat;
    this.ambientTimer = location.ambientInterval;
    this.ambientActive = 0;
    this.decoys = [];
    this.particles = [];
    this.player.x = WORLD_W / 2;
    this.player.y = WORLD_H / 2;
    this._spawnEntities();
    this.callbacks.onAmbientChange?.(false, location);
  }

  updatePlayerStats(state) {
    this.upgrades = state.upgrades;
    this.heat = state.heat;
  }

  _pickNpcType() {
    const lvl = this.location.dangerLevel;
    const pool = ['tourist', 'hipster'];
    if (lvl >= 1) pool.push('elder');
    if (lvl >= 2) pool.push('elder', 'exec');
    if (lvl >= 3) pool.push('exec', 'vip');
    if (lvl >= 4) pool.push('vip', 'exec');
    const key = pool[Math.floor(Math.random() * pool.length)];
    return NPC_TYPES[key];
  }

  _spawnEntities() {
    this.npcs = [];
    this.police = [];
    for (let i = 0; i < this.location.crowdCount; i++) {
      this.npcs.push(this._createNpc());
    }
    const extraCop = this.heat >= 70 ? 1 : 0;
    for (let i = 0; i < this.location.policeCount + extraCop; i++) {
      this.police.push(this._createPolice());
    }
  }

  _createNpc() {
    const type = this._pickNpcType();
    const itemId = type.lootPool[Math.floor(Math.random() * type.lootPool.length)];
    const item = LOOT_ITEMS[itemId];
    const x = 90 + Math.random() * (WORLD_W - 180);
    const y = 90 + Math.random() * (WORLD_H - 180);
    return {
      id: Math.random().toString(36).slice(2, 9),
      type,
      itemId,
      lootValue: Math.round(item.baseValue * this.location.lootMultiplier),
      x,
      y,
      angle: Math.random() * Math.PI * 2,
      targetX: 90 + Math.random() * (WORLD_W - 180),
      targetY: 90 + Math.random() * (WORLD_H - 180),
      pauseTimer: Math.random() * 2,
      turnTimer: 2 + Math.random() * type.turnFreq,
      robbed: false,
      robbedCooldown: 0,
      alertLevel: 0
    };
  }

  _createPolice() {
    return {
      x: 100 + Math.random() * (WORLD_W - 200),
      y: 100 + Math.random() * (WORLD_H - 200),
      angle: Math.random() * Math.PI * 2,
      targetX: 100 + Math.random() * (WORLD_W - 200),
      targetY: 100 + Math.random() * (WORLD_H - 200),
      speed: 62 + this.location.dangerLevel * 6,
      visionRange: 175,
      visionAngle: 0.95,
      pauseTimer: 0
    };
  }

  throwDecoy() {
    const dist = 85;
    const cx = Math.max(60, Math.min(WORLD_W - 60, this.player.x + Math.cos(this.player.angle) * dist));
    const cy = Math.max(60, Math.min(WORLD_H - 60, this.player.y + Math.sin(this.player.angle) * dist));
    this.decoys.push({ x: cx, y: cy, ttl: 4.5, pulse: 0 });
    sound.decoy();
    for (const npc of this.npcs) {
      if (Math.hypot(npc.x - cx, npc.y - cy) < 230) {
        npc.targetX = cx + (Math.random() - 0.5) * 30;
        npc.targetY = cy + (Math.random() - 0.5) * 30;
        npc.pauseTimer = 0;
        npc.turnTimer = 4.5;
      }
    }
  }

  markTargetRobbed(npcId) {
    const npc = this.npcs.find((n) => n.id === npcId);
    if (npc) {
      npc.robbed = true;
      npc.robbedCooldown = 14;
      npc.targetX = Math.random() < 0.5 ? 60 : WORLD_W - 60;
    }
  }

  triggerPickpocket() {
    if (!this.activeTarget || !this.activeTarget.canPick) return;
    const npc = this.activeTarget.npc;
    this.paused = true;
    this.joystick.active = false;
    this.keys.clear();
    this.callbacks.onPickpocket?.(npc, this.ambientActive > 0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.lastTs = performance.now();
    const loop = (ts) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      if (!this.paused) {
        this._update(dt);
      }
      this._render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  pause() {
    this.paused = true;
    this.joystick.active = false;
    this.keys.clear();
  }

  resume() {
    this.paused = false;
    this.lastTs = performance.now();
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  _update(dt) {
    // Resize canvas cleanly if needed
    this._syncCanvasSize();

    // Ambient event cycle
    if (this.ambientActive > 0) {
      this.ambientActive -= dt;
      if (this.ambientActive <= 0) {
        this.ambientActive = 0;
        this.callbacks.onAmbientChange?.(false, this.location);
      }
    } else {
      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientActive = 6.0;
        this.ambientTimer = this.location.ambientInterval;
        this.callbacks.onAmbientChange?.(true, this.location);
      }
    }

    // Player movement
    let ix = 0;
    let iy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;

    if (this.joystick.active) {
      ix += this.joystick.dx;
      iy += this.joystick.dy;
    }

    const mag = Math.hypot(ix, iy);
    if (mag > 0.08) {
      const normX = ix / Math.max(1, mag);
      const normY = iy / Math.max(1, mag);
      const baseSpeed = 148 + (this.upgrades.silent_steps || 0) * 14;
      const sprintMult = (this.keys.has('ShiftLeft') || this.keys.has('KeyR')) ? 1.35 : 1;
      this.player.sprinting = sprintMult > 1;
      const speed = baseSpeed * Math.min(1, mag) * sprintMult;
      this.player.x = Math.max(36, Math.min(WORLD_W - 36, this.player.x + normX * speed * dt));
      this.player.y = Math.max(36, Math.min(WORLD_H - 36, this.player.y + normY * speed * dt));
      this.player.angle = Math.atan2(normY, normX);
    } else {
      this.player.sprinting = false;
    }

    // Smooth camera follow
    this.cam.x += (this.player.x - this.cam.x) * Math.min(1, dt * 8);
    this.cam.y += (this.player.y - this.cam.y) * Math.min(1, dt * 8);

    // Update decoys
    this.decoys = this.decoys.filter((d) => {
      d.ttl -= dt;
      d.pulse += dt * 5;
      return d.ttl > 0;
    });

    // Update NPCs
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.robbed) {
        npc.robbedCooldown -= dt;
        if (npc.robbedCooldown <= 0) {
          this.npcs[i] = this._createNpc();
          continue;
        }
      }

      if (npc.pauseTimer > 0) {
        npc.pauseTimer -= dt;
        npc.turnTimer -= dt;
        if (npc.turnTimer <= 0) {
          npc.angle += (Math.random() - 0.5) * 2.2;
          npc.turnTimer = 2 + Math.random() * npc.type.turnFreq;
        }
      } else {
        const dx = npc.targetX - npc.x;
        const dy = npc.targetY - npc.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 16) {
          npc.pauseTimer = 1.2 + Math.random() * 2.4;
          npc.targetX = 80 + Math.random() * (WORLD_W - 160);
          npc.targetY = 80 + Math.random() * (WORLD_H - 160);
        } else {
          const desiredAngle = Math.atan2(dy, dx);
          npc.angle = this._lerpAngle(npc.angle, desiredAngle, dt * 5);
          npc.x += Math.cos(npc.angle) * npc.type.speed * dt;
          npc.y += Math.sin(npc.angle) * npc.type.speed * dt;
        }
      }
    }

    // Update Police
    for (const cop of this.police) {
      if (cop.pauseTimer > 0) {
        cop.pauseTimer -= dt;
        cop.angle += dt * 0.9;
      } else {
        const dx = cop.targetX - cop.x;
        const dy = cop.targetY - cop.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 18) {
          cop.pauseTimer = 1.5 + Math.random() * 1.5;
          cop.targetX = 90 + Math.random() * (WORLD_W - 180);
          cop.targetY = 90 + Math.random() * (WORLD_H - 180);
        } else {
          const desiredAngle = Math.atan2(dy, dx);
          cop.angle = this._lerpAngle(cop.angle, desiredAngle, dt * 4);
          cop.x += Math.cos(cop.angle) * cop.speed * dt;
          cop.y += Math.sin(cop.angle) * cop.speed * dt;
        }
      }

      // High-heat police suspicion if player runs right into their vision cone
      if (this.heat >= 55) {
        const distP = Math.hypot(this.player.x - cop.x, this.player.y - cop.y);
        if (distP < 90 && this._inVisionCone(cop, this.player.x, this.player.y, 90, cop.visionAngle)) {
          // Slight pushback or trigger chase if very high heat & close
          if (this.heat >= 85 && distP < 55) {
            this.paused = true;
            this.callbacks.onCaught?.('Un agente te reconoció por tu alto nivel de búsqueda.');
            return;
          }
        }
      }
    }

    // Detect best pickpocket target
    this._evaluateTargets();
  }

  _evaluateTargets() {
    const scanRange = 135 + (this.upgrades.clinical_eye || 0) * 18;
    const pickRange = 64;
    let best = null;
    let bestDist = Infinity;

    for (const npc of this.npcs) {
      if (npc.robbed) continue;
      const dist = Math.hypot(this.player.x - npc.x, this.player.y - npc.y);
      if (dist < scanRange && dist < bestDist) {
        bestDist = dist;
        const toPlayerX = (this.player.x - npc.x) / (dist || 1);
        const toPlayerY = (this.player.y - npc.y) / (dist || 1);
        const facingX = Math.cos(npc.angle);
        const facingY = Math.sin(npc.angle);
        const dot = toPlayerX * facingX + toPlayerY * facingY;
        const behind = dot < 0.25;

        // Check if any policeman directly watches this spot
        const watchedByCop = this.police.some((cop) =>
          this._inVisionCone(cop, this.player.x, this.player.y, cop.visionRange * 0.8, cop.visionAngle)
        );

        const canPick = dist <= pickRange && behind && !watchedByCop;
        best = { npc, dist, behind, watchedByCop, canPick };
      }
    }

    this.activeTarget = best;
    this.callbacks.onTargetChange?.(best);
  }

  _inVisionCone(observer, tx, ty, range, halfAngle) {
    const dx = tx - observer.x;
    const dy = ty - observer.y;
    const dist = Math.hypot(dx, dy);
    if (dist > range) return false;
    const ang = Math.atan2(dy, dx);
    let diff = ang - observer.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) <= halfAngle * 0.5;
  }

  _lerpAngle(a, b, t) {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * Math.min(1, t);
  }

  _syncCanvasSize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  _render() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const theme = this.location.theme;

    ctx.save();
    ctx.fillStyle = theme.floor;
    ctx.fillRect(0, 0, w, h);

    // Camera transform
    ctx.translate(w / 2, h / 2);
    ctx.scale(dpr, dpr);
    ctx.translate(-this.cam.x, -this.cam.y);

    // Draw floor tiles
    const tileSize = 64;
    ctx.strokeStyle = theme.tile;
    ctx.lineWidth = 2;
    for (let x = 0; x <= WORLD_W; x += tileSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD_H; y += tileSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
      ctx.stroke();
    }

    // Location accent stripe & border
    ctx.strokeStyle = theme.stripe;
    ctx.lineWidth = 4;
    ctx.globalAlpha = 0.25;
    ctx.strokeRect(24, 24, WORLD_W - 48, WORLD_H - 48);
    ctx.globalAlpha = 1;

    // Draw ambient noise wave ring if active
    if (this.ambientActive > 0) {
      ctx.save();
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.2;
      const r = 70 + ((6 - this.ambientActive) * 140) % 240;
      ctx.beginPath();
      ctx.arc(this.player.x, this.player.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw decoys
    for (const d of this.decoys) {
      ctx.save();
      ctx.strokeStyle = '#e5b842';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(d.x, d.y, 16 + Math.sin(d.pulse) * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🪙', d.x, d.y);
      ctx.restore();
    }

    // Draw NPC vision cones & bodies
    for (const npc of this.npcs) {
      if (!npc.robbed) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
        ctx.beginPath();
        ctx.moveTo(npc.x, npc.y);
        ctx.arc(
          npc.x,
          npc.y,
          npc.type.visionRange,
          npc.angle - npc.type.visionAngle * 0.5,
          npc.angle + npc.type.visionAngle * 0.5
        );
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Target highlight ring
      if (this.activeTarget && this.activeTarget.npc.id === npc.id) {
        ctx.save();
        ctx.strokeStyle = this.activeTarget.canPick ? '#e5b842' : '#2ec4b6';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(npc.x, npc.y, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Draw safe back-arc indicator
        ctx.save();
        ctx.strokeStyle = 'rgba(229, 184, 66, 0.35)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(npc.x, npc.y, 34, npc.angle + Math.PI - 0.9, npc.angle + Math.PI + 0.9);
        ctx.stroke();
        ctx.restore();
      }

      // NPC Circle
      ctx.save();
      ctx.globalAlpha = npc.robbed ? 0.38 : 1;
      ctx.fillStyle = npc.type.color;
      ctx.beginPath();
      ctx.arc(npc.x, npc.y, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0e14';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Facing dot
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(npc.x + Math.cos(npc.angle) * 12, npc.y + Math.sin(npc.angle) * 12, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(npc.type.avatar, npc.x, npc.y + 1);
      ctx.restore();
    }

    // Draw Police
    for (const cop of this.police) {
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
      ctx.beginPath();
      ctx.moveTo(cop.x, cop.y);
      ctx.arc(
        cop.x,
        cop.y,
        cop.visionRange,
        cop.angle - cop.visionAngle * 0.5,
        cop.angle + cop.visionAngle * 0.5
      );
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.arc(cop.x, cop.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.font = '17px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👮', cop.x, cop.y + 1);
      ctx.restore();
    }

    // Draw Player ("Sombra")
    ctx.save();
    ctx.fillStyle = 'rgba(46, 196, 182, 0.16)';
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, this.player.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2ec4b6';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Direction indicator
    ctx.fillStyle = '#e5b842';
    ctx.beginPath();
    ctx.arc(
      this.player.x + Math.cos(this.player.angle) * 12,
      this.player.y + Math.sin(this.player.angle) * 12,
      4,
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.font = '15px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🥷', this.player.x, this.player.y + 1);
    ctx.restore();

    ctx.restore();

    // Draw floating touch joystick in screen coordinates
    if (this.joystick.active) {
      const rect = this.canvas.getBoundingClientRect();
      const ox = (this.joystick.originX - rect.left) * dpr;
      const oy = (this.joystick.originY - rect.top) * dpr;
      const kx = ox + this.joystick.dx * 54 * dpr;
      const ky = oy + this.joystick.dy * 54 * dpr;

      ctx.save();
      ctx.strokeStyle = 'rgba(229, 184, 66, 0.45)';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(ox, oy, 54 * dpr, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(229, 184, 66, 0.75)';
      ctx.beginPath();
      ctx.arc(kx, ky, 20 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
