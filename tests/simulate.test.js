// The specification for derive(). Each test is one rule from SPEC.md.
// Calendar for reference (2026): Dec 1 Tue, Dec 5 Sat, Dec 7 Mon. Weeks run Mon to Sun.

import test from 'node:test';
import assert from 'node:assert/strict';
import { derive } from '../src/core/simulate.js';
import { CONFIG } from '../src/core/config.js';
import { dist } from '../src/core/plot.js';
import { at, mkHabit, mkCheckin, mkState, checkinsEvery } from './helpers.js';

/** Derive one habit ('h1') on a given day at noon and return its view. */
function view(events, day, habit = {}, hour = 12) {
  return derive(mkState({ habits: [mkHabit(habit)], events }), at(day, hour)).habits.h1;
}

const plantOn = (v, day) => v.plants.find((p) => p.id === `c_h1_${day}`);

// ---------------------------------------------------------------- basics

test('with no habits the world is empty', () => {
  const w = derive(mkState({ habits: [] }), at('2026-12-05'));
  assert.deepEqual(w, {
    today: '2026-12-05',
    habits: {},
    perfectDays: [],
    seedsPlanted: 0,
    unlocked: { flower: true, shrub: false, tree: false },
    progress: { streak: 0, seeds: 0, perfect: 0, night: 0 },
    decorUnlocked: { scarecrow: false, birdbath: false, bench: false, lantern: false, gnome: false },
    album: [],
    collection: { species: [], rares: { crystal: 0, ember: 0, midnight: 0 }, milestones: 0 },
    packets: { earned: 0, used: 0, left: 0 },
  });
});

test('today is the logical day: before 4am still counts as yesterday', () => {
  assert.equal(derive(mkState({ habits: [] }), at('2026-12-05', 3, 30)).today, '2026-12-04');
});

test('a check-in plants a seed at the chosen spot', () => {
  const v = view([mkCheckin('h1', '2026-12-01', { x: 30, y: 40 })], '2026-12-01');
  assert.equal(v.plants.length, 1);
  assert.deepEqual(
    { stage: v.plants[0].stage, age: v.plants[0].age, x: v.plants[0].x, y: v.plants[0].y },
    { stage: 'seed', age: 0, x: 30, y: 40 },
  );
  assert.equal(v.checkedInToday, true);
  assert.equal(v.needsCheckin, false);
  assert.equal(v.streak, 1);
  assert.equal(v.missStreak, 0);
  assert.equal(v.totalCheckins, 1);
  assert.equal(v.status, 'healthy');
});

test('an untended day that is still open is waiting, never a miss', () => {
  const v = view([], '2026-12-01');
  assert.equal(v.needsCheckin, true);
  assert.equal(v.status, 'waiting');
  assert.equal(v.missStreak, 0);
  assert.equal(v.weeds.length, 0);
});

test('each plant keeps the flower picked for its seed, defaulting to the garden\'s', () => {
  const events = [
    mkCheckin('h1', '2026-12-01', { family: 'poppy' }),
    mkCheckin('h1', '2026-12-02'), // no flower recorded: older data
  ];
  const v = view(events, '2026-12-02');
  assert.equal(plantOn(v, '2026-12-01').family, 'poppy');
  assert.equal(plantOn(v, '2026-12-02').family, 'tulip');
});

test('plants carry their kind, and the world reports which kinds are unlocked', () => {
  const events = [
    mkCheckin('h1', '2026-12-01', { family: 'rosebush' }),
    mkCheckin('h1', '2026-12-02', { family: 'cherry' }),
    mkCheckin('h1', '2026-12-03'),
  ];
  const w = derive(mkState({ events }), at('2026-12-03'));
  const plants = w.habits.h1.plants;
  assert.deepEqual(plants.map((p) => p.kind), ['shrub', 'tree', 'flower']);
  assert.equal(w.seedsPlanted, 3);
  assert.deepEqual(w.unlocked, { flower: true, shrub: false, tree: false });

  const many = checkinsEvery('h1', '2026-11-01', '2026-12-05'); // 35 seeds
  const w2 = derive(mkState({ habits: [mkHabit({ createdDay: '2026-11-01' })], events: many }), at('2026-12-05'));
  assert.deepEqual(w2.unlocked, { flower: true, shrub: true, tree: true });
});

test('shrubs and trees take longer to mature than flowers', () => {
  const species = { h1: 'tulip', h2: 'hydrangea', h3: 'apple' };
  const habits = Object.keys(species).map((id) => mkHabit({ id }));
  const events = Object.keys(species).flatMap((id) =>
    checkinsEvery(id, '2026-12-01', '2026-12-09').map((e, i) => (i === 0 ? { ...e, family: species[id] } : e)));
  const w = derive(mkState({ habits, events }), at('2026-12-09')); // the first seed is 8 days old
  const first = (id) => w.habits[id].plants.find((p) => p.id === `c_${id}_2026-12-01`);
  assert.equal(first('h1').stage, 'mature'); // flowers mature at 8 days
  assert.equal(first('h2').stage, 'bud'); // shrubs: 5 to 9 days is a bud
  assert.equal(first('h3').stage, 'sprout'); // trees: 3 to 9 days is a sapling
});

test('a half-grown tree survives a long lapse that would kill a flower of the same age', () => {
  // 12 tended days, then nothing. By then the first plant is a tree at bud stage (age 10 or more).
  const events = checkinsEvery('h1', '2026-12-01', '2026-12-12').map((e, i) => (i === 0 ? { ...e, family: 'apple' } : e));
  const v = view(events, '2026-12-30');
  assert.ok(v.missStreak >= CONFIG.DEATH_AT);
  const tree = plantOn(v, '2026-12-01');
  assert.ok(tree, 'the tree must survive');
  assert.equal(tree.kind, 'tree');
  assert.notEqual(tree.stage, 'seed');
  assert.notEqual(tree.stage, 'sprout');
});

test('a tree seedling dies in a long lapse, like any young plant', () => {
  const events = [mkCheckin('h1', '2026-12-03', { family: 'apple' })];
  const v = view(events, '2026-12-10', { createdDay: '2026-12-03' });
  assert.equal(v.plants.length, 0);
  assert.equal(v.scars.length, 1);
});

test('a moved seed shows at its final position', () => {
  const c = mkCheckin('h1', '2026-12-01', { x: 10, y: 10 });
  const move = { t: 'move', id: 'm1', checkin: c.id, x: 50, y: 60, ts: at('2026-12-01', 18).getTime() };
  const v = view([c, move], '2026-12-01', {}, 18);
  assert.deepEqual([v.plants[0].x, v.plants[0].y], [50, 60]);
});

// ---------------------------------------------------------------- growth

test('growth: seed, sprout, bud, bloom, mature as real days pass', () => {
  const expected = [
    ['2026-12-01', 0, 'seed'],
    ['2026-12-02', 1, 'sprout'],
    ['2026-12-03', 2, 'bud'],
    ['2026-12-04', 3, 'bud'],
    ['2026-12-05', 4, 'bloom'],
    ['2026-12-08', 7, 'bloom'],
    ['2026-12-09', 8, 'mature'],
  ];
  for (const [day, age, stage] of expected) {
    const v = view(checkinsEvery('h1', '2026-12-01', day), day);
    const first = plantOn(v, '2026-12-01');
    assert.deepEqual([first.age, first.stage], [age, stage], `on ${day}`);
  }
});

test('plots grow with use: 35 check-ins earns the second plot size', () => {
  const v = view(checkinsEvery('h1', '2026-11-01', '2026-12-05'), '2026-12-05', { createdDay: '2026-11-01' });
  assert.equal(v.totalCheckins, 35);
  assert.deepEqual(v.size, { w: 224, h: 144 });
});

// ---------------------------------------------------------------- streaks and milestones

test('daily streak counts tended days; the 5th plants a milestone flower', () => {
  const v = view(checkinsEvery('h1', '2026-12-01', '2026-12-05'), '2026-12-05');
  assert.equal(v.streak, 5);
  assert.equal(plantOn(v, '2026-12-05').milestone, 5);
  assert.equal(plantOn(v, '2026-12-04').milestone, null);
});

// ---------------------------------------------------------------- rain day and misses

test('the first missed day each week is forgiven by a rain day', () => {
  const v = view([mkCheckin('h1', '2026-12-01')], '2026-12-03'); // Dec 2 missed
  assert.equal(v.missStreak, 0);
  assert.equal(v.weeds.length, 0);
  assert.equal(v.streak, 1); // the streak survives a rain day
  assert.equal(v.rainUsedThisWeek, true);
});

test('the second miss in a week is real: a weed appears and the streak resets', () => {
  const v = view([mkCheckin('h1', '2026-12-01')], '2026-12-04'); // Dec 2 forgiven, Dec 3 missed
  assert.equal(v.missStreak, 1);
  assert.equal(v.weeds.length, 1);
  assert.equal(v.streak, 0);
});

test('a weed spawns near a growing plant and stalls it', () => {
  const v = view([mkCheckin('h1', '2026-12-01')], '2026-12-04');
  assert.ok(dist(v.weeds[0], v.plants[0]) <= CONFIG.STALL_RADIUS);
  assert.equal(v.plants[0].stalled, true);
  assert.equal(v.plants[0].age, 2); // grew on Dec 2 and 3, stalled on Dec 4
});

test('a stalled plant stays frozen while the weed stays', () => {
  const a = view([mkCheckin('h1', '2026-12-01')], '2026-12-05');
  const b = view([mkCheckin('h1', '2026-12-01')], '2026-12-06');
  assert.equal(a.plants[0].age, 2);
  assert.equal(b.plants[0].age, 2);
  assert.equal(b.plants[0].stage, 'bud');
});

test('two misses make plants droop and the garden shows it', () => {
  const v = view([mkCheckin('h1', '2026-12-01')], '2026-12-05');
  assert.equal(v.missStreak, 2);
  assert.equal(v.plants[0].drooping, true);
  assert.equal(v.status, 'drooping');
  assert.equal(v.weeds.length, 2);
});

test('checking in clears one weed, resets the miss streak and starts a new streak', () => {
  const events = [mkCheckin('h1', '2026-12-01'), mkCheckin('h1', '2026-12-04')];
  const v = view(events, '2026-12-04');
  assert.equal(v.weeds.length, 0);
  assert.equal(v.missStreak, 0);
  assert.equal(v.plants.length, 2);
  assert.equal(v.streak, 1);
});

test('drooping goes away the moment you check in again', () => {
  const events = [mkCheckin('h1', '2026-12-01'), mkCheckin('h1', '2026-12-05')];
  const v = view(events, '2026-12-05'); // two misses, then back
  assert.equal(v.missStreak, 0);
  assert.ok(v.plants.every((p) => !p.drooping));
});

test('a new logical week brings a fresh rain day, but forgiveness does not reset the miss streak', () => {
  // Dec 2 forgiven (week 1). Dec 3, 4, 5, 6 are misses 1 to 4. Dec 7 (Monday) is forgiven (week 2).
  const v = view([mkCheckin('h1', '2026-12-01')], '2026-12-08');
  assert.equal(v.missStreak, 4);
  assert.equal(v.weeds.length, 4);
});

// ---------------------------------------------------------------- death and never-die

test('after 4 misses, plants that have not bloomed die and leave a scar', () => {
  // Habit created and planted Dec 3. Dec 4 forgiven (rain), Dec 5 and 6 misses, Dec 7 (new week) forgiven,
  // Dec 8 is miss 3, Dec 9 is miss 4. "Now" is noon, so a day only counts once it has closed.
  const h = { createdDay: '2026-12-03' };
  const before = view([mkCheckin('h1', '2026-12-03')], '2026-12-09', h);
  assert.equal(before.missStreak, 3);
  assert.equal(before.plants.length, 1);
  assert.equal(before.plants[0].stage, 'bud'); // design note: a stalled bud is exactly what dies next

  const after = view([mkCheckin('h1', '2026-12-03')], '2026-12-10', h);
  assert.equal(after.missStreak, 4);
  assert.equal(after.plants.length, 0);
  assert.equal(after.scars.length, 1);
  assert.equal(after.scars[0].day, '2026-12-09');
});

test('scars fade after SCAR_DAYS', () => {
  const events = [mkCheckin('h1', '2026-12-03')];
  const h = { createdDay: '2026-12-03' };
  assert.equal(view(events, '2026-12-12', h).scars.length, 1); // died Dec 9, until Dec 12
  assert.equal(view(events, '2026-12-13', h).scars.length, 0);
});

test('mature flowers never die, they just gather dust', () => {
  const events = checkinsEvery('h1', '2026-12-01', '2026-12-09'); // first plant is mature on Dec 9
  const v = view(events, '2026-12-20');
  assert.equal(v.missStreak, 8);
  const first = plantOn(v, '2026-12-01');
  assert.ok(first, 'the first plant must survive a long lapse');
  assert.equal(first.stage, 'mature');
  assert.equal(first.dusty, true);
  assert.equal(first.drooping, false);
});

test('weeds are capped per plot', () => {
  const v = view([mkCheckin('h1', '2026-12-01')], '2026-12-30');
  assert.equal(v.weeds.length, CONFIG.MAX_WEEDS);
});

// ---------------------------------------------------------------- schedules

test('weekdays habit: weekends are not due, so they are never misses', () => {
  const h = { schedule: { type: 'weekdays' }, createdDay: '2026-12-04' }; // Friday
  const v = view([mkCheckin('h1', '2026-12-04')], '2026-12-07', h); // Monday morning-ish
  assert.equal(v.missStreak, 0);
  assert.equal(v.streak, 1);
  assert.equal(v.needsCheckin, true);
});

test('weekdays habit: a missed Monday uses the new week\'s rain day', () => {
  const h = { schedule: { type: 'weekdays' }, createdDay: '2026-12-04' };
  const v = view([mkCheckin('h1', '2026-12-04')], '2026-12-08', h); // Dec 7 missed
  assert.equal(v.missStreak, 0);
  assert.equal(v.streak, 1);
});

test('weekdays habit: a weekend check-in plants a seed but leaves the streak alone', () => {
  const h = { schedule: { type: 'weekdays' }, createdDay: '2026-12-04' };
  const v = view([mkCheckin('h1', '2026-12-04'), mkCheckin('h1', '2026-12-05')], '2026-12-05', h);
  assert.equal(v.plants.length, 2);
  assert.equal(v.streak, 1);
});

test('weekly habit: a short week is forgiven once, then costs a miss', () => {
  const h = { schedule: { type: 'weekly', n: 2 }, createdDay: '2026-11-30' };
  const events = [mkCheckin('h1', '2026-11-30')];
  const week1 = view(events, '2026-12-07', h); // week of Nov 30 closed: done 1 of 2, forgiven
  assert.equal(week1.missStreak, 0);
  assert.equal(week1.weeds.length, 0);
  const week2 = view(events, '2026-12-14', h); // week of Dec 7 closed: done 0 of 2, one forgiven, one miss
  assert.equal(week2.missStreak, 1);
  assert.equal(week2.weeds.length, 1);
  assert.equal(week2.streak, 0);
});

test('weekly habit: "behind" once the remaining days cannot meet the quota', () => {
  const h = { schedule: { type: 'weekly', n: 3 }, createdDay: '2026-12-07' };
  assert.equal(view([], '2026-12-11', h).status, 'waiting'); // Friday: 3 days left, 3 needed
  assert.equal(view([], '2026-12-12', h).status, 'behind'); // Saturday: 2 days left, 3 needed
});

test('weekly habit: streak counts consecutive weeks met; week 2 is a milestone', () => {
  const h = { schedule: { type: 'weekly', n: 1 }, createdDay: '2026-11-30' };
  const events = [mkCheckin('h1', '2026-11-30'), mkCheckin('h1', '2026-12-07')];
  const v = view(events, '2026-12-07', h);
  assert.equal(v.streak, 2);
  assert.equal(plantOn(v, '2026-12-07').milestone, 2);
  assert.equal(plantOn(v, '2026-11-30').milestone, null);
});

// ---------------------------------------------------------------- the world

test('a perfect day is one where every due habit was tended', () => {
  const habits = [mkHabit({ id: 'h1' }), mkHabit({ id: 'h2', name: 'Run' })];
  const events = [
    mkCheckin('h1', '2026-12-01'), mkCheckin('h2', '2026-12-01'),
    mkCheckin('h1', '2026-12-02'),
  ];
  const w = derive(mkState({ habits, events }), at('2026-12-03'));
  assert.deepEqual(w.perfectDays, ['2026-12-01']);
});

// ---------------------------------------------------------------- the contract

test('derive is deterministic and ignores event order', () => {
  const events = [mkCheckin('h1', '2026-12-01'), mkCheckin('h1', '2026-12-04'), mkCheckin('h1', '2026-12-09')];
  const state = mkState({ events });
  const a = derive(state, at('2026-12-20'));
  const b = derive(state, at('2026-12-20'));
  const c = derive(mkState({ events: [...events].reverse() }), at('2026-12-20'));
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
});

test('derive never mutates the state it is given', () => {
  const state = mkState({ events: checkinsEvery('h1', '2026-12-01', '2026-12-04') });
  const before = JSON.stringify(state);
  derive(state, at('2026-12-20'));
  assert.equal(JSON.stringify(state), before);
});
