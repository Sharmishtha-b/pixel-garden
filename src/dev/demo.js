// Demo mode (?demo): a believable 60-day history generated from fixed seeds, so the
// garden can be shown, and scrubbed through time, without waiting real days.
// Nothing here is saved to localStorage.

import { createState } from '../storage/store.js';
import { logicalDay, addDays, eachDay, weekdayOf } from '../core/time.js';
import { isDue } from '../core/schedule.js';
import { plotSize, dist, spacingBetween } from '../core/plot.js';
import { kindOf } from '../core/growth.js';
import { rngFor } from '../core/rng.js';
import { CONFIG } from '../core/config.js';

const DEMO_DAYS = 60;

const NOTES = ['Finally finished that chapter', 'Tired but did it', 'Felt easy today', 'Rainy, stayed in', 'Best one this week'];
const SHRUBS = ['hydrangea', 'rosebush', 'berrybush'];
const TREES = ['cherry', 'apple', 'pine'];

// Each demo garden mixes several flowers, the way a real one would if you pick a seed each day.
const POOLS = {
  h_read: ['tulip', 'tulip', 'daisy', 'cosmos', 'poppy', 'tulip'],
  h_run: ['daisy', 'sunflower', 'lily', 'daisy', 'sunflower'],
  h_code: ['lavender', 'bellflower', 'lavender', 'cosmos'],
};

function tsAt(day, hour) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hour, 0, 0, 0).getTime();
}

export function buildDemoState(now) {
  const today = logicalDay(now, CONFIG.DEFAULT_ROLLOVER_HOUR);
  const start = addDays(today, -(DEMO_DAYS - 1));
  const state = createState();

  const habits = [
    { id: 'h_read', name: 'Read 20 pages', schedule: { type: 'daily' }, family: 'tulip', seed: 101 },
    { id: 'h_run', name: 'Morning run', schedule: { type: 'weekdays' }, family: 'daisy', seed: 202 },
    { id: 'h_code', name: 'Practice code', schedule: { type: 'weekly', n: 3 }, family: 'lavender', seed: 303 },
  ].map((h) => ({ ...h, geneVersion: 1, createdDay: start, archivedDay: null }));

  // A few decorations, placed on the first day so plants grow around them.
  const DECOR = {
    h_read: [['scarecrow', 150, 44], ['birdbath', 40, 104]],
    h_run: [['gnome', 28, 34]],
    h_code: [['bench', 96, 112], ['lantern', 172, 30]],
  };
  const events = [];
  for (const habit of habits) {
    const rng = rngFor('demo', habit.id);
    const placed = [];
    for (const [item, x, y] of DECOR[habit.id]) {
      events.push({ t: 'decor', id: `d_${habit.id}_${item}`, habit: habit.id, item, x, y, ts: tsAt(start, 9) });
      placed.push({ x, y, kind: 'tree' }); // keep plants a generous distance away
    }
    let n = 0;
    let index = 0;
    for (const day of eachDay(start, today)) {
      index += 1;
      let done;
      if (habit.id === 'h_read') done = rng() < 0.9;
      else if (habit.id === 'h_run') done = isDue(habit.schedule, day) && rng() < 0.82 && !(index > 28 && index < 36);
      else done = [1, 3, 5].includes(weekdayOf(day)) && rng() < 0.8;
      if (day === today && habit.id !== 'h_read') done = false; // leave some gardens waiting today
      if (!done) continue;

      // Mostly flowers, with the odd shrub once 10 seeds are in and the odd tree after 30.
      const pool = POOLS[habit.id];
      const roll = rng();
      let species = pool[Math.floor(rng() * pool.length)];
      if (n >= 30 && roll < 0.1) species = TREES[Math.floor(rng() * TREES.length)];
      else if (n >= 10 && roll < 0.3) species = SHRUBS[Math.floor(rng() * SHRUBS.length)];
      const kind = kindOf(species);

      const size = plotSize(n);
      let spot = null;
      for (let attempt = 0; attempt < 80 && !spot; attempt++) {
        const cand = { x: 6 + Math.floor(rng() * (size.w - 12)), y: 18 + Math.floor(rng() * (size.h - 22)), kind };
        if (placed.every((p) => dist(p, cand) >= spacingBetween(kind, p.kind))) spot = cand;
      }
      if (!spot) continue;
      placed.push(spot);
      n += 1;
      // Some seeds go in late at night (moon flowers); most carry a mood; a few have a note.
      const hour = rng() < 0.2 ? 22 : 20;
      const mood = rng() < 0.6 ? Math.floor(rng() * 5) : null;
      const note = rng() < 0.12 ? NOTES[Math.floor(rng() * NOTES.length)] : null;
      events.push({
        t: 'checkin', id: `c_${habit.id}_${day}`, habit: habit.id, day, ts: tsAt(day, hour),
        x: spot.x, y: spot.y, family: species, mood, note, hour,
      });
    }
  }
  return { ...state, habits, events };
}
