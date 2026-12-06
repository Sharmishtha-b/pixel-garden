// Turn the raw event log into a clean, ordered list of check-ins.

import { logicalDay } from './time.js';

const byOrder = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.ts - b.ts || (a.id < b.id ? -1 : 1));

/**
 * Decorations currently in place: { id, habit, item, x, y }. Placing, moving and removing
 * are separate events, replayed in time order; a move or removal of something that does
 * not exist (yet) is ignored. The input array order never matters.
 */
export function resolveDecor(events) {
  const items = new Map();
  const ordered = events
    .filter((e) => e.t === 'decor' || e.t === 'decor-move' || e.t === 'decor-remove')
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  for (const e of ordered) {
    if (e.t === 'decor') {
      if (!items.has(e.id)) items.set(e.id, { id: e.id, habit: e.habit, item: e.item, x: e.x, y: e.y });
      continue;
    }
    const d = items.get(e.target);
    if (!d) continue;
    if (e.t === 'decor-move') { d.x = e.x; d.y = e.y; } else items.delete(e.target);
  }
  return [...items.values()];
}

/**
 * Returns check-ins sorted by (day, ts, id), with moves applied.
 * A move only counts if it was made on the same logical day as its check-in,
 * so a seed is fixed once its day closes. The input array order never matters.
 */
export function resolveCheckins(events, rolloverHour = 4) {
  const checkins = new Map();
  for (const e of events) {
    if (e.t === 'checkin' && !checkins.has(e.id)) checkins.set(e.id, { ...e });
  }
  const moves = events
    .filter((e) => e.t === 'move')
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  for (const m of moves) {
    const c = checkins.get(m.checkin);
    if (!c) continue;
    if (logicalDay(m.ts, rolloverHour) !== c.day) continue;
    c.x = m.x;
    c.y = m.y;
  }
  // Mood and note can be added or changed after planting, on the same logical day only.
  const notes = events
    .filter((e) => e.t === 'annotate')
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  for (const a of notes) {
    const c = checkins.get(a.checkin);
    if (!c || logicalDay(a.ts, rolloverHour) !== c.day) continue;
    c.mood = a.mood;
    c.note = a.note;
  }
  // Watering today's seed is a small ritual, allowed on the planting day only.
  for (const w of events) {
    if (w.t !== 'water') continue;
    const c = checkins.get(w.checkin);
    if (c && logicalDay(w.ts, rolloverHour) === c.day) c.watered = true;
  }
  return [...checkins.values()].sort(byOrder);
}
