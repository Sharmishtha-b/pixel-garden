// The pressed-flower album (harvesting), rare seed packets, watering, full beds, seasons.

import test from 'node:test';
import assert from 'node:assert/strict';
import { derive } from '../src/core/simulate.js';
import {
  harvestPlant, waterSeed, addCheckin, RuleError,
} from '../src/core/actions.js';
import { hasRoom } from '../src/core/plot.js';
import { seasonStart } from '../src/core/world.js';
import { parseImport, serialize } from '../src/storage/store.js';
import { at, mkState, mkCheckin, checkinsEvery } from './helpers.js';

const throwsCode = (fn, code) =>
  assert.throws(fn, (e) => e instanceof RuleError && e.code === code, `expected RuleError ${code}`);

const grown = () => mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-09') });
const FIRST = 'c_h1_2026-12-01'; // mature by Dec 9

test('harvest: a grown plant leaves the bed and is pressed into the album', () => {
  const s = harvestPlant(grown(), { checkinId: FIRST }, at('2026-12-09', 18), { id: 'hv1' });
  const w = derive(s, at('2026-12-09', 19));
  assert.equal(w.habits.h1.plants.some((p) => p.id === FIRST), false);
  assert.equal(w.album.length, 1);
  assert.deepEqual(
    { id: w.album[0].id, plantedDay: w.album[0].plantedDay, pressedDay: w.album[0].pressedDay, stage: w.album[0].stage },
    { id: FIRST, plantedDay: '2026-12-01', pressedDay: '2026-12-09', stage: 'mature' },
  );
  // Before the harvest day it was still growing.
  assert.equal(derive(s, at('2026-12-08')).habits.h1.plants.some((p) => p.id === FIRST), true);
});

test('harvest: only bloomed plants, and only ones still growing', () => {
  throwsCode(() => harvestPlant(grown(), { checkinId: 'c_h1_2026-12-09' }, at('2026-12-09', 18)), 'too-young');
  throwsCode(() => harvestPlant(grown(), { checkinId: 'nope' }, at('2026-12-09', 18)), 'no-plant');
  const s = harvestPlant(grown(), { checkinId: FIRST }, at('2026-12-09', 18));
  throwsCode(() => harvestPlant(s, { checkinId: FIRST }, at('2026-12-09', 19)), 'no-plant'); // already pressed
});

test('collection: species and rare colours ever grown, and milestones', () => {
  const events = checkinsEvery('h1', '2026-12-01', '2026-12-05').map((e, i) => (i === 1 ? { ...e, family: 'poppy' } : e));
  const w = derive(mkState({ events }), at('2026-12-05'));
  assert.deepEqual(w.collection.species.sort(), ['poppy', 'tulip']);
  assert.equal(w.collection.milestones, 1); // the 5-day streak
});

test('packets: one earned per milestone, spent by planting with one, forcing a rare colour', () => {
  const five = mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-05') });
  assert.deepEqual(derive(five, at('2026-12-05')).packets, { earned: 1, used: 0, left: 1 });
  const s = addCheckin(five, { habitId: 'h1', x: 150, y: 100, packet: 'ember' }, at('2026-12-06', 9), { id: 'c6' });
  const w = derive(s, at('2026-12-06', 10));
  assert.deepEqual(w.packets, { earned: 1, used: 1, left: 0 });
  assert.equal(w.habits.h1.plants.find((p) => p.id === 'c6').rare, 'ember');
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: 170, y: 40, packet: 'crystal' }, at('2026-12-07', 9)), 'no-packet');
  throwsCode(() => addCheckin(five, { habitId: 'h1', x: 150, y: 100, packet: 'rainbow' }, at('2026-12-06', 9)), 'bad-packet');
});

test('watering: today\'s seed only, and it shows on the plant', () => {
  const s0 = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 9), { id: 'c1' });
  const s1 = waterSeed(s0, { checkinId: 'c1' }, at('2026-12-05', 9, 5));
  assert.equal(derive(s1, at('2026-12-05', 10)).habits.h1.plants[0].watered, true);
  assert.equal(derive(s0, at('2026-12-05', 10)).habits.h1.plants[0].watered, false);
  throwsCode(() => waterSeed(s0, { checkinId: 'c1' }, at('2026-12-06', 9)), 'day-closed');
});

test('hasRoom: false once a bed has no spot left for that kind of plant', () => {
  const empty = { size: { w: 40, h: 20 }, plants: [], weeds: [], decor: [] };
  assert.equal(hasRoom(empty, 'flower'), true);
  const packed = { ...empty, plants: [0, 16, 32].flatMap((x) => [0, 16].map((y) => ({ id: `${x}${y}`, x, y, kind: 'flower' }))) };
  assert.equal(hasRoom(packed, 'tree'), false);
});

test('seasonStart: the first day of the current season', () => {
  assert.equal(seasonStart('2026-12-05'), '2026-12-01');
  assert.equal(seasonStart('2027-02-10'), '2026-12-01');
  assert.equal(seasonStart('2026-04-30'), '2026-03-01');
  assert.equal(seasonStart('2026-08-31'), '2026-06-01');
  assert.equal(seasonStart('2026-10-01'), '2026-09-01');
});

test('storage accepts harvests, watering and packets, and rejects bad ones', () => {
  const ok = mkState({
    events: [
      mkCheckin('h1', '2026-12-01', { packet: 'crystal' }),
      { t: 'water', id: 'w1', checkin: 'c_h1_2026-12-01', ts: 1 },
      { t: 'harvest', id: 'hv1', habit: 'h1', target: 'c_h1_2026-12-01', day: '2026-12-09', ts: 2 },
    ],
  });
  assert.doesNotThrow(() => parseImport(serialize(ok)));
  const bad = mkState({ events: [mkCheckin('h1', '2026-12-01', { packet: 'rainbow' })] });
  assert.throws(() => parseImport(serialize(bad)), /unknown rare colour/);
  const ghost = mkState({ events: [{ t: 'harvest', id: 'hv1', habit: 'h1', target: 'ghost', day: '2026-12-09', ts: 2 }] });
  assert.throws(() => parseImport(serialize(ghost)), /unknown plant/);
});

test('theme: defaults to meadow, older saves still load, unknown themes are rejected', () => {
  assert.equal(mkState().settings.theme ?? 'meadow', 'meadow');
  const old = mkState();
  delete old.settings.theme;
  assert.equal(parseImport(serialize(old)).settings.theme, 'meadow'); // filled in from the defaults
  const bad = mkState({ settings: { ...mkState().settings, theme: 'neon' } });
  assert.throws(() => parseImport(serialize(bad)), /known themes/);
});
