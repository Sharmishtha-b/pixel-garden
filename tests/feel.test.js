// Phase 2 rules: the sky (time of day, season, weather), moods and notes, moon flowers.

import test from 'node:test';
import assert from 'node:assert/strict';
import { timeOfDay, seasonOf, weatherFor } from '../src/core/world.js';
import { derive } from '../src/core/simulate.js';
import { annotateCheckin, addCheckin, RuleError } from '../src/core/actions.js';
import { resolveCheckins } from '../src/core/events.js';
import { parseImport, serialize } from '../src/storage/store.js';
import { at, mkHabit, mkCheckin, mkState, checkinsEvery } from './helpers.js';

const throwsCode = (fn, code) =>
  assert.throws(fn, (e) => e instanceof RuleError && e.code === code, `expected RuleError ${code}`);

test('timeOfDay: dawn 5-7, day 7-17, dusk 17-20, night otherwise', () => {
  const tod = (h) => timeOfDay(at('2026-12-05', h));
  assert.deepEqual([4, 5, 6, 7, 12, 16, 17, 19, 20, 23, 0].map(tod),
    ['night', 'dawn', 'dawn', 'day', 'day', 'day', 'dusk', 'dusk', 'night', 'night', 'night']);
});

test('seasonOf: meteorological seasons, flipped in the south', () => {
  assert.equal(seasonOf('2026-12-05'), 'winter');
  assert.equal(seasonOf('2026-03-01'), 'spring');
  assert.equal(seasonOf('2026-07-15'), 'summer');
  assert.equal(seasonOf('2026-10-31'), 'autumn');
  assert.equal(seasonOf('2026-12-05', 'south'), 'summer');
});

test('weatherFor: follows the last week of tending', () => {
  const steady = derive(mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-08') }), at('2026-12-09'));
  assert.equal(weatherFor(steady), 'sunny');
  const halfway = derive(mkState({
    events: ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-06', '2026-12-08'].map((d) => mkCheckin('h1', d)),
  }), at('2026-12-09'));
  assert.equal(weatherFor(halfway), 'cloudy');
  const quiet = derive(mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-04') }), at('2026-12-09'));
  assert.equal(weatherFor(quiet), 'rain'); // the last three due days were all untended
  assert.equal(weatherFor(derive(mkState({ habits: [] }), at('2026-12-09'))), 'sunny');
});

test('annotate: mood and note can be set on the day of planting only', () => {
  const s0 = addCheckin(mkState(), { habitId: 'h1', x: 10, y: 10 }, at('2026-12-05', 9), { id: 'c1' });
  const s1 = annotateCheckin(s0, { checkinId: 'c1', mood: 4, note: '  great read  ' }, at('2026-12-05', 22));
  const plant = derive(s1, at('2026-12-05', 23)).habits.h1.plants[0];
  assert.equal(plant.mood, 4);
  assert.equal(plant.note, 'great read');
  throwsCode(() => annotateCheckin(s0, { checkinId: 'c1', mood: 1 }, at('2026-12-06', 9)), 'day-closed');
  throwsCode(() => annotateCheckin(s0, { checkinId: 'c1', mood: 7 }, at('2026-12-05', 10)), 'bad-mood');
  throwsCode(() => annotateCheckin(s0, { checkinId: 'nope', mood: 1 }, at('2026-12-05', 10)), 'no-checkin');
});

test('annotate: the latest note on the day wins; a late one is ignored', () => {
  const c = mkCheckin('h1', '2026-12-05');
  const a1 = { t: 'annotate', id: 'a1', checkin: c.id, mood: 1, note: 'first', ts: at('2026-12-05', 13).getTime() };
  const a2 = { t: 'annotate', id: 'a2', checkin: c.id, mood: 3, note: 'second', ts: at('2026-12-05', 14).getTime() };
  const late = { t: 'annotate', id: 'a3', checkin: c.id, mood: 0, note: 'late', ts: at('2026-12-06', 12).getTime() };
  const [out] = resolveCheckins([late, a2, c, a1]);
  assert.deepEqual([out.mood, out.note], [3, 'second']);
  assert.doesNotThrow(() => parseImport(serialize(mkState({ events: [c, a1, a2] }))));
  assert.throws(() => parseImport(serialize(mkState({ events: [a1] }))), /unknown check-in/);
});

test('moon flowers: seeds planted late at night glow, and count toward the lantern', () => {
  const events = [
    mkCheckin('h1', '2026-12-01', { hour: 22 }),
    mkCheckin('h1', '2026-12-02', { hour: 2 }), // after midnight, before the 4am rollover
    mkCheckin('h1', '2026-12-03', { hour: 12 }),
  ];
  const w = derive(mkState({ events }), at('2026-12-03', 13));
  assert.deepEqual(w.habits.h1.plants.map((p) => p.moon), [true, true, false]);
  assert.equal(w.progress.night, 2);
});

test('habit helpers still work with the sky rules (no garden means calm weather)', () => {
  const w = derive(mkState({ habits: [mkHabit({ createdDay: '2026-12-09' })] }), at('2026-12-09'));
  assert.equal(weatherFor(w), 'sunny');
});

import { sunFor, moonFor, TOD_HOURS } from '../src/core/world.js';

test('sunFor: rises low on the left, high at noon, sets low on the right', () => {
  const dawn = sunFor(TOD_HOURS.dawn);
  const noon = sunFor(12.5);
  const dusk = sunFor(TOD_HOURS.dusk);
  assert.ok(dawn.up && noon.up && dusk.up);
  assert.ok(dawn.x < 0.2 && dusk.x > 0.8);
  assert.ok(dawn.height < 0.3 && dusk.height < 0.4 && noon.height > 0.95);
  assert.equal(dawn.dir, 1); // morning shadows point away from the east, to the right
  assert.equal(dusk.dir, -1);
  assert.ok(dawn.len > noon.len); // low sun, long shadows
  assert.equal(sunFor(23).up, false);
});

test('moonFor: up from 8pm to 5am, highest around half past midnight', () => {
  assert.equal(moonFor(12).up, false);
  assert.ok(moonFor(23).up && moonFor(2).up);
  assert.ok(moonFor(0.5).height > 0.95);
});

import { CONFIG as CFG } from '../src/core/config.js';

test('rare plants: about 3 in 100 seeds, fixed per seed, never on milestone plants', () => {
  const events = checkinsEvery('h1', '2025-01-01', '2026-02-04'); // 400 days
  const state = mkState({ habits: [mkHabit({ createdDay: '2025-01-01' })], events });
  const plants = derive(state, at('2026-02-04')).habits.h1.plants;
  const rare = plants.filter((p) => p.rare);
  const share = rare.length / plants.length;
  assert.ok(share > 0.01 && share < 0.06, `rare share ${share}`);
  assert.ok(rare.every((p) => CFG.RARES.includes(p.rare)));
  assert.ok(plants.filter((p) => p.milestone).every((p) => p.rare === null));
  const again = derive(state, at('2026-02-04')).habits.h1.plants;
  assert.deepEqual(again.map((p) => p.rare), plants.map((p) => p.rare));
});
