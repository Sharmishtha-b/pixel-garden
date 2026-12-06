// The sky over the garden: time of day from the clock, season from the date, and weather
// from how the last week of tending went. Weather is cosmetic only: it never changes a rule.

import { addDays } from './time.js';

/** 'dawn' (5 to 7), 'day' (7 to 17), 'dusk' (17 to 20) or 'night', from the local hour. */
export function timeOfDay(now) {
  const hour = (now instanceof Date ? now : new Date(now)).getHours();
  if (hour >= 5 && hour < 7) return 'dawn';
  if (hour >= 7 && hour < 17) return 'day';
  if (hour >= 17 && hour < 20) return 'dusk';
  return 'night';
}

const FLIP = { winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' };

/** The season of a day: meteorological seasons, flipped for the southern hemisphere. */
export function seasonOf(day, hemisphere = 'north') {
  const m = Number(day.slice(5, 7));
  const north = m === 12 || m <= 2 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'autumn';
  return hemisphere === 'south' ? FLIP[north] : north;
}

/**
 * Weather from the last 7 closed days across every garden (a derived world):
 * sunny at 80% or more of due days tended, cloudy from 50%, overcast below that, and rain
 * when the last three days that had anything due were all left untended.
 */
export function weatherFor(world) {
  const views = Object.values(world.habits);
  let due = 0;
  let done = 0;
  const recent = [];
  for (let i = 1; i <= 7; i++) {
    const day = addDays(world.today, -i);
    let dayDue = 0;
    let dayDone = 0;
    for (const v of views) {
      const s = v.days?.[day]?.state;
      if (s === 'tended') { dayDue += 1; dayDone += 1; } else if (s === 'missed' || s === 'rain') dayDue += 1;
    }
    due += dayDue;
    done += dayDone;
    if (dayDue > 0 && recent.length < 3) recent.push(dayDone);
  }
  if (due === 0) return 'sunny';
  if (recent.length === 3 && recent.every((n) => n === 0)) return 'rain';
  const ratio = done / due;
  if (ratio >= 0.8) return 'sunny';
  if (ratio >= 0.5) return 'cloudy';
  return 'overcast';
}

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** A representative hour for each time of day (used when the time of day is set by hand). */
export const TOD_HOURS = Object.freeze({ dawn: 6, day: 12.5, dusk: 18.5, night: 23 });

/**
 * Where the sun is at a given hour (0 to 24, fractional). It is up from 5 to 20.
 * x: 0 at sunrise (east, left) to 1 at sunset (west, right). height: 0 on the horizon, 1 at noon.
 * Shadows fall away from the sun, so they point right (dir 1) in the morning and left in the
 * evening, and they are long when the sun is low.
 */
export function sunFor(hour) {
  const up = hour >= 5 && hour <= 20;
  const x = clamp01((hour - 5) / 15);
  const height = up ? Math.sin(Math.PI * x) : 0;
  return { up, x, height, dir: x < 0.5 ? 1 : -1, len: up ? Math.round((1 - height) * 9) + 1 : 0 };
}

/** Where the moon is: up from 20 until 5 the next morning, crossing the sky the same way. */
export function moonFor(hour) {
  const up = hour >= 20 || hour < 5;
  const x = clamp01((hour >= 20 ? hour - 20 : hour + 4) / 9);
  return { up, x, height: up ? Math.sin(Math.PI * x) : 0 };
}

/** The first day of the meteorological season that `day` falls in (Dec, Mar, Jun or Sep 1st). */
export function seasonStart(day) {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  if (m === 12) return `${y}-12-01`;
  if (m <= 2) return `${y - 1}-12-01`;
  const start = m <= 5 ? 3 : m <= 8 ? 6 : 9;
  return `${y}-${String(start).padStart(2, '0')}-01`;
}
