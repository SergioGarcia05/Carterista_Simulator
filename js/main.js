import { LOCATIONS, UPGRADES, GADGETS, ACHIEVEMENTS, LOOT_ITEMS } from './data.js';
import {
  loadState,
  saveState,
  createInitialState,
  getBagCapacity,
  getUpgradeCost,
  buyUpgrade,
  buyGadget,
  unlockLocation,
  addLootToBag,
  getFenceSellValue,
  sellAllBag,
  sellOneFromBag,
  layLow,
  applyBustedPenalty,
  checkNewAchievements
} from './state.js';
import { sound } from './audio.js';
import { StreetEngine } from './street.js';
import { PocketMinigame } from './pocket.js';

const state = loadState();
sound.setMuted(state.muted);

// DOM References
const el = {
  splash: document.getElementById('splash-screen'),
  btnStart: document.getElementById('btn-start-game'),
  btnInstallPwa: document.getElementById('btn-install-pwa'),
  hudLocation: document.getElementById('hud-location-name'),
  hudCash: document.getElementById('hud-cash'),
  hudBag: document.getElementById('hud-bag-count'),
  hudHeatFill: document.getElementById('hud-heat-fill'),
  hudHeatPct: document.getElementById('hud-heat-pct'),
  btnSound: document.getElementById('btn-sound'),
  btnHelp: document.getElementById('btn-help'),
  btnMenu: document.getElementById('btn-menu'),
  viewStreet: document.getElementById('view-street'),
  viewPocket: document.getElementById('view-pocket'),
  viewChase: document.getElementById('view-chase'),
  streetCanvas: document.getElementById('street-canvas'),
  pocketCanvas: document.getElementById('pocket-canvas'),
  eventBanner: document.getElementById('street-event-banner'),
  eventIcon: document.getElementById('street-event-icon'),
  eventText: document.getElementById('street-event-text'),
  targetCard: document.getElementById('target-card'),
  targetAvatar: document.getElementById('target-avatar'),
  targetName: document.getElementById('target-name'),
  targetSub: document.getElementById('target-sub'),
  targetBadge: document.getElementById('target-loot-badge'),
  targetTip: document.getElementById('target-tip'),
  btnPickpocket: document.getElementById('btn-pickpocket'),
  btnDistractStreet: document.getElementById('btn-distract-street'),
  streetDecoysCount: document.getElementById('street-decoys-count'),
  gazeIndicator: document.getElementById('gaze-indicator'),
  gazeIcon: document.getElementById('gaze-icon'),
  gazeLabel: document.getElementById('gaze-label'),
  gazeSub: document.getElementById('gaze-sub'),
  suspicionPct: document.getElementById('suspicion-pct'),
  suspicionFill: document.getElementById('suspicion-fill'),
  freezeOverlay: document.getElementById('pocket-freeze-overlay'),
  btnAbortPocket: document.getElementById('btn-abort-pocket'),
  gadgetDecoy: document.getElementById('gadget-decoy'),
  gadgetBlade: document.getElementById('gadget-blade'),
  gadgetSilk: document.getElementById('gadget-silk'),
  gDecoyCount: document.getElementById('g-decoy-count'),
  gBladeCount: document.getElementById('g-blade-count'),
  gSilkCount: document.getElementById('g-silk-count'),
  chaseFill: document.getElementById('chase-fill'),
  chaseTimer: document.getElementById('chase-timer'),
  chasePrompt: document.getElementById('chase-prompt'),
  chaseDesc: document.getElementById('chase-desc'),
  chasePad: document.getElementById('chase-pad'),
  navTabs: document.querySelectorAll('.nav-tab'),
  navBagDot: document.getElementById('nav-bag-dot'),
  modalBackdrop: document.getElementById('modal-backdrop'),
  modalTitle: document.getElementById('modal-title'),
  modalBody: document.getElementById('modal-body'),
  modalClose: document.getElementById('modal-close'),
  toastContainer: document.getElementById('toast-container')
};

let deferredInstallPrompt = null;
let activeModal = null;
let chaseState = null;

function currentLocation() {
  return LOCATIONS.find((l) => l.id === state.currentLocationId) || LOCATIONS[0];
}

function toast(msg, type = 'normal') {
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  node.textContent = msg;
  el.toastContainer.appendChild(node);
  setTimeout(() => node.remove(), 2900);
}

function syncHUD() {
  const loc = currentLocation();
  const cap = getBagCapacity(state);
  el.hudLocation.textContent = loc.name;
  el.hudCash.textContent = state.cash.toLocaleString('es-ES');
  el.hudBag.textContent = `${state.bag.length}/${cap}`;
  el.hudHeatFill.style.width = `${state.heat}%`;
  el.hudHeatPct.textContent = `${state.heat}%`;
  el.btnSound.textContent = state.muted ? '🔇' : '🔊';

  el.streetDecoysCount.textContent = state.gadgets.decoys;
  el.btnDistractStreet.disabled = state.gadgets.decoys <= 0;

  el.gDecoyCount.textContent = state.gadgets.decoys;
  el.gBladeCount.textContent = state.gadgets.blades;
  el.gSilkCount.textContent = state.gadgets.silks;
  el.gadgetDecoy.disabled = state.gadgets.decoys <= 0;
  el.gadgetBlade.disabled = state.gadgets.blades <= 0;
  el.gadgetSilk.disabled = state.gadgets.silks <= 0;

  if (state.bag.length > 0) {
    el.navBagDot.textContent = state.bag.length;
    el.navBagDot.classList.remove('hidden');
  } else {
    el.navBagDot.classList.add('hidden');
  }

  const unlocked = checkNewAchievements(state);
  for (const ach of unlocked) {
    toast(`🏆 Logro desbloqueado: ${ach.name}`, 'gold');
  }
  saveState(state);
}

function setActiveView(viewName) {
  const showStreet = viewName === 'street' || viewName === 'pocket';
  el.viewStreet.classList.toggle('active', showStreet);
  el.viewStreet.classList.toggle('in-pocket', viewName === 'pocket');
  el.viewPocket.classList.toggle('active', viewName === 'pocket');
  el.viewChase.classList.toggle('active', viewName === 'chase');
}

// Engines
const street = new StreetEngine(el.streetCanvas, {
  onTargetChange(target) {
    if (!target) {
      el.targetCard.classList.add('hidden');
      el.btnPickpocket.disabled = true;
      el.btnPickpocket.classList.add('disabled');
      return;
    }
    const { npc, behind, watchedByCop, canPick } = target;
    el.targetCard.classList.remove('hidden');
    el.targetAvatar.textContent = npc.type.avatar;
    el.targetName.textContent = npc.type.name;
    el.targetSub.textContent = `${npc.type.pocketStyle} · Dif. ${npc.type.difficulty}x`;

    const eyeLvl = state.upgrades.clinical_eye || 0;
    const item = LOOT_ITEMS[npc.itemId];
    el.targetBadge.textContent = eyeLvl > 0 ? `${item.icon} ~${npc.lootValue} €` : `~${npc.lootValue} €`;

    if (watchedByCop) {
      el.targetTip.textContent = '🚨 ¡Un policía vigila esta zona! Aléjate.';
    } else if (!behind) {
      el.targetTip.textContent = '👀 Te puede ver de frente. Busca a alguien de espaldas.';
    } else if (state.bag.length >= getBagCapacity(state)) {
      el.targetTip.textContent = '🎒 Mochila llena. Pasa por el Perista para vender.';
    } else if (!canPick) {
      el.targetTip.textContent = '👣 Acércate más (arrastra hacia arriba o pulsa W).';
    } else {
      el.targetTip.textContent = '✅ ¡A tiro! Toca a la víctima o pulsa METER MANO.';
    }

    const bagFull = state.bag.length >= getBagCapacity(state);
    const enabled = canPick && !bagFull;
    el.btnPickpocket.disabled = !enabled;
    el.btnPickpocket.classList.toggle('disabled', !enabled);
  },

  onPickpocket(npc, ambientMask) {
    setActiveView('pocket');
    pocket.start(npc, state, ambientMask);
  },

  onCaught(reason) {
    startChase(reason);
  },

  onAmbientChange(active, loc) {
    if (active) {
      el.eventIcon.textContent = loc.ambientEventIcon;
      el.eventText.textContent = loc.ambientEventName;
      el.eventBanner.classList.remove('hidden');
    } else {
      el.eventBanner.classList.add('hidden');
    }
  },

  onUseDecoyRequest() {
    triggerStreetDecoy();
  }
});

const pocket = new PocketMinigame(el.pocketCanvas, {
  onUIUpdate({ suspicion, gazeState, grabbed }) {
    el.suspicionPct.textContent = `${suspicion}%`;
    el.suspicionFill.style.width = `${suspicion}%`;

    el.gazeIndicator.classList.remove('warning', 'danger');
    el.freezeOverlay.classList.add('hidden');

    if (gazeState === 'calm') {
      el.gazeIcon.textContent = '😌';
      el.gazeLabel.textContent = 'Distraído';
      el.gazeSub.textContent = grabbed ? '¡Saca el botín hacia arriba!' : 'Desliza suavemente';
    } else if (gazeState === 'warning') {
      el.gazeIndicator.classList.add('warning');
      el.gazeIcon.textContent = '🤨';
      el.gazeLabel.textContent = '¡Se remueve!';
      el.gazeSub.textContent = 'Frena la mano ahora';
    } else {
      el.gazeIndicator.classList.add('danger');
      el.gazeIcon.textContent = '👁️';
      el.gazeLabel.textContent = '¡ALERTA!';
      el.gazeSub.textContent = '¡NO TE MUEVAS!';
      el.freezeOverlay.classList.remove('hidden');
    }
  },

  onSuccess(npc) {
    const loc = currentLocation();
    const res = addLootToBag(state, npc.itemId, loc.lootMultiplier);
    street.markTargetRobbed(npc.id);
    if (res.ok) {
      toast(`✅ ¡Botín! ${res.entry.icon} ${res.entry.name} (~${res.entry.value} €)`, 'good');
    } else {
      toast(res.reason, 'bad');
    }
    syncHUD();
    street.updatePlayerStats(state);
    setActiveView('street');
    street.resume();
  },

  onCaught(npc) {
    street.markTargetRobbed(npc.id);
    startChase('¡La víctima notó tu mano y gritó "¡AL LADRÓN!"!');
  },

  onAbort() {
    setActiveView('street');
    street.resume();
  }
});

// Street Actions
function triggerStreetDecoy() {
  if (state.gadgets.decoys <= 0) {
    toast('No te quedan Monedas Señuelo. Compra en la Guarida.', 'bad');
    return;
  }
  state.gadgets.decoys -= 1;
  street.throwDecoy();
  toast('🪙 ¡Moneda lanzada! La gente se gira a mirar.', 'gold');
  syncHUD();
}

el.btnPickpocket.addEventListener('click', () => {
  sound.click();
  street.triggerPickpocket();
});

el.btnDistractStreet.addEventListener('click', () => {
  sound.click();
  triggerStreetDecoy();
});

el.btnAbortPocket.addEventListener('click', () => {
  sound.click();
  pocket.stop();
  setActiveView('street');
  street.resume();
  toast('Retiraste la mano a tiempo.', 'normal');
});

// Pocket Gadgets
el.gadgetDecoy.addEventListener('click', () => {
  if (state.gadgets.decoys <= 0) return;
  state.gadgets.decoys -= 1;
  pocket.useDecoy();
  syncHUD();
});

el.gadgetBlade.addEventListener('click', () => {
  if (state.gadgets.blades <= 0) return;
  state.gadgets.blades -= 1;
  pocket.useBlade();
  toast('✂️ ¡Abertura ampliada y obstáculos cortados!', 'gold');
  syncHUD();
});

el.gadgetSilk.addEventListener('click', () => {
  if (state.gadgets.silks <= 0) return;
  state.gadgets.silks -= 1;
  pocket.useSilk();
  toast('✨ Polvo de talco aplicado (5s menos ruido)', 'good');
  syncHUD();
});

// Keyboard shortcuts for Pocket & Modal Esc
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    if (activeModal) {
      closeModal();
    } else if (pocket.active) {
      el.btnAbortPocket.click();
    }
  }
  if (pocket.active) {
    if (e.code === 'Digit1') el.gadgetDecoy.click();
    if (e.code === 'Digit2') el.gadgetBlade.click();
    if (e.code === 'Digit3') el.gadgetSilk.click();
  }
  if (chaseState && chaseState.active) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') handleChaseInput('left');
    if (e.code === 'ArrowRight' || e.code === 'KeyD') handleChaseInput('right');
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      handleChaseInput('sprint');
    }
  }
});

// Chase / Escape Minigame
function startChase(reason) {
  pocket.stop();
  street.pause();
  setActiveView('chase');
  el.chaseDesc.textContent = reason;
  const bonus = (state.upgrades.silent_steps || 0) * 3;
  chaseState = {
    active: true,
    progress: 18 + bonus,
    timeLeft: 6.0,
    cue: 'sprint',
    cueTimer: 1.2
  };
  updateChaseUI();

  let last = performance.now();
  const tick = (ts) => {
    if (!chaseState || !chaseState.active) return;
    const dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    chaseState.timeLeft -= dt;
    chaseState.progress = Math.max(0, chaseState.progress - dt * 11);
    chaseState.cueTimer -= dt;
    if (chaseState.cueTimer <= 0) {
      const cues = ['left', 'sprint', 'right'];
      chaseState.cue = cues[Math.floor(Math.random() * cues.length)];
      chaseState.cueTimer = 1.1;
    }

    if (chaseState.progress >= 100) {
      chaseState.active = false;
      state.stats.escapes += 1;
      state.heat = Math.min(100, state.heat + 12);
      sound.success();
      toast('🏃 ¡Has burlado a la policía por un callejón!', 'good');
      syncHUD();
      street.updatePlayerStats(state);
      setActiveView('street');
      street.resume();
      return;
    }

    if (chaseState.timeLeft <= 0) {
      chaseState.active = false;
      const penalty = applyBustedPenalty(state);
      sound.alert();
      toast(`🚓 ¡Detenido! Fianza: ${penalty.bail} € y botín confiscado.`, 'bad');
      syncHUD();
      street.updatePlayerStats(state);
      setActiveView('street');
      street.resume();
      return;
    }

    updateChaseUI();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function updateChaseUI() {
  if (!chaseState) return;
  el.chaseFill.style.width = `${Math.min(100, chaseState.progress)}%`;
  el.chaseTimer.textContent = `${Math.max(0, chaseState.timeLeft).toFixed(1)} s`;

  const buttons = el.chasePad.querySelectorAll('.chase-dir-btn');
  buttons.forEach((b) => {
    const dir = b.dataset.dir || 'sprint';
    b.classList.toggle('target-cue', dir === chaseState.cue);
  });

  const labels = {
    left: '⬅️ ¡ESQUIVA A LA IZQUIERDA!',
    right: '➡️ ¡ESQUIVA A LA DERECHA!',
    sprint: '🏃 ¡PULSA CORRER RÁPIDO!'
  };
  el.chasePrompt.textContent = labels[chaseState.cue];
}

function handleChaseInput(dir) {
  if (!chaseState || !chaseState.active) return;
  sound.click();
  if (dir === chaseState.cue) {
    chaseState.progress += 14 + (state.upgrades.silent_steps || 0) * 1.5;
  } else if (dir === 'sprint') {
    chaseState.progress += 6;
  } else {
    chaseState.progress = Math.max(0, chaseState.progress - 4);
  }
  updateChaseUI();
}

el.chasePad.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  handleChaseInput(btn.dataset.dir || 'sprint');
});

// Navigation & Modals
function openModal(type) {
  activeModal = type;
  street.pause();
  el.navTabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.modal === type));
  el.modalBackdrop.classList.remove('hidden');
  renderModal(type);
}

function closeModal() {
  activeModal = null;
  el.modalBackdrop.classList.add('hidden');
  el.navTabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.modal === 'none'));
  if (el.viewStreet.classList.contains('active') && el.splash.classList.contains('hidden')) {
    street.resume();
  }
}

el.modalClose.addEventListener('click', () => {
  sound.click();
  closeModal();
});
el.modalBackdrop.addEventListener('click', (e) => {
  if (e.target === el.modalBackdrop) closeModal();
});

el.navTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    sound.click();
    const target = tab.dataset.modal;
    if (pocket.active || (chaseState && chaseState.active)) {
      toast('Termina la acción actual primero.', 'bad');
      return;
    }
    if (target === 'none') {
      closeModal();
    } else {
      openModal(target);
    }
  });
});

el.btnHelp.addEventListener('click', () => {
  sound.click();
  openModal('help');
});
el.btnMenu.addEventListener('click', () => {
  sound.click();
  openModal('profile');
});
el.btnSound.addEventListener('click', () => {
  state.muted = !state.muted;
  sound.setMuted(state.muted);
  sound.click();
  syncHUD();
});

function renderModal(type) {
  const body = el.modalBody;
  body.innerHTML = '';

  if (type === 'fence') {
    el.modalTitle.textContent = '💎 El Perista ("El Tuerto")';
    const hotItem = LOOT_ITEMS[state.fenceBonusItemId];

    const bar = document.createElement('div');
    bar.className = 'section-bar';
    bar.innerHTML = `
      <div>
        <strong>Demanda hoy (+40%):</strong> ${hotItem.icon} ${hotItem.name}
      </div>
      <button class="btn-pill gold" id="btn-sell-all" ${state.bag.length === 0 ? 'disabled' : ''}>Vender todo</button>
    `;
    body.appendChild(bar);

    bar.querySelector('#btn-sell-all').addEventListener('click', () => {
      const res = sellAllBag(state);
      sound.cash();
      toast(`💶 Vendiste ${res.soldCount} objetos por ${res.total} €`, 'gold');
      syncHUD();
      renderModal('fence');
    });

    if (state.bag.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'panel-card';
      empty.innerHTML = `<div class="panel-card-main"><div class="panel-card-title">Mochila vacía</div><div class="panel-card-desc">Sal a acechar en la calle para conseguir botín.</div></div>`;
      body.appendChild(empty);
    } else {
      for (const item of state.bag) {
        const val = getFenceSellValue(state, item);
        const isHot = item.itemId === state.fenceBonusItemId;
        const card = document.createElement('div');
        card.className = 'panel-card';
        card.innerHTML = `
          <div class="panel-card-main">
            <div class="panel-card-title">${item.icon} ${item.name} ${isHot ? '<span style="color:#e5b842">🔥 +40%</span>' : ''}</div>
            <div class="panel-card-desc">Rareza: ${item.rarity}</div>
          </div>
          <button class="btn-pill cyan">Vender ${val} €</button>
        `;
        card.querySelector('button').addEventListener('click', () => {
          const res = sellOneFromBag(state, item.uid);
          if (res.ok) {
            sound.cash();
            toast(`+${res.total} €`, 'gold');
            syncHUD();
            renderModal('fence');
          }
        });
        body.appendChild(card);
      }
    }

    // Heat reduction service
    const heatCost = Math.max(40, Math.round(state.heat * 2.2));
    const heatCard = document.createElement('div');
    heatCard.className = 'panel-card';
    heatCard.innerHTML = `
      <div class="panel-card-main">
        <div class="panel-card-title">🕵️ Enfriar búsqueda policial (-50%)</div>
        <div class="panel-card-desc">Cambia de abrigo y borra pistas (${state.heat}% actual).</div>
      </div>
      <button class="btn-pill ghost" ${state.heat <= 0 || state.cash < heatCost ? 'disabled' : ''}>${heatCost} €</button>
    `;
    heatCard.querySelector('button').addEventListener('click', () => {
      const res = layLow(state);
      if (res.ok) {
        sound.cash();
        toast(`Búsqueda reducida al ${res.heat}%`, 'good');
        syncHUD();
        street.updatePlayerStats(state);
        renderModal('fence');
      } else {
        toast(res.reason, 'bad');
      }
    });
    body.appendChild(heatCard);
  }

  if (type === 'shop') {
    el.modalTitle.textContent = '🛠️ La Guarida — Mejoras y Equipo';

    for (const g of GADGETS) {
      const stock = state.gadgets[g.id] || 0;
      const card = document.createElement('div');
      card.className = 'panel-card';
      card.innerHTML = `
        <div class="panel-card-main">
          <div class="panel-card-title">${g.icon} ${g.name} (${stock}/${g.maxStock})</div>
          <div class="panel-card-desc">${g.desc}</div>
        </div>
        <button class="btn-pill cyan" ${stock >= g.maxStock || state.cash < g.cost ? 'disabled' : ''}>
          ${stock >= g.maxStock ? 'Lleno' : `${g.cost} €`}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        const res = buyGadget(state, g.id);
        if (res.ok) {
          sound.cash();
          syncHUD();
          renderModal('shop');
        } else {
          toast(res.reason, 'bad');
        }
      });
      body.appendChild(card);
    }

    for (const u of UPGRADES) {
      const lvl = state.upgrades[u.id] || 0;
      const cost = getUpgradeCost(u.id, lvl);
      const card = document.createElement('div');
      card.className = 'panel-card';
      card.innerHTML = `
        <div class="panel-card-main">
          <div class="panel-card-title">${u.icon} ${u.name} · Nv.${lvl}/${u.maxLevel}</div>
          <div class="panel-card-desc">${u.desc}</div>
        </div>
        <button class="btn-pill gold" ${cost === null || state.cash < cost ? 'disabled' : ''}>
          ${cost === null ? 'MAX' : `${cost} €`}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        const res = buyUpgrade(state, u.id);
        if (res.ok) {
          sound.success();
          syncHUD();
          street.updatePlayerStats(state);
          renderModal('shop');
        } else {
          toast(res.reason, 'bad');
        }
      });
      body.appendChild(card);
    }
  }

  if (type === 'map') {
    el.modalTitle.textContent = '🗺️ Zonas de Golpe';
    for (const loc of LOCATIONS) {
      const isUnlocked = state.unlockedLocations.includes(loc.id);
      const isCurrent = state.currentLocationId === loc.id;
      const card = document.createElement('div');
      card.className = `panel-card ${isUnlocked ? '' : 'locked'}`;
      card.innerHTML = `
        <div class="panel-card-main">
          <div class="panel-card-title">${loc.ambientEventIcon} ${loc.name} ${isCurrent ? '✅' : ''}</div>
          <div class="panel-card-desc">${loc.subtitle}</div>
          <div class="panel-card-meta">Botín x${loc.lootMultiplier} · Policías: ${loc.policeCount} · Peligro ${'★'.repeat(loc.dangerLevel)}</div>
        </div>
        <button class="btn-pill ${isCurrent ? 'ghost' : isUnlocked ? 'cyan' : 'gold'}"
          ${isCurrent || (!isUnlocked && state.cash < loc.unlockCost) ? 'disabled' : ''}>
          ${isCurrent ? 'Aquí' : isUnlocked ? 'Ir' : `Abrir ${loc.unlockCost} €`}
        </button>
      `;
      card.querySelector('button').addEventListener('click', () => {
        const res = unlockLocation(state, loc.id);
        if (res.ok) {
          sound.success();
          street.configure(loc, state);
          syncHUD();
          closeModal();
          toast(`📍 Has llegado a ${loc.name}`, 'good');
        } else {
          toast(res.reason, 'bad');
        }
      });
      body.appendChild(card);
    }
  }

  if (type === 'profile') {
    el.modalTitle.textContent = '🏆 Perfil y Logros';
    const grid = document.createElement('div');
    grid.className = 'stats-grid';
    grid.innerHTML = `
      <div class="stat-box"><div class="stat-box-val">${state.stats.totalStolen}</div><div class="stat-box-lbl">Robos limpios</div></div>
      <div class="stat-box"><div class="stat-box-val">${state.stats.totalEarned} €</div><div class="stat-box-lbl">Ganancias totales</div></div>
      <div class="stat-box"><div class="stat-box-val">${state.stats.bestStreak}</div><div class="stat-box-lbl">Mejor racha</div></div>
      <div class="stat-box"><div class="stat-box-val">${state.stats.escapes}</div><div class="stat-box-lbl">Fugas exitosas</div></div>
    `;
    body.appendChild(grid);

    for (const ach of ACHIEVEMENTS) {
      const done = state.unlockedAchievements.includes(ach.id);
      const card = document.createElement('div');
      card.className = `panel-card ${done ? '' : 'locked'}`;
      card.innerHTML = `
        <div class="panel-card-main">
          <div class="panel-card-title">${ach.icon} ${ach.name} ${done ? '✅' : '🔒'}</div>
          <div class="panel-card-desc">${ach.desc}</div>
        </div>
      `;
      body.appendChild(card);
    }

    const resetBtn = document.createElement('button');
    resetBtn.className = 'btn-pill ghost';
    resetBtn.textContent = '🗑️ Reiniciar partida';
    resetBtn.addEventListener('click', () => {
      if (confirm('¿Seguro que quieres borrar todo tu progreso?')) {
        const fresh = createInitialState();
        Object.assign(state, fresh);
        saveState(state);
        street.configure(currentLocation(), state);
        syncHUD();
        closeModal();
        toast('Partida reiniciada.', 'normal');
      }
    });
    body.appendChild(resetBtn);
  }

  if (type === 'help') {
    el.modalTitle.textContent = '❓ Cómo Jugar (Web & Móvil)';
    body.innerHTML = `
      <div class="panel-card">
        <div class="panel-card-main">
          <div class="panel-card-title">1. Acecha entre la multitud</div>
          <div class="panel-card-desc">En móvil arrastra el dedo en pantalla; en PC usa WASD / Flechas. Colócate <strong>a la espalda</strong> de una víctima fuera de la vista de la policía y pulsa <strong>METER MANO</strong> (o Espacio).</div>
        </div>
      </div>
      <div class="panel-card">
        <div class="panel-card-main">
          <div class="panel-card-title">2. Vacía el bolsillo sin ruido</div>
          <div class="panel-card-desc">Desliza suavemente hacia el objeto dorado, agárralo y sácalo arriba. Evita rozar cremalleras y llaves. Cuando veas <strong>👁️ ¡ALERTA!</strong>, quédate completamente quieto.</div>
        </div>
      </div>
      <div class="panel-card">
        <div class="panel-card-main">
          <div class="panel-card-title">3. Vende al Perista y mejora</div>
          <div class="panel-card-desc">Visita al <strong>Perista</strong> para vender tu botín (¡aprovecha el objeto +40%!) y compra mejoras en <strong>La Guarida</strong> para abrir nuevas zonas.</div>
        </div>
      </div>
      <div class="panel-card">
        <div class="panel-card-main">
          <div class="panel-card-title">📲 Instalar como App en el móvil</div>
          <div class="panel-card-desc">En Android/Chrome pulsa el botón de instalar o "Añadir a pantalla de inicio". En iPhone/Safari pulsa Compartir → "Añadir a pantalla de inicio".</div>
        </div>
        ${deferredInstallPrompt ? '<button id="modal-install-btn" class="btn-pill cyan">Instalar</button>' : ''}
      </div>
    `;
    const installBtn = body.querySelector('#modal-install-btn');
    if (installBtn) {
      installBtn.addEventListener('click', promptInstallPWA);
    }
  }
}

// PWA Install Handling
async function promptInstallPWA() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  if (choice.outcome === 'accepted') {
    toast('📲 ¡Instalando Manos de Seda!', 'good');
  }
  deferredInstallPrompt = null;
  el.btnInstallPwa.classList.add('hidden');
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  el.btnInstallPwa.classList.remove('hidden');
});

el.btnInstallPwa.addEventListener('click', promptInstallPWA);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      reg.update().catch(() => {});
    }).catch(() => {});
  });
}

// Start Game
el.btnStart.addEventListener('click', () => {
  sound.init();
  sound.click();
  el.splash.classList.add('hidden');
  street.configure(currentLocation(), state);
  syncHUD();
  street.start();
});

// Initial HUD sync
syncHUD();
