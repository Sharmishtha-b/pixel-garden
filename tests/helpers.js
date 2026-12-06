// Builders shared by the tests. Dates are built from local components so the
// tests behave the same in any time zone.

import { createState } from '../src/storage/store.js';
import { eachDay } from '../src/core/time.js';

/** A local Date on a logical-day string at a given hour (default noon). */
export function at(day, hour = 12, minute = 0) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute, 0, 0);
}

export function mkHabit(over = {}) {
  return {
    id: 'h1',
    name: 'Read',
    schedule: { type: 'daily' },
    family: 'tulip',
    seed: 1234,
    geneVersion: 1,
    createdDay: '2026-12-01',
    archivedDay: null,
    ...over,
  };
}

export function mkCheckin(habit, day, over = {}) {
  return {
    t: 'checkin',
    id: `c_${habit}_${day}`,
    habit,
    day,
    ts: at(day).getTime(),
    x: 96,
    y: 64,
    mood: null,
    note: null,
    hour: 12,
    ...over,
  };
}

export function mkState({ habits = [mkHabit()], events = [], settings = {} } = {}) {
  const base = createState();
  return { ...base, settings: { ...base.settings, ...settings }, habits, events };
}

/** One check-in per day from `from` to `to`, spread across the plot. */
export function checkinsEvery(habit, from, to) {
  return [...eachDay(from, to)].map((day, i) => mkCheckin(habit, day, { x: 10 + ((i * 12) % 170), y: 20 + ((i * 7) % 90) }));
}

/** A tiny in-memory stand-in for localStorage. */
export function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => { data.set(k, String(v)); },
    removeItem: (k) => { data.delete(k); },
    _data: data,
  };
}
