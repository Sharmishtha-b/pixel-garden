// The simulation engine. This is the heart of Pixel Garden.
//
// derive(state, now) turns the saved settings, habits and event log into the
// whole visible world: which plants exist, how far they have grown, where the
// weeds are, who is drooping. It is a PURE function: no DOM, no Date.now(),
// no Math.random(). The same state and the same `now` must always give the
// same world. Run the tests with `npm test`; tests/simulate.test.js is the
// specification, and every rule below is covered by a test.
//
// ---------------------------------------------------------------------------
// WHAT DERIVE RETURNS
//
//   {
//     today: '2026-12-05',                 // logical day of `now`
//     perfectDays: ['2026-12-01', ...],    // days every due habit was tended
//     seedsPlanted,                        // total check-ins across all gardens
//     unlocked: { flower, shrub, tree },   // which plant kinds can be planted yet (UNLOCK_AT)
//     habits: {
//       [habitId]: {
//         habitId,
//         plants: [{
//           id,            // the check-in id
//           day, x, y,     // planting day and final position (moves applied)
//           age,           // effective growing days so far
//           stage,         // 'seed' | 'sprout' | 'bud' | 'bloom' | 'mature'
//           stalled,       // a weed is within STALL_RADIUS (never true for mature)
//           drooping,      // missStreak >= DROOP_AT and not mature
//           dusty,         // missStreak >= DROOP_AT and mature
//           family,        // the species picked for this seed (defaults to the habit's)
//           kind,          // 'flower' | 'shrub' | 'tree' (decides growth speed, room and hardiness)
//           milestone,     // streak number if this check-in hit a milestone, else null
//           rare,          // 'crystal' | 'ember' | 'midnight' for about 3% of seeds, else null
//           hour, mood, note,
//           genes,         // null for now; filled in by genes.js in a later step
//         }],
//         weeds:  [{ id, day, x, y }],
//         scars:  [{ day, x, y, until, plantId }],   // only those with until >= today
//         streak,          // see "STREAKS" below
//         missStreak,      // consecutive unforgiven misses
//         totalCheckins,
//         checkedInToday,  // is there a check-in for `today`?
//         needsCheckin,    // due today and not yet tended (weekly: quota not met)
//         rainUsedThisWeek,// the free rain day was used in this logical week
//         status,          // 'drooping' > 'behind' > 'waiting' > 'weedy' > 'healthy'
//         size: { w, h },  // plotSize(totalCheckins)
//       }
//     }
//   }
//
// ---------------------------------------------------------------------------
// THE ALGORITHM
//
// Helpers you already have: resolveCheckins (events.js), logicalDay, eachDay,
// addDays, weekStart, weekdayOf (time.js), isDue (schedule.js), plotSize and
// dist (plot.js), stageForAge and isUnbloomed (growth.js), rngFor (rng.js),
// CONFIG (config.js).
//
// 1. today = logicalDay(now, settings.rolloverHour).
//    checkins = resolveCheckins(events, rolloverHour)  (sorted, moves applied).
//
// 2. For each habit, walk every logical day d from habit.createdDay to today
//    (or the day before archivedDay, if it was archived on or before today).
//    On each day, in THIS order:
//
//    a) WEEKLY CLOSE (weekly habits only, when d is a Monday):
//       the week that just ended is [d-7, d-1].
//       - Skip it if that week started before habit.createdDay (a partial first
//         week is exempt).
//       - deficit = max(0, n - checkinsThatWeek).
//       - Rain day forgives min(deficit, RAIN_DAYS_PER_WEEK) of them.
//       - The rest are misses, at most MAX_WEEKLY_MISSES. If there is at least
//         one miss, streak = 0. Register each miss (see MISS below).
//       Then reset the week's check-in count to 0 on every Monday.
//
//    b) GROW: every plant planted before d gains 1 age, unless a weed is
//       within STALL_RADIUS of it. Weeds are checked as they stand BEFORE
//       anything else happens today. (A weed created at the end of day d-1
//       therefore stalls growth on day d.)
//
//    c) If there is a check-in on d:
//         - totalCheckins++, missStreak = 0.
//         - Remove the OLDEST weed (one per check-in).
//         - STREAKS: daily and weekdays habits: if d is a due day, streak++
//           and if the new streak is in MILESTONES_DAILY the plant gets that
//           milestone. A check-in on a NON-due day (e.g. a Saturday for a
//           weekdays habit) still plants a seed but leaves the streak alone.
//           Weekly habits: count the check-in toward this week's quota; the
//           check-in that makes the count equal n does streak++ (streak means
//           consecutive weeks met) and is a milestone if the new streak is in
//           MILESTONES_WEEKLY.
//         - Add the plant at age 0.
//       Otherwise, if d is a due day, d is CLOSED (d < today) and the habit is
//       daily or weekdays:
//         - RAIN DAY: each logical week (Monday to Sunday) the first
//           RAIN_DAYS_PER_WEEK missed due days are forgiven: nothing happens,
//           the streak and missStreak are untouched.
//         - Otherwise it is a MISS: streak = 0, then register the miss.
//       Today is never a miss, it is still open.
//
//    MISS (registerMiss):
//         - missStreak++.
//         - Spawn a weed (unless there are already MAX_WEEDS). Make it
//           deterministic: rngFor(habit.seed, 'weed', day, i). If any plant is
//           not yet mature, pick one at random and place the weed within
//           STALL_RADIUS * WEED_NEAR_FACTOR of it, clamped inside the plot
//           (plotSize(totalCheckins)); otherwise anywhere in the plot. Try a
//           few candidates to keep it MIN_SPACING / 2 away from other things.
//         - If missStreak >= DEATH_AT: every plant that has not bloomed
//           (isUnbloomed(stage)) dies. Remove it and leave a scar that lasts
//           SCAR_DAYS. Mature and bloomed plants are NEVER removed.
//
// 3. After the walk, build the output. drooping/dusty are decided from the
//    final missStreak. perfectDays: every day from the earliest habit start to
//    today on which at least one non-weekly habit was due and ALL due habits
//    (created on or before that day, not archived) have a check-in.
//
// Look for a design note in the tests about why DEATH applies to buds as well
// as seeds and sprouts.
//
// ---------------------------------------------------------------------------

import { CONFIG } from './config.js';
import { rngFor, hash32 } from './rng.js';
import { logicalDay, addDays, eachDay, weekStart, weekdayOf } from './time.js';
import { isDue } from './schedule.js';
import { resolveCheckins, resolveDecor } from './events.js';
import { plotSize, dist } from './plot.js';
import { stageForAge, isFragile, kindOf } from './growth.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * About 3 in every 100 ordinary seeds grow a rare colour (crystal, ember or midnight). It is
 * decided by the check-in's id, so a plant's colour never changes. Milestone plants are gold instead.
 */
function rareFor(id, milestone) {
  if (milestone) return null;
  const n = hash32(id, 'rare');
  if ((n % 10000) / 10000 >= CONFIG.MUTATION_CHANCE) return null;
  return CONFIG.RARES[(n >>> 16) % CONFIG.RARES.length];
}

/**
 * @param {object} state  the saved state (settings, habits, events)
 * @param {Date|number} now  the current moment
 * @returns {object} the derived world (shape above)
 */
export function derive(state, now) {
  const rollover = state.settings.rolloverHour;
  const today = logicalDay(now, rollover);
  // A seed planted from NIGHT_FROM_HOUR until the day rolls over is a moon flower: it glows at night.
  const checkins = resolveCheckins(state.events, rollover)
    .map((c) => ({ ...c, moon: c.hour >= CONFIG.NIGHT_FROM_HOUR || c.hour < rollover }));

  const transplants = state.events
    .filter((e) => e.t === 'transplant')
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  const harvests = state.events
    .filter((e) => e.t === 'harvest')
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  const decor = resolveDecor(state.events);

  const habits = {};
  for (const habit of state.habits) {
    habits[habit.id] = deriveHabit(
      habit,
      checkins.filter((c) => c.habit === habit.id),
      transplants.filter((t) => t.habit === habit.id),
      harvests.filter((t) => t.habit === habit.id),
      today,
    );
    habits[habit.id].decor = decor.filter((d) => d.habit === habit.id);
  }

  // The pressed-flower album: every harvested plant, newest first, and what has been discovered.
  const views = Object.values(habits);
  const album = views.flatMap((v) => v.album).sort((a, b) => (a.pressedDay < b.pressedDay ? 1 : a.pressedDay > b.pressedDay ? -1 : 0));
  const planted = views.flatMap((v) => v.planted);
  const collection = {
    species: [...new Set(planted.map((p) => p.family))],
    rares: Object.fromEntries(CONFIG.RARES.map((r) => [r, planted.filter((p) => p.rare === r).length])),
    milestones: planted.filter((p) => p.milestone).length,
  };

  // Rare seed packets: one earned for every milestone reached, spent by planting with one.
  const packetsEarned = views.reduce((n, v) => n + v.milestonesReached, 0);
  const packetsUsed = checkins.filter((c) => c.packet).length;
  const packets = { earned: packetsEarned, used: packetsUsed, left: Math.max(0, packetsEarned - packetsUsed) };

  // Kinds unlock as the total number of seeds planted (in any garden) grows.
  const seedsPlanted = checkins.length;
  const unlocked = Object.fromEntries(
    Object.entries(CONFIG.UNLOCK_AT).map(([kind, needed]) => [kind, seedsPlanted >= needed]),
  );

  // Decorations unlock through different achievements (CONFIG.DECOR[item].unlock).
  const perfectDays = findPerfectDays(state.habits, checkins, today);
  const bestStreak = Math.max(0, ...Object.values(habits).map((v) => v.bestStreak));
  const nightCheckins = checkins.filter((c) => c.moon).length;
  const progress = { streak: bestStreak, seeds: seedsPlanted, perfect: perfectDays.length, night: nightCheckins };
  const decorUnlocked = Object.fromEntries(
    Object.entries(CONFIG.DECOR).map(([item, spec]) => [item, progress[spec.unlock.type] >= spec.unlock.n]),
  );

  return {
    today, habits, perfectDays, seedsPlanted, unlocked, progress, decorUnlocked, album, collection, packets,
  };
}

/** Replay one habit's whole history, day by day, and report how its garden looks today. */
function deriveHabit(habit, checkins, transplants, harvests, today) {
  // Harvests (pressing a grown plant into the album), applied on the day they were made.
  const harvestsByDay = new Map();
  for (const h of harvests) {
    if (!harvestsByDay.has(h.day)) harvestsByDay.set(h.day, []);
    harvestsByDay.get(h.day).push(h);
  }
  const album = [];
  const planted = [];
  let milestonesReached = 0;

  // One check-in per day at most; if the data somehow has two, the first wins.
  const byDay = new Map();
  for (const c of checkins) if (!byDay.has(c.day)) byDay.set(c.day, c);

  // Shovel moves (transplants), applied on the day they were made.
  const movesByDay = new Map();
  for (const t of transplants) {
    if (!movesByDay.has(t.day)) movesByDay.set(t.day, []);
    movesByDay.get(t.day).push(t);
  }

  // What each day was, for the calendar: tended, missed, rain, off (not due), waiting, open.
  const days = {};
  let bestStreak = 0;

  // Archived habits stop growing on the day before they were archived.
  const lastDay = habit.archivedDay && habit.archivedDay <= today ? addDays(habit.archivedDay, -1) : today;
  const quota = habit.schedule.type === 'weekly' ? habit.schedule.n : null;

  // The garden's state, updated as we walk through the days.
  let plants = [];
  const weeds = [];
  const scars = [];
  let missStreak = 0;     // consecutive unforgiven misses
  let streak = 0;         // consecutive tended due days (or weeks, for weekly habits)
  let total = 0;          // check-ins so far (decides the plot size)
  let weekCount = 0;      // check-ins so far in the current logical week
  const rainUsed = new Map(); // week start -> free rain days already used that week

  // A weed appears near a plant that is still growing, so a miss always costs something.
  function spawnWeed(day, i) {
    if (weeds.length >= CONFIG.MAX_WEEDS) return;
    const size = plotSize(total);
    const rng = rngFor(habit.seed, 'weed', day, i); // seeded: same history, same weed spot
    const growing = plants.filter((p) => stageForAge(p.age, p.kind) !== 'mature');
    let spot = null;
    for (let attempt = 0; attempt < 24; attempt++) {
      let x;
      let y;
      if (growing.length) {
        const base = growing[Math.floor(rng() * growing.length)];
        const angle = rng() * Math.PI * 2;
        const radius = rng() * CONFIG.STALL_RADIUS * CONFIG.WEED_NEAR_FACTOR;
        x = clamp(Math.round(base.x + Math.cos(angle) * radius), 0, size.w - 1);
        y = clamp(Math.round(base.y + Math.sin(angle) * radius), 0, size.h - 1);
      } else {
        x = Math.floor(rng() * size.w);
        y = Math.floor(rng() * size.h);
      }
      spot = { x, y };
      const clear = [...plants, ...weeds].every((o) => dist(o, spot) >= CONFIG.MIN_SPACING / 2);
      if (clear) break; // otherwise try again, and use the last try if none is clear
    }
    weeds.push({ id: `w_${day}_${i}`, day, x: spot.x, y: spot.y });
  }

  // Long lapses cost the plants that have not bloomed yet. Bloomed and mature ones are safe.
  function killUnbloomed(day) {
    const survivors = [];
    for (const p of plants) {
      if (isFragile(stageForAge(p.age, p.kind), p.kind)) {
        scars.push({ day, x: p.x, y: p.y, until: addDays(day, CONFIG.SCAR_DAYS), plantId: p.id });
      } else {
        survivors.push(p);
      }
    }
    plants = survivors;
  }

  function registerMiss(day, i = 0) {
    missStreak += 1;
    spawnWeed(day, i);
    if (missStreak >= CONFIG.DEATH_AT) killUnbloomed(day);
  }

  // Weekly habits are judged when a week ends, not day by day.
  function closeWeek(monday) {
    const weekBegan = addDays(monday, -7);
    if (weekBegan < habit.createdDay) return; // the partial first week is exempt
    const deficit = Math.max(0, quota - weekCount);
    if (deficit === 0) return;
    const forgiven = Math.min(deficit, CONFIG.RAIN_DAYS_PER_WEEK);
    const misses = Math.min(deficit - forgiven, CONFIG.MAX_WEEKLY_MISSES);
    if (misses > 0) streak = 0;
    for (let i = 0; i < misses; i++) registerMiss(monday, i);
  }

  // ---- The day loop: this is the whole simulation. ----
  for (const d of eachDay(habit.createdDay, lastDay)) {
    // a) A new week begins: settle the last one (weekly habits) and restart the count.
    if (weekdayOf(d) === 0) {
      if (quota !== null) closeWeek(d);
      weekCount = 0;
    }

    // b) Growth: every existing plant ages a day, unless a weed is close enough to stall it.
    for (const p of plants) {
      const stalled = weeds.some((w) => dist(w, p) <= CONFIG.STALL_RADIUS);
      if (p.day < d && !stalled) p.age += 1;
    }

    // c) What happened today?
    const c = byDay.get(d);
    if (c) {
      // Tended: plant a seed, pull one weed, and the miss streak starts over.
      total += 1;
      missStreak = 0;
      weeds.shift();
      let milestone = null;
      if (quota === null) {
        if (isDue(habit.schedule, d)) {
          streak += 1;
          if (CONFIG.MILESTONES_DAILY.includes(streak)) milestone = streak;
        } // a check-in on a non-due day (e.g. a weekend) plants a seed but leaves the streak alone
      } else {
        weekCount += 1;
        if (weekCount === quota) {
          streak += 1; // this check-in completed the week's quota
          if (CONFIG.MILESTONES_WEEKLY.includes(streak)) milestone = streak;
        }
      }
      const species = c.family ?? habit.family; // older check-ins have no plant of their own
      // A rare seed packet makes the plant rare in the colour chosen; otherwise chance decides.
      const rare = c.packet ?? rareFor(c.id, milestone);
      if (milestone) milestonesReached += 1;
      plants.push({
        id: c.id, day: d, x: c.x, y: c.y, age: 0,
        family: species, kind: kindOf(species),
        hour: c.hour, mood: c.mood, note: c.note, milestone, moon: c.moon, rare,
        watered: Boolean(c.watered),
      });
      planted.push({ family: species, rare, milestone });
      days[d] = { state: 'tended', plantId: c.id };
    } else if (quota === null && d < today && isDue(habit.schedule, d)) {
      // A closed, due day with no check-in. The first one each week is forgiven (rain day).
      const week = weekStart(d);
      const used = rainUsed.get(week) ?? 0;
      if (used < CONFIG.RAIN_DAYS_PER_WEEK) {
        rainUsed.set(week, used + 1);
        days[d] = { state: 'rain' };
      } else {
        streak = 0;
        registerMiss(d);
        days[d] = { state: 'missed' };
      }
    }
    // (Today itself is never a miss: it is still open.)
    if (!days[d]) {
      let state = 'waiting';
      if (quota !== null) state = 'open'; // weekly habits have no fixed due days
      else if (!isDue(habit.schedule, d)) state = 'off';
      days[d] = { state };
    }

    // d) Shovel moves made today take effect (only living plants can be moved).
    for (const t of movesByDay.get(d) ?? []) {
      const p = plants.find((q) => q.id === t.target);
      if (p) { p.x = t.x; p.y = t.y; }
    }

    // e) Harvests made today: the plant leaves the bed and is pressed into the album.
    for (const h of harvestsByDay.get(d) ?? []) {
      const i = plants.findIndex((q) => q.id === h.target);
      if (i < 0) continue;
      const [p] = plants.splice(i, 1);
      album.push({
        id: p.id, habitId: habit.id, family: p.family, kind: p.kind, plantedDay: p.day, pressedDay: d,
        stage: stageForAge(p.age, p.kind), mood: p.mood, note: p.note, rare: p.rare, milestone: p.milestone, moon: p.moon,
      });
    }
    bestStreak = Math.max(bestStreak, streak);
  }

  // ---- Describe the garden as it stands today. ----
  const checkedInToday = byDay.has(today);
  let needsCheckin;
  let behind = false;
  if (quota === null) {
    needsCheckin = isDue(habit.schedule, today) && !checkedInToday;
  } else {
    needsCheckin = weekCount < quota && !checkedInToday;
    const daysLeft = 7 - weekdayOf(today) - (checkedInToday ? 1 : 0);
    behind = quota - weekCount > daysLeft; // the quota can no longer be met this week
  }

  let status = 'healthy';
  if (missStreak >= CONFIG.DROOP_AT) status = 'drooping';
  else if (behind) status = 'behind';
  else if (needsCheckin) status = 'waiting';
  else if (weeds.length > 0) status = 'weedy';

  return {
    habitId: habit.id,
    plants: plants.map((p) => {
      const stage = stageForAge(p.age, p.kind);
      const mature = stage === 'mature';
      return {
        ...p,
        stage,
        stalled: !mature && weeds.some((w) => dist(w, p) <= CONFIG.STALL_RADIUS),
        drooping: missStreak >= CONFIG.DROOP_AT && !mature,
        dusty: missStreak >= CONFIG.DROOP_AT && mature,
        genes: null, // filled in by genes.js in a later step
      };
    }),
    weeds: weeds.map((w) => ({ ...w })),
    scars: scars.filter((s) => s.until >= today),
    streak,
    missStreak,
    totalCheckins: total,
    checkedInToday,
    needsCheckin,
    rainUsedThisWeek: (rainUsed.get(weekStart(today)) ?? 0) > 0,
    status,
    size: plotSize(total),
    days,
    bestStreak,
    shovelLeft: Math.max(0, CONFIG.TRANSPLANTS_PER_WEEK
      - transplants.filter((t) => t.day >= weekStart(today) && t.day <= today).length),
    album,
    planted,
    milestonesReached,
  };
}

/** Days on which every habit that was due got tended (and at least one was due). */
function findPerfectDays(habits, checkins, today) {
  if (!habits.length) return [];
  const done = new Set(checkins.map((c) => `${c.habit}@${c.day}`));
  const first = habits.reduce((min, h) => (h.createdDay < min ? h.createdDay : min), habits[0].createdDay);
  const days = [];
  for (const d of eachDay(first, today)) {
    const due = habits.filter((h) => h.createdDay <= d
      && !(h.archivedDay && h.archivedDay <= d)
      && h.schedule.type !== 'weekly'
      && isDue(h.schedule, d));
    if (due.length && due.every((h) => done.has(`${h.id}@${d}`))) days.push(d);
  }
  return days;
}
