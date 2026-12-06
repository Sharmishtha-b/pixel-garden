// The calendar history, the shovel (transplants) and decorations.

import test from 'node:test';
import assert from 'node:assert/strict';
import { derive } from '../src/core/simulate.js';
import { resolveDecor } from '../src/core/events.js';
import { canPlant, canPlaceDecor } from '../src/core/plot.js';
import {
  transplant, placeDecor, moveDecor, removeDecor, RuleError,
} from '../src/core/actions.js';
import { parseImport, serialize } from '../src/storage/store.js';
import { at, mkHabit, mkCheckin, mkState, checkinsEvery } from './helpers.js';

const throwsCode = (fn, code) =>
  assert.throws(fn, (e) => e instanceof RuleError && e.code === code, `expected RuleError ${code}`);

// ---------------------------------------------------------------- calendar history

test('days: each day is tended, rain, missed, waiting or off', () => {
  const events = [mkCheckin('h1', '2026-12-01'), mkCheckin('h1', '2026-12-04')];
  const { days } = derive(mkState({ events }), at('2026-12-05')).habits.h1;
  assert.deepEqual(days['2026-12-01'], { state: 'tended', plantId: 'c_h1_2026-12-01' });
  assert.deepEqual(days['2026-12-02'], { state: 'rain' });
  assert.deepEqual(days['2026-12-03'], { state: 'missed' });
  assert.deepEqual(days['2026-12-04'], { state: 'tended', plantId: 'c_h1_2026-12-04' });
  assert.deepEqual(days['2026-12-05'], { state: 'waiting' });
});

test('days: weekends are off for a weekdays habit; weekly habits have open days', () => {
  const weekdays = mkState({
    habits: [mkHabit({ schedule: { type: 'weekdays' }, createdDay: '2026-12-04' })],
    events: [mkCheckin('h1', '2026-12-04')],
  });
  const d1 = derive(weekdays, at('2026-12-07')).habits.h1.days;
  assert.equal(d1['2026-12-05'].state, 'off');
  assert.equal(d1['2026-12-06'].state, 'off');
  assert.equal(d1['2026-12-07'].state, 'waiting');

  const weekly = mkState({ habits: [mkHabit({ schedule: { type: 'weekly', n: 2 }, createdDay: '2026-12-07' })] });
  assert.equal(derive(weekly, at('2026-12-08')).habits.h1.days['2026-12-07'].state, 'open');
});

test('bestStreak remembers the longest streak even after it breaks', () => {
  const events = checkinsEvery('h1', '2026-12-01', '2026-12-05');
  const w = derive(mkState({ events }), at('2026-12-12'));
  assert.equal(w.habits.h1.streak, 0);
  assert.equal(w.habits.h1.bestStreak, 5);
  assert.equal(w.progress.streak, 5);
});

// ---------------------------------------------------------------- the shovel

const grownGarden = () => mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-09') });
const FIRST = 'c_h1_2026-12-01'; // mature by Dec 9
const SECOND = 'c_h1_2026-12-02'; // in bloom by Dec 9

test('transplant: a grown plant moves to its new spot from that day on', () => {
  const s = transplant(grownGarden(), { checkinId: FIRST, x: 150, y: 110 }, at('2026-12-09', 18), { id: 't1' });
  const plant = (day) => derive(s, at(day, 20)).habits.h1.plants.find((p) => p.id === FIRST);
  assert.deepEqual([plant('2026-12-09').x, plant('2026-12-09').y], [150, 110]);
  assert.notEqual(plant('2026-12-08')?.x, 150); // before the move it was still in its old spot
});

test('transplant: once per garden per week, back on Monday', () => {
  const s = transplant(grownGarden(), { checkinId: FIRST, x: 150, y: 110 }, at('2026-12-09', 18));
  assert.equal(derive(s, at('2026-12-09', 19)).habits.h1.shovelLeft, 0);
  throwsCode(() => transplant(s, { checkinId: SECOND, x: 170, y: 60 }, at('2026-12-09', 19)), 'shovel-used');
  assert.equal(derive(s, at('2026-12-14')).habits.h1.shovelLeft, 1); // a new week
});

test('transplant: only bloomed plants, and only where there is room', () => {
  throwsCode(() => transplant(grownGarden(), { checkinId: 'c_h1_2026-12-09', x: 150, y: 110 }, at('2026-12-09', 18)), 'too-young');
  throwsCode(() => transplant(grownGarden(), { checkinId: FIRST, x: 22, y: 27 }, at('2026-12-09', 18)), 'no-room');
  throwsCode(() => transplant(grownGarden(), { checkinId: 'nope', x: 150, y: 110 }, at('2026-12-09', 18)), 'no-plant');
});

// ---------------------------------------------------------------- decorations

test('resolveDecor: place, move and remove replay in time order', () => {
  const place = { t: 'decor', id: 'd1', habit: 'h1', item: 'bench', x: 10, y: 10, ts: 1 };
  const move = { t: 'decor-move', id: 'm1', target: 'd1', x: 40, y: 40, ts: 2 };
  const ghost = { t: 'decor-move', id: 'm2', target: 'nope', x: 1, y: 1, ts: 3 };
  assert.deepEqual(resolveDecor([move, ghost, place]), [{ id: 'd1', habit: 'h1', item: 'bench', x: 40, y: 40 }]);
  const remove = { t: 'decor-remove', id: 'r1', target: 'd1', ts: 4 };
  assert.deepEqual(resolveDecor([place, move, remove]), []);
});

test('decorations unlock through achievements', () => {
  const streak5 = derive(mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-05') }), at('2026-12-05'));
  assert.equal(streak5.decorUnlocked.scarecrow, true);
  assert.equal(streak5.decorUnlocked.birdbath, false);

  const late = ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => mkCheckin('h1', d, { hour: 22 }));
  assert.equal(derive(mkState({ events: late }), at('2026-12-03')).decorUnlocked.lantern, true);

  const many = derive(mkState({
    habits: [mkHabit({ createdDay: '2026-11-01' })],
    events: checkinsEvery('h1', '2026-11-01', '2026-11-20'),
  }), at('2026-11-20'));
  assert.equal(many.decorUnlocked.birdbath, true); // 20 seeds
  assert.equal(many.decorUnlocked.bench, true); // 20 perfect days with one garden
  assert.equal(many.decorUnlocked.gnome, false); // needs 50 seeds
});

test('placeDecor: must be unlocked, one of each per garden, and needs room', () => {
  const s0 = mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-05') });
  const now = at('2026-12-05', 18);
  throwsCode(() => placeDecor(s0, { habitId: 'h1', item: 'birdbath', x: 150, y: 100 }, now), 'locked');
  throwsCode(() => placeDecor(s0, { habitId: 'h1', item: 'scarecrow', x: 22, y: 27 }, now), 'no-room');
  const s1 = placeDecor(s0, { habitId: 'h1', item: 'scarecrow', x: 150, y: 100 }, now, { id: 'd1' });
  assert.deepEqual(derive(s1, now).habits.h1.decor, [{ id: 'd1', habit: 'h1', item: 'scarecrow', x: 150, y: 100 }]);
  throwsCode(() => placeDecor(s1, { habitId: 'h1', item: 'scarecrow', x: 120, y: 110 }, now), 'already-placed');
});

test('moveDecor and removeDecor', () => {
  const now = at('2026-12-05', 18);
  const s0 = mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-05') });
  const s1 = placeDecor(s0, { habitId: 'h1', item: 'scarecrow', x: 150, y: 100 }, now, { id: 'd1' });
  const s2 = moveDecor(s1, { decorId: 'd1', x: 170, y: 110 }, now);
  assert.deepEqual([derive(s2, now).habits.h1.decor[0].x, derive(s2, now).habits.h1.decor[0].y], [170, 110]);
  const s3 = removeDecor(s2, { decorId: 'd1' }, now);
  assert.deepEqual(derive(s3, now).habits.h1.decor, []);
  assert.doesNotThrow(() => placeDecor(s3, { habitId: 'h1', item: 'scarecrow', x: 150, y: 100 }, now)); // back in the shed
  throwsCode(() => moveDecor(s3, { decorId: 'd1', x: 1, y: 1 }, now), 'no-decor');
});

test('seeds keep clear of decorations, and decorations of each other', () => {
  const view = { size: { w: 192, h: 128 }, plants: [], weeds: [], decor: [{ id: 'd1', item: 'bench', x: 50, y: 50 }] };
  assert.equal(canPlant(view, 65, 50), false); // flower 8 + bench 13 = 21
  assert.equal(canPlant(view, 72, 50), true);
  assert.equal(canPlaceDecor(view, 69, 50, 'gnome'), false); // needs 13 + 7 = 20
  assert.equal(canPlaceDecor(view, 70, 50, 'gnome'), true); // exactly 20 is enough
  assert.equal(canPlaceDecor(view, 52, 50, 'bench', 'd1'), true); // moving the bench itself
});

test('storage accepts the new events and rejects ones pointing at nothing', () => {
  const good = mkState({
    events: [
      mkCheckin('h1', '2026-12-01'),
      { t: 'transplant', id: 't1', habit: 'h1', target: 'c_h1_2026-12-01', x: 5, y: 5, day: '2026-12-09', ts: 9 },
      { t: 'decor', id: 'd1', habit: 'h1', item: 'gnome', x: 5, y: 5, ts: 10 },
      { t: 'decor-move', id: 'm1', target: 'd1', x: 6, y: 6, ts: 11 },
      { t: 'decor-remove', id: 'r1', target: 'd1', ts: 12 },
    ],
  });
  assert.doesNotThrow(() => parseImport(serialize(good)));
  const bad = mkState({ events: [{ t: 'decor-move', id: 'm1', target: 'ghost', x: 6, y: 6, ts: 11 }] });
  assert.throws(() => parseImport(serialize(bad)), /unknown decoration/);
  const badItem = mkState({ events: [{ t: 'decor', id: 'd1', habit: 'h1', item: 'statue', x: 5, y: 5, ts: 10 }] });
  assert.throws(() => parseImport(serialize(badItem)), /unknown item/);
});
