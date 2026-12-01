import { NPC_TYPES, LOOT_ITEMS } from './data.js';
import { sound } from './audio.js';

const LANE_MIN_X = -620;
const LANE_MAX_X = 620;

export class StreetEngine {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;

    this.running = false;
    this.paused = false;
    this.backgroundOnly = false; // True while pocket cutaway is open over the street
    this.rafId = null;
    this.lastTs = 0;
    this.time = 0;

    this.location = null;
    this.upgrades = {};
    this.heat = 0;

    // First-person camera / player position along sidewalk
    this.camX = 0;
    this.camZ = 0; // 0 (back) .. 120 (forward into crowd)
    this.walkBob = 0;
    this.aimOffsetX = 0; // -1..1 subtle hand/aim offset from pointer

    this.npcs = [];
    this.police = [];
    this.decoys = [];
    this.passingTrain = { x: -1200, active: false };
    this.activeTarget = null;
    this.pickingNpcId = null;
    this.ambientTimer = 10;
    this.ambientActive = 0;

    // Input state
    this.keys = new Set();
    this.joystick = { active: false, pointerId: null, originX: 0, originY: 0, dx: 0, dy: 0, moved: false };
    this.handAnim = { reach: 0, flick: 0 };

    this._bindEvents();
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      this.keys.add(e.code);
      if (e.code === 'Space' && this.running && !this.paused && !this.backgroundOnly && this.activeTarget?.canPick) {
        e.preventDefault();
        this.triggerPickpocket();
      }
      if (e.code === 'Digit1' && this.running && !this.paused && !this.backgroundOnly) {
        this.callbacks.onUseDecoyRequest?.();
      }
    };
    this._onKeyUp = (e) => this.keys.delete(e.code);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.running || this.paused || this.backgroundOnly) return;
      sound.init();
      this.canvas.setPointerCapture(e.pointerId);
      this.joystick.active = true;
      this.joystick.pointerId = e.pointerId;
      this.joystick.originX = e.clientX;
      this.joystick.originY = e.clientY;
      this.joystick.dx = 0;
      this.joystick.dy = 0;
      this.joystick.moved = false;
      this._updateAimFromClientX(e.clientX);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.running || this.paused || this.backgroundOnly) return;
      this._updateAimFromClientX(e.clientX);
      if (!this.joystick.active || e.pointerId !== this.joystick.pointerId) return;
      const maxR = 56;
      let dx = e.clientX - this.joystick.originX;
      let dy = e.clientY - this.joystick.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > 10) this.joystick.moved = true;
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      this.joystick.dx = dx / maxR;
      this.joystick.dy = dy / maxR;
    });

    const endJoy = (e) => {
      if (e.pointerId === this.joystick.pointerId) {
        const wasTap = !this.joystick.moved;
        this.joystick.active = false;
        this.joystick.pointerId = null;
        this.joystick.dx = 0;
        this.joystick.dy = 0;
        if (wasTap && this.activeTarget?.canPick && this._hitTestTarget(e.clientX, e.clientY)) {
          this.triggerPickpocket();
        }
      }
    };
    this.canvas.addEventListener('pointerup', endJoy);
    this.canvas.addEventListener('pointercancel', endJoy);
  }

  _updateAimFromClientX(clientX) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const norm = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.aimOffsetX = Math.max(-0.85, Math.min(0.85, norm));
  }

  _hitTestTarget(clientX, clientY) {
    if (!this.activeTarget || !this.activeTarget.box) return false;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    const b = this.activeTarget.box;
    return px >= b.x - 24 * dpr && px <= b.x + b.w + 24 * dpr && py >= b.y - 20 * dpr && py <= b.y + b.h + 20 * dpr;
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
    this.camX = 0;
    this.camZ = 20;
    this.decoys = [];
    this.pickingNpcId = null;
    this.backgroundOnly = false;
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
    return NPC_TYPES[pool[Math.floor(Math.random() * pool.length)]];
  }

  _spawnEntities() {
    this.npcs = [];
    this.police = [];
    for (let i = 0; i < this.location.crowdCount; i++) {
      this.npcs.push(this._createNpc(true));
    }
    const extraCop = this.heat >= 70 ? 1 : 0;
    for (let i = 0; i < this.location.policeCount + extraCop; i++) {
      this.police.push(this._createPolice());
    }
  }

  _createNpc(initial = false) {
    const type = this._pickNpcType();
    const itemId = type.lootPool[Math.floor(Math.random() * type.lootPool.length)];
    const item = LOOT_ITEMS[itemId];
    const dir = Math.random() < 0.5 ? 1 : -1;
    const z = 145 + Math.random() * 440;
    // Some NPCs walk away/back-turned near foreground so there are always opportunities
    const modeRoll = Math.random();
    const facing = modeRoll < 0.38 ? 'away' : modeRoll < 0.85 ? (dir > 0 ? 'right' : 'left') : 'toward';
    return {
      id: Math.random().toString(36).slice(2, 9),
      type,
      itemId,
      lootValue: Math.round(item.baseValue * this.location.lootMultiplier),
      x: initial ? (Math.random() - 0.5) * 900 : dir > 0 ? LANE_MIN_X : LANE_MAX_X,
      z,
      dir,
      vx: facing === 'away' || facing === 'toward' ? dir * type.speed * 0.28 : dir * type.speed * 1.15,
      vz: facing === 'away' ? 14 : facing === 'toward' ? -14 : 0,
      facing,
      stride: Math.random() * Math.PI * 2,
      pauseTimer: Math.random() < 0.3 ? 1.5 + Math.random() * 2 : 0,
      glanceTimer: 2.5 + Math.random() * type.turnFreq,
      robbed: false,
      robbedCooldown: 0,
      coatColor: this._randomCoat(type.id),
      hairColor: ['#1e1b18', '#4a3525', '#8c5a2b', '#d4b483', '#9ca3af'][Math.floor(Math.random() * 5)]
    };
  }

  _randomCoat(typeId) {
    const map = {
      tourist: ['#0284c7', '#16a34a', '#ea580c', '#0d9488'],
      hipster: ['#6d28d9', '#334155', '#be185d', '#4338ca'],
      elder: ['#9d174d', '#7c2d12', '#475569', '#831843'],
      exec: ['#1e293b', '#0f172a', '#312e81', '#27272a'],
      vip: ['#18181b', '#451a03', '#3b0764', '#172554']
    };
    const arr = map[typeId] || ['#334155'];
    return arr[Math.floor(Math.random() * arr.length)];
  }

  _createPolice() {
    const dir = Math.random() < 0.5 ? 1 : -1;
    return {
      x: (Math.random() - 0.5) * 800,
      z: 210 + Math.random() * 260,
      dir,
      speed: 78 + this.location.dangerLevel * 8,
      stride: Math.random() * Math.PI * 2,
      lookingAtPlayer: false,
      scanPhase: Math.random() * Math.PI * 2
    };
  }

  throwDecoy() {
    this.handAnim.flick = 1.0;
    const dropX = this.camX + this.aimOffsetX * 120;
    const dropZ = this.camZ + 175;
    this.decoys.push({ x: dropX, z: dropZ, ttl: 4.8, pulse: 0 });
    sound.decoy();
    for (const npc of this.npcs) {
      if (Math.hypot(npc.x - dropX, npc.z - dropZ) < 280) {
        npc.facing = 'away';
        npc.pauseTimer = 3.8;
        npc.glanceTimer = 4.6;
      }
    }
  }

  markTargetRobbed(npcId) {
    this.pickingNpcId = null;
    const npc = this.npcs.find((n) => n.id === npcId);
    if (npc) {
      npc.robbed = true;
      npc.robbedCooldown = 9;
      npc.pauseTimer = 0;
      npc.vx = npc.dir * 120;
    }
  }

  setBackgroundMode(enabled, npcId = null) {
    this.backgroundOnly = enabled;
    this.pickingNpcId = npcId;
    if (!enabled) {
      this.pickingNpcId = null;
      this.paused = false;
    }
  }

  triggerPickpocket() {
    if (!this.activeTarget || !this.activeTarget.canPick) return;
    const npc = this.activeTarget.npc;
    this.pickingNpcId = npc.id;
    this.backgroundOnly = true;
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
    this.backgroundOnly = false;
    this.pickingNpcId = null;
    this.lastTs = performance.now();
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  _update(dt) {
    this.time += dt;
    this._syncCanvasSize();

    if (this.handAnim.flick > 0) this.handAnim.flick = Math.max(0, this.handAnim.flick - dt * 3);

    // Ambient event cycle (also drives passing metro train!)
    if (this.ambientActive > 0) {
      this.ambientActive -= dt;
      if (this.location.id === 'metro') {
        this.passingTrain.active = true;
        this.passingTrain.x += dt * 780;
      }
      if (this.ambientActive <= 0) {
        this.ambientActive = 0;
        this.passingTrain.active = false;
        this.callbacks.onAmbientChange?.(false, this.location);
      }
    } else {
      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientActive = 6.0;
        this.ambientTimer = this.location.ambientInterval;
        this.passingTrain.x = -1100;
        this.callbacks.onAmbientChange?.(true, this.location);
      }
    }

    // Player sidewalk movement (frozen when inside pocket cutaway)
    if (!this.backgroundOnly) {
      let ix = 0;
      let iz = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ix -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ix += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) iz += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) iz -= 1;

      if (this.joystick.active) {
        ix += this.joystick.dx;
        iz -= this.joystick.dy; // Dragging up steps closer into crowd
      }

      const moveSpeed = 230 + (this.upgrades.silent_steps || 0) * 20;
      if (Math.abs(ix) > 0.08 || Math.abs(iz) > 0.08) {
        this.camX = Math.max(-440, Math.min(440, this.camX + ix * moveSpeed * dt));
        this.camZ = Math.max(-20, Math.min(130, this.camZ + iz * 130 * dt));
        this.walkBob += dt * 11;
      } else {
        this.walkBob += dt * 1.8;
      }
    }

    // Update decoys
    this.decoys = this.decoys.filter((d) => {
      d.ttl -= dt;
      d.pulse += dt * 6;
      return d.ttl > 0;
    });

    // Update NPCs
    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      if (npc.id === this.pickingNpcId) {
        // Victim pauses right in front while being pickpocketed
        continue;
      }
      if (npc.robbed) {
        npc.robbedCooldown -= dt;
        if (npc.robbedCooldown <= 0) {
          this.npcs[i] = this._createNpc(false);
          continue;
        }
      }

      if (npc.pauseTimer > 0) {
        npc.pauseTimer -= dt;
      } else {
        npc.x += npc.vx * dt;
        npc.z += npc.vz * dt;
        npc.stride += dt * (Math.abs(npc.vx) * 0.09 + 3);
        if (npc.x < LANE_MIN_X - 40) npc.x = LANE_MAX_X + 30;
        if (npc.x > LANE_MAX_X + 40) npc.x = LANE_MIN_X - 30;
        if (npc.z < 140) npc.vz = Math.abs(npc.vz) || 12;
        if (npc.z > 610) npc.vz = -Math.abs(npc.vz) || -12;
      }

      // Periodic glance / stop
      npc.glanceTimer -= dt;
      if (npc.glanceTimer <= 0 && !npc.robbed) {
        npc.glanceTimer = 3.0 + Math.random() * npc.type.turnFreq;
        if (Math.random() < 0.35) {
          npc.pauseTimer = 2.0 + Math.random() * 1.8;
          npc.facing = Math.random() < 0.65 ? 'away' : npc.dir > 0 ? 'right' : 'left';
        }
      }
    }

    // Update Police patrols
    for (const cop of this.police) {
      cop.x += cop.dir * cop.speed * dt;
      cop.stride += dt * 7;
      cop.scanPhase += dt * 2.1;
      if (cop.x < LANE_MIN_X) cop.dir = 1;
      if (cop.x > LANE_MAX_X) cop.dir = -1;

      const relZ = cop.z - this.camZ;
      const distX = Math.abs(cop.x - this.camX);
      cop.lookingAtPlayer = relZ > 60 && relZ < 310 && distX < 120 && Math.sin(cop.scanPhase) > 0.25;

      if (!this.backgroundOnly && this.heat >= 85 && cop.lookingAtPlayer && relZ < 175 && distX < 70) {
        this.paused = true;
        this.callbacks.onCaught?.('Un agente te reconoció entre la multitud por tu nivel de búsqueda.');
        return;
      }
    }

    if (!this.backgroundOnly) {
      this._evaluateTargets();
    }
  }

  _evaluateTargets() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const focal = Math.min(w, h) * 0.42;
    const aimScreenX = w * 0.5 + this.aimOffsetX * (w * 0.25);

    const maxRelZ = 215 + (this.upgrades.clinical_eye || 0) * 24;
    const pickRelZ = 190;

    let best = null;
    let bestScore = Infinity;

    const watchedByCop = this.police.some((c) => c.lookingAtPlayer);

    for (const npc of this.npcs) {
      if (npc.robbed) continue;
      const relZ = npc.z - this.camZ;
      if (relZ < 75 || relZ > maxRelZ) continue;

      const proj = this._project(npc.x, relZ, w, h, focal);
      const dxScreen = Math.abs(proj.x - aimScreenX);
      if (dxScreen > proj.personW * 1.6 + w * 0.14) continue;

      const score = dxScreen + relZ * 0.5;
      if (score < bestScore) {
        bestScore = score;
        const behind = npc.facing !== 'toward';
        const inReach = relZ <= pickRelZ && dxScreen <= proj.personW * 1.35 + w * 0.11;
        const canPick = inReach && behind && !watchedByCop;

        best = {
          npc,
          dist: Math.round(relZ - 85),
          behind,
          watchedByCop,
          canPick,
          box: {
            x: proj.x - proj.personW * 0.55,
            y: proj.groundY - proj.personH * 0.92,
            w: proj.personW * 1.1,
            h: proj.personH * 0.92
          }
        };
      }
    }

    this.activeTarget = best;
    const targetReach = best?.canPick ? 1 : best ? 0.45 : 0;
    this.handAnim.reach += (targetReach - this.handAnim.reach) * 0.2;
    this.callbacks.onTargetChange?.(best);
  }

  _project(worldX, relZ, w, h, focal) {
    const horizonY = h * 0.36;
    const groundMaxY = h * 0.92;
    const safeZ = Math.max(70, relZ);
    const x = w * 0.5 + (worldX - this.camX) * (focal / safeZ) * 1.25;
    const depthRatio = Math.min(1.25, 105 / safeZ);
    const groundY = horizonY + (groundMaxY - horizonY) * depthRatio;
    const personH = Math.min(h * 0.72, h * 0.58 * (135 / safeZ));
    const personW = personH * 0.36;
    return { x, groundY, personH, personW, depthRatio };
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
    const focal = Math.min(w, h) * 0.42;
    const horizonY = h * 0.36;

    ctx.save();
    this._drawEnvironment(ctx, w, h, horizonY, dpr);

    // Draw decoys on sidewalk
    for (const d of this.decoys) {
      const relZ = d.z - this.camZ;
      if (relZ < 65) continue;
      const p = this._project(d.x, relZ, w, h, focal);
      ctx.save();
      ctx.strokeStyle = 'rgba(229, 184, 66, 0.75)';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.ellipse(p.x, p.groundY, (16 + Math.sin(d.pulse) * 6) * dpr, 6 * dpr, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = `${Math.max(12, Math.round(18 * p.depthRatio))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('🪙', p.x, p.groundY - 4 * dpr);
      ctx.restore();
    }

    // Collect and depth-sort pedestrians + police (far -> near)
    const renderList = [];
    for (const npc of this.npcs) {
      const relZ = npc.z - this.camZ;
      if (relZ > 65 && relZ < 760) {
        renderList.push({ kind: 'npc', relZ, data: npc });
      }
    }
    for (const cop of this.police) {
      const relZ = cop.z - this.camZ;
      if (relZ > 65 && relZ < 760) {
        renderList.push({ kind: 'cop', relZ, data: cop });
      }
    }
    renderList.sort((a, b) => b.relZ - a.relZ);

    for (const item of renderList) {
      const proj = this._project(item.data.x, item.relZ, w, h, focal);
      if (item.kind === 'cop') {
        this._drawPolicePerson(ctx, item.data, proj, dpr);
      } else {
        const isTargeted = this.activeTarget && this.activeTarget.npc.id === item.data.id;
        this._drawPedestrian(ctx, item.data, proj, isTargeted, dpr);
      }
    }

    // Foreground First-Person Hands (hidden during pocket cutaway because pocket.js renders active hands)
    if (!this.backgroundOnly) {
      this._drawForegroundHands(ctx, w, h, dpr);
    }

    // Floating touch joystick indicator
    if (this.joystick.active && this.joystick.moved) {
      const rect = this.canvas.getBoundingClientRect();
      const ox = (this.joystick.originX - rect.left) * dpr;
      const oy = (this.joystick.originY - rect.top) * dpr;
      const kx = ox + this.joystick.dx * 56 * dpr;
      const ky = oy + this.joystick.dy * 56 * dpr;

      ctx.save();
      ctx.strokeStyle = 'rgba(229, 184, 66, 0.45)';
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      ctx.arc(ox, oy, 56 * dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(229, 184, 66, 0.72)';
      ctx.beginPath();
      ctx.arc(kx, ky, 18 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawEnvironment(ctx, w, h, horizonY, dpr) {
    const loc = this.location;
    const theme = loc.theme;

    // Sky / Ceiling gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    if (loc.id === 'metro') {
      skyGrad.addColorStop(0, '#0a0f18');
      skyGrad.addColorStop(1, '#1a2333');
    } else if (loc.id === 'rastro') {
      skyGrad.addColorStop(0, '#1e293b');
      skyGrad.addColorStop(1, '#451a03');
    } else if (loc.id === 'opera') {
      skyGrad.addColorStop(0, '#180914');
      skyGrad.addColorStop(1, '#3b1029');
    } else {
      skyGrad.addColorStop(0, '#09111e');
      skyGrad.addColorStop(1, '#1e324a');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, horizonY);

    // Architectural backdrop buildings / arches / stalls parallaxing with camX
    const parallax = -this.camX * 0.28;
    const bCount = 9;
    const segW = w / 5;
    for (let i = -2; i < bCount; i++) {
      const bx = i * segW + (parallax % segW);
      const bh = h * (0.18 + ((i * 37) % 12) * 0.012);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(15, 23, 42, 0.85)' : 'rgba(24, 34, 54, 0.85)';
      ctx.fillRect(bx, horizonY - bh, segW - 6 * dpr, bh);

      // Lit shop windows / market awnings / opera arches
      if (loc.id === 'rastro') {
        ctx.fillStyle = i % 2 === 0 ? '#b91c1c' : '#d97706';
        ctx.fillRect(bx + 4 * dpr, horizonY - 46 * dpr, segW - 14 * dpr, 16 * dpr);
      } else {
        ctx.fillStyle = theme.accent;
        ctx.globalAlpha = 0.22;
        ctx.fillRect(bx + 14 * dpr, horizonY - bh + 18 * dpr, segW - 34 * dpr, bh * 0.42);
        ctx.globalAlpha = 1;
      }

      // Streetlamp / Metro pillar
      ctx.fillStyle = '#334155';
      ctx.fillRect(bx + segW * 0.48, horizonY - h * 0.28, 4 * dpr, h * 0.28);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.75)';
      ctx.beginPath();
      ctx.arc(bx + segW * 0.48 + 2 * dpr, horizonY - h * 0.28, 6 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Passing metro train silhouette in Metro level
    if (loc.id === 'metro' && this.passingTrain.active) {
      ctx.save();
      ctx.fillStyle = '#0ea5e9';
      ctx.fillRect(this.passingTrain.x * dpr, horizonY - 58 * dpr, 460 * dpr, 56 * dpr);
      ctx.fillStyle = '#bae6fd';
      for (let k = 0; k < 6; k++) {
        ctx.fillRect((this.passingTrain.x + 25 + k * 72) * dpr, horizonY - 44 * dpr, 48 * dpr, 24 * dpr);
      }
      ctx.restore();
    }

    // Perspective Sidewalk / Floor
    const floorGrad = ctx.createLinearGradient(0, horizonY, 0, h);
    floorGrad.addColorStop(0, theme.tile);
    floorGrad.addColorStop(1, theme.floor);
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    // Perspective pavement grid lines converging to vanishing point
    const vpX = w * 0.5 - this.camX * 0.15;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1.5 * dpr;
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(vpX + i * 24 * dpr, horizonY);
      ctx.lineTo(w * 0.5 + (i * 190 - this.camX * 0.9) * dpr, h);
      ctx.stroke();
    }
    // Horizontal depth bands
    for (let r = 1; r <= 7; r++) {
      const t = Math.pow(r / 7, 1.8);
      const y = horizonY + (h - horizonY) * t;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Safety yellow line in Metro or curb stripe
    ctx.strokeStyle = theme.stripe;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 4 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 12 * dpr);
    ctx.lineTo(w, horizonY + 12 * dpr);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  _drawPedestrian(ctx, npc, proj, isTargeted, dpr) {
    const { x, groundY, personH, personW } = proj;
    const strideSin = npc.pauseTimer > 0 ? 0 : Math.sin(npc.stride);
    const bob = Math.abs(strideSin) * personH * 0.025;
    const yBase = groundY - bob;

    ctx.save();
    ctx.globalAlpha = npc.robbed ? 0.45 : 1;

    // Ground shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.beginPath();
    ctx.ellipse(x, groundY + 2 * dpr, personW * 0.55, personW * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Target highlight halo around pocket/bag
    if (isTargeted) {
      ctx.save();
      ctx.strokeStyle = this.activeTarget.canPick ? '#e5b842' : '#2ec4b6';
      ctx.lineWidth = 3 * dpr;
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.roundRect(x - personW * 0.62, yBase - personH * 0.96, personW * 1.24, personH * 0.96, 12 * dpr);
      ctx.stroke();
      ctx.restore();
    }

    // Legs
    const legW = personW * 0.22;
    const legH = personH * 0.38;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - personW * 0.28, yBase - legH + strideSin * 6 * dpr, legW, legH);
    ctx.fillRect(x + personW * 0.06, yBase - legH - strideSin * 6 * dpr, legW, legH);

    // Torso / Coat
    const torsoH = personH * 0.38;
    const torsoY = yBase - legH - torsoH + personH * 0.03;
    ctx.fillStyle = npc.coatColor;
    ctx.beginPath();
    ctx.roundRect(x - personW * 0.42, torsoY, personW * 0.84, torsoH, 8 * dpr);
    ctx.fill();

    // Swinging arms
    ctx.fillStyle = npc.coatColor;
    ctx.fillRect(x - personW * 0.55, torsoY + 4 * dpr - strideSin * 5 * dpr, personW * 0.16, torsoH * 0.78);
    ctx.fillRect(x + personW * 0.39, torsoY + 4 * dpr + strideSin * 5 * dpr, personW * 0.16, torsoH * 0.78);

    // Head
    const headR = personW * 0.28;
    const headY = torsoY - headR * 0.9;
    ctx.fillStyle = '#eab696';
    ctx.beginPath();
    ctx.arc(x, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    // Hair / Hat depending on facing
    ctx.fillStyle = npc.hairColor;
    if (npc.facing === 'away') {
      // Back of head covered with hair
      ctx.beginPath();
      ctx.arc(x, headY, headR * 1.03, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(x, headY - headR * 0.2, headR * 1.02, Math.PI, Math.PI * 2);
      ctx.fill();
    }

    // Face eyes if facing toward camera
    if (npc.facing === 'toward') {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(x - headR * 0.32, headY, 2.2 * dpr, 0, Math.PI * 2);
      ctx.arc(x + headR * 0.32, headY, 2.2 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Accessories (backpack / handbag / briefcase / pocket glint)
    if (npc.type.id === 'tourist') {
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.roundRect(x - personW * 0.32, torsoY + torsoH * 0.14, personW * 0.64, torsoH * 0.62, 6 * dpr);
      ctx.fill();
    } else if (npc.type.id === 'elder') {
      ctx.fillStyle = '#be185d';
      ctx.beginPath();
      ctx.roundRect(x + personW * 0.25, torsoY + torsoH * 0.45, personW * 0.34, torsoH * 0.42, 5 * dpr);
      ctx.fill();
    } else if (npc.type.id === 'exec' || npc.type.id === 'vip') {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(x + personW * 0.35, torsoY + torsoH * 0.65, personW * 0.36, torsoH * 0.32);
    } else if (npc.type.id === 'hipster') {
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 3 * dpr;
      ctx.beginPath();
      ctx.arc(x, headY, headR * 1.1, Math.PI, Math.PI * 2);
      ctx.stroke();
    }

    // Subtle pocket target glint when reachable
    if (isTargeted && this.activeTarget.canPick) {
      const pulse = 0.65 + 0.35 * Math.sin(this.time * 8);
      ctx.fillStyle = `rgba(229, 184, 66, ${pulse})`;
      ctx.beginPath();
      ctx.arc(x + personW * 0.16, torsoY + torsoH * 0.62, 7 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawPolicePerson(ctx, cop, proj, dpr) {
    const { x, groundY, personH, personW } = proj;
    const strideSin = Math.sin(cop.stride);
    const yBase = groundY - Math.abs(strideSin) * personH * 0.02;

    ctx.save();
    // Warning cone when looking toward player
    if (cop.lookingAtPlayer) {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
      ctx.beginPath();
      ctx.moveTo(x, yBase - personH * 0.8);
      ctx.lineTo(x - personW * 2.2, groundY + 40 * dpr);
      ctx.lineTo(x + personW * 2.2, groundY + 40 * dpr);
      ctx.closePath();
      ctx.fill();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(x, groundY + 2 * dpr, personW * 0.58, personW * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs + Uniform
    const legH = personH * 0.38;
    const torsoH = personH * 0.38;
    const torsoY = yBase - legH - torsoH;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - personW * 0.28, yBase - legH + strideSin * 6 * dpr, personW * 0.22, legH);
    ctx.fillRect(x + personW * 0.06, yBase - legH - strideSin * 6 * dpr, personW * 0.22, legH);

    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    ctx.roundRect(x - personW * 0.44, torsoY, personW * 0.88, torsoH, 8 * dpr);
    ctx.fill();
    // Reflective stripe
    ctx.fillStyle = '#fde047';
    ctx.fillRect(x - personW * 0.42, torsoY + torsoH * 0.35, personW * 0.84, torsoH * 0.16);

    // Head + Police Cap
    const headR = personW * 0.28;
    const headY = torsoY - headR * 0.9;
    ctx.fillStyle = '#eab696';
    ctx.beginPath();
    ctx.arc(x, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(x - headR * 1.1, headY - headR * 1.1, headR * 2.2, headR * 0.75);

    if (cop.lookingAtPlayer) {
      ctx.font = `700 ${Math.max(13, Math.round(personW * 0.55))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ef4444';
      ctx.fillText('👁️ VIGILA', x, headY - headR * 1.5);
    }

    ctx.restore();
  }

  _drawForegroundHands(ctx, w, h, dpr) {
    const bobY = Math.sin(this.walkBob) * 6 * dpr;
    const reachUp = this.handAnim.reach * h * 0.08;
    const aimPx = this.aimOffsetX * w * 0.07;

    // Left Hand (bottom-left foreground, steadying stance)
    this._drawGlovedHand(
      ctx,
      w * 0.22 + aimPx * 0.5,
      h * 0.93 + bobY - reachUp * 0.6,
      -0.25,
      dpr,
      false
    );

    // Right Hand (bottom-right foreground, ready to pickpocket / flick decoy)
    const flickY = this.handAnim.flick * 40 * dpr;
    this._drawGlovedHand(
      ctx,
      w * 0.78 + aimPx,
      h * 0.91 - bobY - reachUp - flickY,
      0.22 - this.handAnim.reach * 0.15,
      dpr,
      true
    );
  }

  _drawGlovedHand(ctx, hx, hy, angle, dpr, isRight) {
    const scale = Math.min(1.25, Math.max(0.75, this.canvas.width / (480 * dpr))) * dpr;
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.scale(isRight ? -scale : scale, scale);

    // Coat sleeve / cuff
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.roundRect(-28, 12, 56, 110, 12);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();

    // White/silver silk cuff trim
    ctx.fillStyle = '#e5b842';
    ctx.fillRect(-26, 12, 52, 6);

    // Gloved Palm
    ctx.fillStyle = '#d1d5db';
    ctx.beginPath();
    ctx.roundRect(-24, -30, 48, 48, 16);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Fingers reaching upward
    const fingerX = [-18, -7, 4, 15];
    const fingerH = [26, 32, 30, 23];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.roundRect(fingerX[i], -30 - fingerH[i] + 8, 9, fingerH[i], 4.5);
      ctx.fill();
      ctx.stroke();
    }

    // Thumb
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.roundRect(18, -22, 16, 10, 5);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}
