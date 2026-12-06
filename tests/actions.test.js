import test from 'node:test';
import assert from 'node:assert/strict';
import { addHabit, archiveHabit, renameHabit, addCheckin, moveCheckin, RuleError } from '../src/core/actions.js';
import { createState } from '../src/storage/store.js';
import { addDays } from '../src/core/time.js';
import { at, mkHabit, mkCheckin, mkState } from './helpers.js';

const throwsCode = (fn, code) =>
  assert.throws(fn, (e) => e instanceof RuleError && e.code === code, `expected RuleError ${code}`);

const newHabit = (over = {}) => ({ name: 'Read', schedule: { type: 'daily' }, family: 'tulip', ...over });

test('addHabit: creates a habit with the logical creation day', () => {
  const s = addHabit(createState(), newHabit({ name: '  Read 20 pages  ' }), at('2026-12-05', 3), { id: 'h1', seed: 7 });
  assert.equal(s.habits.length, 1);
  assert.deepEqual(s.habits[0], {
    id: 'h1', name: 'Read 20 pages', schedule: { type: 'daily' }, family: 'tulip',
    seed: 7, geneVersion: 1, createdDay: '2026-12-04', archivedDay: null,
  });
});

test('addHabit: validates name, schedule and family', () => {
  const s = createState();
  throwsCode(() => addHabit(s, newHabit({ name: '   ' }), at('2026-12-05')), 'bad-name');
  throwsCode(() => addHabit(s, newHabit({ name: 'x'.repeat(41) }), at('2026-12-05')), 'bad-name');
  throwsCode(() => addHabit(s, newHabit({ schedule: { type: 'weekly', n: 9 } }), at('2026-12-05')), 'bad-schedule');
  throwsCode(() => addHabit(s, newHabit({ family: 'cactus' }), at('2026-12-05')), 'bad-family');
});

test('addHabit: at most 5 active gardens, archived ones do not count', () => {
  let s = createState();
  for (let i = 0; i < 5; i++) s = addHabit(s, newHabit({ name: `H${i}` }), at('2026-12-05'), { id: `h${i}`, seed: i });
  throwsCode(() => addHabit(s, newHabit(), at('2026-12-05')), 'too-many-habits');
  s = archiveHabit(s, 'h0', at('2026-12-06'));
  assert.doesNotThrow(() => addHabit(s, newHabit(), at('2026-12-06')));
});

test('archiveHabit: keeps events, records the day', () => {
  const s0 = mkState({ habits: [mkHabit()] });
  const s1 = archiveHabit(s0, 'h1', at('2026-12-06', 12));
  assert.equal(s1.habits[0].archivedDay, '2026-12-06');
  assert.equal(s0.habits[0].archivedDay, null);
  throwsCode(() => archiveHabit(s0, 'nope', at('2026-12-06')), 'no-habit');
});

test('renameHabit: trims, validates and keeps history', () => {
  const s0 = mkState({ events: [] });
  const s1 = renameHabit(s0, 'h1', '  Read more  ');
  assert.equal(s1.habits[0].name, 'Read more');
  assert.equal(s0.habits[0].name, 'Read');
  throwsCode(() => renameHabit(s0, 'h1', '   '), 'bad-name');
  throwsCode(() => renameHabit(s0, 'nope', 'x'), 'no-habit');
});

test('addCheckin: the day always comes from "now", never from the caller', () => {
  const s = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 3, 30), { id: 'c1' });
  assert.equal(s.events[0].day, '2026-12-04'); // 3:30am still belongs to the previous logical day
  const s2 = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 4, 0), { id: 'c1' });
  assert.equal(s2.events[0].day, '2026-12-05');
  assert.equal(s2.events[0].hour, 4);
});

test('addCheckin: each seed records its own flower, defaulting to the garden\'s', () => {
  const plain = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05'));
  assert.equal(plain.events[0].family, 'tulip'); // the habit's own flower
  const picked = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10, family: 'poppy' }, at('2026-12-05'));
  assert.equal(picked.events[0].family, 'poppy');
  throwsCode(() => addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10, family: 'cactus' }, at('2026-12-05')), 'bad-family');
});

test('addCheckin: shrubs unlock after 10 seeds and trees after 30', () => {
  // `n` earlier seeds, one per day from Nov 1, in a garden that began then.
  const withSeeds = (n) => mkState({
    habits: [mkHabit({ createdDay: '2026-11-01' })],
    events: Array.from({ length: n }, (_, i) => mkCheckin('h1', addDays('2026-11-01', i))),
  });
  const plant = (state, family) => addCheckin(state, { habitId: 'h1', x: 10, y: 10, family }, at('2026-12-05'));
  throwsCode(() => plant(withSeeds(9), 'rosebush'), 'locked');
  assert.doesNotThrow(() => plant(withSeeds(10), 'rosebush'));
  throwsCode(() => plant(withSeeds(29), 'cherry'), 'locked');
  assert.doesNotThrow(() => plant(withSeeds(30), 'cherry'));
  assert.doesNotThrow(() => plant(withSeeds(0), 'daisy')); // flowers are always open
  throwsCode(() => plant(withSeeds(30), 'cactus'), 'bad-family');
});

test('addCheckin: one seed per habit per day', () => {
  const s = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 9), { id: 'c1' });
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: 40, y: 40 }, at('2026-12-05', 20)), 'already-checked-in');
  assert.doesNotThrow(() => addCheckin(s, { habitId: 'h1', x: 40, y: 40 }, at('2026-12-06', 9)));
});

test('addCheckin: refuses when the clock goes behind the last check-in', () => {
  const s = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 9), { id: 'c1' });
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: 40, y: 40 }, at('2026-12-03', 9)), 'clock-backwards');
});

test('addCheckin: stays inside the plot', () => {
  const s = mkState();
  assert.doesNotThrow(() => addCheckin(s, { habitId: 'h1', x: 191, y: 127 }, at('2026-12-05')));
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: 192, y: 10 }, at('2026-12-05')), 'out-of-bounds');
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: -1, y: 10 }, at('2026-12-05')), 'out-of-bounds');
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: 10.5, y: 10 }, at('2026-12-05')), 'out-of-bounds');
});

test('addCheckin: validates mood and note, trims the note', () => {
  const s = mkState();
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: 1, y: 1, mood: 5 }, at('2026-12-05')), 'bad-mood');
  throwsCode(() => addCheckin(s, { habitId: 'h1', x: 1, y: 1, note: 'x'.repeat(281) }, at('2026-12-05')), 'bad-note');
  const ok = addCheckin(s, { habitId: 'h1', x: 1, y: 1, mood: 3, note: '  felt good  ' }, at('2026-12-05'));
  assert.equal(ok.events[0].note, 'felt good');
  assert.equal(ok.events[0].mood, 3);
  const blank = addCheckin(s, { habitId: 'h1', x: 1, y: 1, note: '   ' }, at('2026-12-05'));
  assert.equal(blank.events[0].note, null);
});

test('addCheckin: unknown or archived habits are refused', () => {
  throwsCode(() => addCheckin(mkState(), { habitId: 'nope', x: 1, y: 1 }, at('2026-12-05')), 'no-habit');
  const archived = mkState({ habits: [mkHabit({ archivedDay: '2026-12-03' })] });
  throwsCode(() => addCheckin(archived, { habitId: 'h1', x: 1, y: 1 }, at('2026-12-05')), 'no-habit');
});

test('actions never mutate the state they are given', () => {
  const s0 = mkState();
  const frozen = JSON.stringify(s0);
  addCheckin(s0, { habitId: 'h1', x: 1, y: 1 }, at('2026-12-05'));
  assert.equal(JSON.stringify(s0), frozen);
});

test('moveCheckin: allowed on the same logical day, including just after midnight', () => {
  const s = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 23), { id: 'c1' });
  const moved = moveCheckin(s, { checkinId: 'c1', x: 50, y: 50 }, at('2026-12-06', 1), { id: 'm1' });
  assert.equal(moved.events.at(-1).t, 'move');
  assert.deepEqual([moved.events.at(-1).x, moved.events.at(-1).y], [50, 50]);
});

test('moveCheckin: refused once the day has closed', () => {
  const s = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 9), { id: 'c1' });
  throwsCode(() => moveCheckin(s, { checkinId: 'c1', x: 50, y: 50 }, at('2026-12-06', 4, 0)), 'day-closed');
  throwsCode(() => moveCheckin(s, { checkinId: 'nope', x: 50, y: 50 }, at('2026-12-05', 10)), 'no-checkin');
  throwsCode(() => moveCheckin(s, { checkinId: 'c1', x: 500, y: 50 }, at('2026-12-05', 10)), 'out-of-bounds');
});
