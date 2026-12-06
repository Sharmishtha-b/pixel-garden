// Habit schedules: daily, weekdays only, or N times per week.

import { weekdayOf } from './time.js';

export const SCHEDULE_TYPES = Object.freeze(['daily', 'weekdays', 'weekly']);

/** Returns a list of problems; an empty list means the schedule is valid. */
export function validateSchedule(s) {
  if (!s || typeof s !== 'object') return ['schedule must be an object'];
  if (!SCHEDULE_TYPES.includes(s.type)) return [`unknown schedule type: ${s.type}`];
  if (s.type === 'weekly' && !(Number.isInteger(s.n) && s.n >= 1 && s.n <= 6)) {
    return ['weekly schedule needs n between 1 and 6'];
  }
  return [];
}

/** Is `day` a due day? Weekly habits have no fixed due days. */
export function isDue(schedule, day) {
  switch (schedule.type) {
    case 'daily': return true;
    case 'weekdays': return weekdayOf(day) < 5;
    case 'weekly': return false;
    default: throw new Error(`unknown schedule type: ${schedule.type}`);
  }
}

export function weeklyQuota(schedule) {
  return schedule.type === 'weekly' ? schedule.n : null;
}

export function describeSchedule(s) {
  if (s.type === 'daily') return 'Every day';
  if (s.type === 'weekdays') return 'Weekdays';
  return `${s.n} times a week`;
}
