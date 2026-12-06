// Logical days and weeks. A "logical day" is the day a moment belongs to after
// applying the rollover hour, so a 1am check-in still counts for the day before.
// Days are plain 'YYYY-MM-DD' strings in local time; weeks run Monday to Sunday.

const pad = (n) => String(n).padStart(2, '0');
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MS_PER_DAY = 86400000;

function fmt(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toDate(now) {
  return now instanceof Date ? new Date(now.getTime()) : new Date(now);
}

/** True for a real calendar day string such as '2026-12-05'. */
export function isDayString(s) {
  if (typeof s !== 'string' || !DAY_RE.test(s)) return false;
  return fmt(parseDay(s)) === s;
}

/** Parse a day string to a local Date at noon (noon avoids daylight saving edge cases). */
export function parseDay(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

/** The logical day a moment belongs to. `now` is a Date or epoch milliseconds. */
export function logicalDay(now, rolloverHour = 4) {
  const d = toDate(now);
  d.setHours(d.getHours() - rolloverHour);
  return fmt(d);
}

export function addDays(day, n) {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return fmt(d);
}

/** Whole days from a to b (positive when b is later). */
export function dayDiff(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / MS_PER_DAY);
}

/** Weekday index with Monday = 0 and Sunday = 6. */
export function weekdayOf(day) {
  return (parseDay(day).getDay() + 6) % 7;
}

/** The Monday of the logical week containing `day`. */
export function weekStart(day) {
  return addDays(day, -weekdayOf(day));
}

/** Every day from `from` to `to`, inclusive. Yields nothing if from is after to. */
export function* eachDay(from, to) {
  for (let d = from; d <= to; d = addDays(d, 1)) yield d;
}

/** A logical day is closed once the logical day has moved past it. */
export function isClosed(day, now, rolloverHour = 4) {
  return day < logicalDay(now, rolloverHour);
}

/** Local wall-clock hour (0 to 23) of a moment. */
export function hourOf(ts) {
  return new Date(ts).getHours();
}

/** 'YYYY-MM' of a day string. */
export function monthOf(day) {
  return day.slice(0, 7);
}
