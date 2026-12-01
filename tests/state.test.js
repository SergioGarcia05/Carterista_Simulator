import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialState,
  getBagCapacity,
  buyUpgrade,
  buyGadget,
  unlockLocation,
  addLootToBag,
  sellAllBag,
  layLow,
  applyBustedPenalty,
  checkNewAchievements,
  saveState,
  loadState
} from '../js/state.js';

test('initial state and bag capacity', () => {
  const s = createInitialState();
  assert.equal(s.cash, 60);
  assert.equal(s.currentLocationId, 'metro');
  assert.equal(getBagCapacity(s), 6);
});

test('add loot, fence bonus, and sell all', () => {
  const s = createInitialState();
  s.fenceBonusItemId = 'wallet';
  const r1 = addLootToBag(s, 'wallet', 1);
  assert.equal(r1.ok, true);
  assert.equal(s.bag.length, 1);
  assert.equal(s.stats.totalStolen, 1);

  const sold = sellAllBag(s);
  assert.equal(sold.soldCount, 1);
  // wallet baseValue is 85, with +40% hot fence bonus = 119
  assert.equal(sold.total, 119);
  assert.equal(s.cash, 60 + 119);
  assert.equal(s.bag.length, 0);
});

test('upgrades and location unlocking', () => {
  const s = createInitialState();
  s.cash = 500;
  const up = buyUpgrade(s, 'big_bag');
  assert.equal(up.ok, true);
  assert.equal(getBagCapacity(s), 8);

  const gad = buyGadget(s, 'decoys');
  assert.equal(gad.ok, true);
  assert.equal(s.gadgets.decoys, 3);

  const loc = unlockLocation(s, 'rastro');
  assert.equal(loc.ok, true);
  assert.equal(s.currentLocationId, 'rastro');
  assert.ok(s.unlockedLocations.includes('rastro'));
});

test('busted penalty and lay low', () => {
  const s = createInitialState();
  s.cash = 200;
  s.heat = 60;
  addLootToBag(s, 'camera', 1);
  const busted = applyBustedPenalty(s);
  assert.equal(busted.lostItems, 1);
  assert.equal(s.bag.length, 0);
  assert.equal(s.cash, 150);

  s.cash = 200;
  s.heat = 70;
  const cool = layLow(s);
  assert.equal(cool.ok, true);
  assert.equal(s.heat, 20);
});

test('achievements and storage roundtrip', () => {
  const s = createInitialState();
  addLootToBag(s, 'diamond_ring', 1);
  const achs = checkNewAchievements(s);
  const ids = achs.map((a) => a.id);
  assert.ok(ids.includes('first_steal'));
  assert.ok(ids.includes('legendary_loot'));

  const mem = new Map();
  const mockStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v)
  };
  saveState(s, mockStorage);
  const loaded = loadState(mockStorage);
  assert.equal(loaded.stats.totalStolen, 1);
  assert.equal(loaded.bag.length, 1);
});
