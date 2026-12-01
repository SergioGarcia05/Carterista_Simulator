import { LOCATIONS, UPGRADES, GADGETS, ACHIEVEMENTS, LOOT_ITEMS } from './data.js';

export const SAVE_KEY = 'manos_de_seda_save_v1';

export function createInitialState() {
  return {
    cash: 60,
    heat: 0, // 0..100
    currentLocationId: 'metro',
    unlockedLocations: ['metro'],
    bag: [], // [{ uid, itemId, value, locationName }]
    upgrades: {
      steady_fingers: 0,
      silk_gloves: 0,
      clinical_eye: 0,
      silent_steps: 0,
      big_bag: 0
    },
    gadgets: {
      decoys: 2,
      blades: 1,
      silks: 1
    },
    fenceBonusItemId: 'wallet',
    unlockedAchievements: [],
    stats: {
      totalStolen: 0,
      totalEarned: 0,
      currentStreak: 0,
      bestStreak: 0,
      escapes: 0,
      busted: 0,
      legendaryCount: 0
    },
    muted: false
  };
}

export function getBagCapacity(state) {
  return 6 + (state.upgrades.big_bag || 0) * 2;
}

export function getUpgradeCost(upgradeId, currentLevel) {
  const def = UPGRADES.find((u) => u.id === upgradeId);
  if (!def || currentLevel >= def.maxLevel) return null;
  return Math.round(def.baseCost * Math.pow(def.costScale, currentLevel));
}

export function buyUpgrade(state, upgradeId) {
  const def = UPGRADES.find((u) => u.id === upgradeId);
  if (!def) return { ok: false, reason: 'Mejora desconocida' };
  const level = state.upgrades[upgradeId] || 0;
  if (level >= def.maxLevel) return { ok: false, reason: 'Nivel máximo alcanzado' };
  const cost = getUpgradeCost(upgradeId, level);
  if (state.cash < cost) return { ok: false, reason: 'Fondos insuficientes' };

  state.cash -= cost;
  state.upgrades[upgradeId] = level + 1;
  return { ok: true, level: state.upgrades[upgradeId], cost };
}

export function buyGadget(state, gadgetId) {
  const def = GADGETS.find((g) => g.id === gadgetId);
  if (!def) return { ok: false, reason: 'Herramienta desconocida' };
  const count = state.gadgets[gadgetId] || 0;
  if (count >= def.maxStock) return { ok: false, reason: 'Stock lleno' };
  if (state.cash < def.cost) return { ok: false, reason: 'Fondos insuficientes' };

  state.cash -= def.cost;
  state.gadgets[gadgetId] = count + 1;
  return { ok: true, count: state.gadgets[gadgetId] };
}

export function unlockLocation(state, locationId) {
  const loc = LOCATIONS.find((l) => l.id === locationId);
  if (!loc) return { ok: false, reason: 'Zona no encontrada' };
  if (state.unlockedLocations.includes(locationId)) {
    state.currentLocationId = locationId;
    return { ok: true, alreadyUnlocked: true };
  }
  if (state.cash < loc.unlockCost) return { ok: false, reason: 'Necesitas más dinero' };

  state.cash -= loc.unlockCost;
  state.unlockedLocations.push(locationId);
  state.currentLocationId = locationId;
  return { ok: true, alreadyUnlocked: false };
}

export function addLootToBag(state, itemId, locationMultiplier = 1) {
  const item = LOOT_ITEMS[itemId];
  if (!item) return { ok: false, reason: 'Objeto inválido' };
  if (state.bag.length >= getBagCapacity(state)) {
    return { ok: false, reason: 'Mochila llena. Visita al Perista.' };
  }
  const value = Math.round(item.baseValue * locationMultiplier);
  const entry = {
    uid: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    itemId,
    name: item.name,
    icon: item.icon,
    rarity: item.rarity,
    value
  };
  state.bag.push(entry);
  state.stats.totalStolen += 1;
  state.stats.currentStreak += 1;
  if (state.stats.currentStreak > state.stats.bestStreak) {
    state.stats.bestStreak = state.stats.currentStreak;
  }
  if (item.rarity === 'Legendario') {
    state.stats.legendaryCount += 1;
  }
  state.heat = Math.min(100, state.heat + 6);
  return { ok: true, entry };
}

export function getFenceSellValue(state, entry) {
  const isHot = entry.itemId === state.fenceBonusItemId;
  return isHot ? Math.round(entry.value * 1.4) : entry.value;
}

export function sellAllBag(state) {
  if (state.bag.length === 0) return { soldCount: 0, total: 0 };
  let total = 0;
  for (const entry of state.bag) {
    total += getFenceSellValue(state, entry);
  }
  const soldCount = state.bag.length;
  state.bag = [];
  state.cash += total;
  state.stats.totalEarned += total;
  // Rotate hot item for fence
  const keys = Object.keys(LOOT_ITEMS);
  state.fenceBonusItemId = keys[Math.floor(Math.random() * keys.length)];
  return { soldCount, total };
}

export function sellOneFromBag(state, uid) {
  const idx = state.bag.findIndex((b) => b.uid === uid);
  if (idx === -1) return { ok: false, total: 0 };
  const [entry] = state.bag.splice(idx, 1);
  const total = getFenceSellValue(state, entry);
  state.cash += total;
  state.stats.totalEarned += total;
  return { ok: true, total, entry };
}

export function layLow(state) {
  const cost = Math.max(40, Math.round(state.heat * 2.2));
  if (state.heat <= 0) return { ok: false, reason: 'No te buscan ahora mismo.' };
  if (state.cash < cost) return { ok: false, reason: `Necesitas ${cost} € para sobornar/desaparecer.` };
  state.cash -= cost;
  state.heat = Math.max(0, state.heat - 50);
  return { ok: true, cost, heat: state.heat };
}

export function applyBustedPenalty(state) {
  state.stats.busted += 1;
  state.stats.currentStreak = 0;
  const lostItems = state.bag.length;
  state.bag = [];
  const bail = Math.min(state.cash, Math.max(40, Math.round(state.cash * 0.25)));
  state.cash -= bail;
  state.heat = Math.max(10, state.heat - 35);
  return { lostItems, bail };
}

export function checkNewAchievements(state) {
  const newlyUnlocked = [];
  for (const ach of ACHIEVEMENTS) {
    if (!state.unlockedAchievements.includes(ach.id) && ach.check(state)) {
      state.unlockedAchievements.push(ach.id);
      newlyUnlocked.push(ach);
    }
  }
  return newlyUnlocked;
}

export function loadState(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const base = createInitialState();
  if (!storage) return base;
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      ...parsed,
      upgrades: { ...base.upgrades, ...(parsed.upgrades || {}) },
      gadgets: { ...base.gadgets, ...(parsed.gadgets || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) }
    };
  } catch {
    return base;
  }
}

export function saveState(state, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return;
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignorar errores de cuota
  }
}
