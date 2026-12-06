// Persistence: versioned state in localStorage, plus JSON export and import.
// The state shape is documented in SPEC.md section 5.

import { CONFIG } from '../core/config.js';
import { validateSchedule } from '../core/schedule.js';
import { isDayString } from '../core/time.js';

export const STORAGE_KEY = 'pixelgarden.v1';
export const BACKUP_KEY = 'pixelgarden.v1.backup';
export const CURRENT_VERSION = 1;

export class StateError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'StateError';
    this.code = code;
  }
}

export function defaultSettings() {
  return {
    rolloverHour: CONFIG.DEFAULT_ROLLOVER_HOUR,
    sound: true,
    hemisphere: 'north',
    reducedMotion: 'auto',
    theme: 'meadow',
    geneVersion: 1,
  };
}

export function createState() {
  return { version: CURRENT_VERSION, settings: defaultSettings(), habits: [], events: [] };
}

/** Bring older saved data up to the current version. Newer data is refused, never guessed at. */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new StateError('not-an-object', 'Saved data is not a garden.');
  }
  if (!Number.isInteger(raw.version)) throw new StateError('no-version', 'Saved data has no version.');
  if (raw.version > CURRENT_VERSION) {
    throw new StateError('too-new', 'This garden was saved by a newer version of the app.');
  }
  // Future versions: apply one migration step per version here, in order.
  return {
    ...raw,
    settings: { ...defaultSettings(), ...(raw.settings ?? {}) },
    habits: raw.habits ?? [],
    events: raw.events ?? [],
  };
}

const isInt = Number.isInteger;

/** Returns a list of problems; an empty list means the state is sound. */
export function validateState(state) {
  const errors = [];
  const s = state.settings;
  if (!(isInt(s.rolloverHour) && s.rolloverHour >= 0 && s.rolloverHour <= 8)) errors.push('settings.rolloverHour must be 0 to 8');
  if (typeof s.sound !== 'boolean') errors.push('settings.sound must be true or false');
  if (!['north', 'south'].includes(s.hemisphere)) errors.push('settings.hemisphere must be north or south');
  if (!['auto', 'on', 'off'].includes(s.reducedMotion)) errors.push('settings.reducedMotion must be auto, on or off');
  if (!CONFIG.THEMES.some((t) => t.id === s.theme)) errors.push('settings.theme must be one of the known themes');
  if (!(isInt(s.geneVersion) && s.geneVersion >= 1)) errors.push('settings.geneVersion must be 1 or more');

  if (!Array.isArray(state.habits)) return [...errors, 'habits must be a list'];
  if (!Array.isArray(state.events)) return [...errors, 'events must be a list'];

  const habitIds = new Set();
  for (const h of state.habits) {
    if (typeof h.id !== 'string' || !h.id) errors.push('habit is missing an id');
    else if (habitIds.has(h.id)) errors.push(`duplicate habit id ${h.id}`);
    else habitIds.add(h.id);
    if (typeof h.name !== 'string' || !h.name.trim()) errors.push(`habit ${h.id} needs a name`);
    errors.push(...validateSchedule(h.schedule).map((m) => `habit ${h.id}: ${m}`));
    if (!CONFIG.FAMILIES.includes(h.family)) errors.push(`habit ${h.id}: unknown family ${h.family}`);
    if (!isInt(h.seed)) errors.push(`habit ${h.id}: seed must be an integer`);
    if (!(isInt(h.geneVersion) && h.geneVersion >= 1)) errors.push(`habit ${h.id}: bad geneVersion`);
    if (!isDayString(h.createdDay)) errors.push(`habit ${h.id}: bad createdDay`);
    if (h.archivedDay !== null && !isDayString(h.archivedDay)) errors.push(`habit ${h.id}: bad archivedDay`);
  }

  const eventIds = new Set();
  const checkinIds = new Set(state.events.filter((e) => e.t === 'checkin').map((e) => e.id));
  const decorIds = new Set(state.events.filter((e) => e.t === 'decor').map((e) => e.id));
  const perHabitDay = new Set();
  for (const e of state.events) {
    if (typeof e.id !== 'string' || !e.id) errors.push('event is missing an id');
    else if (eventIds.has(e.id)) errors.push(`duplicate event id ${e.id}`);
    else eventIds.add(e.id);

    if (e.t === 'checkin') {
      if (!habitIds.has(e.habit)) errors.push(`check-in ${e.id}: unknown habit ${e.habit}`);
      if (!isDayString(e.day)) errors.push(`check-in ${e.id}: bad day`);
      if (typeof e.ts !== 'number') errors.push(`check-in ${e.id}: bad timestamp`);
      if (!isInt(e.x) || !isInt(e.y)) errors.push(`check-in ${e.id}: bad position`);
      if (e.family !== undefined && !CONFIG.SPECIES[e.family]) errors.push(`check-in ${e.id}: unknown plant ${e.family}`);
      if (e.packet !== undefined && !CONFIG.RARES.includes(e.packet)) errors.push(`check-in ${e.id}: unknown rare colour ${e.packet}`);
      if (e.mood !== null && !(isInt(e.mood) && e.mood >= 0 && e.mood <= 4)) errors.push(`check-in ${e.id}: bad mood`);
      if (e.note !== null && (typeof e.note !== 'string' || e.note.length > CONFIG.NOTE_MAX)) errors.push(`check-in ${e.id}: bad note`);
      if (!(isInt(e.hour) && e.hour >= 0 && e.hour <= 23)) errors.push(`check-in ${e.id}: bad hour`);
      const key = `${e.habit}@${e.day}`;
      if (perHabitDay.has(key)) errors.push(`two check-ins for ${e.habit} on ${e.day}`);
      perHabitDay.add(key);
    } else if (e.t === 'move') {
      if (!checkinIds.has(e.checkin)) errors.push(`move ${e.id}: unknown check-in ${e.checkin}`);
      if (!isInt(e.x) || !isInt(e.y)) errors.push(`move ${e.id}: bad position`);
      if (typeof e.ts !== 'number') errors.push(`move ${e.id}: bad timestamp`);
    } else if (e.t === 'harvest') {
      if (!checkinIds.has(e.target)) errors.push(`harvest ${e.id}: unknown plant ${e.target}`);
      if (!habitIds.has(e.habit)) errors.push(`harvest ${e.id}: unknown habit ${e.habit}`);
      if (!isDayString(e.day)) errors.push(`harvest ${e.id}: bad day`);
      if (typeof e.ts !== 'number') errors.push(`harvest ${e.id}: bad timestamp`);
    } else if (e.t === 'water') {
      if (!checkinIds.has(e.checkin)) errors.push(`water ${e.id}: unknown check-in ${e.checkin}`);
      if (typeof e.ts !== 'number') errors.push(`water ${e.id}: bad timestamp`);
    } else if (e.t === 'annotate') {
      if (!checkinIds.has(e.checkin)) errors.push(`note ${e.id}: unknown check-in ${e.checkin}`);
      if (e.mood !== null && !(isInt(e.mood) && e.mood >= 0 && e.mood <= 4)) errors.push(`note ${e.id}: bad mood`);
      if (e.note !== null && (typeof e.note !== 'string' || e.note.length > CONFIG.NOTE_MAX)) errors.push(`note ${e.id}: bad note`);
      if (typeof e.ts !== 'number') errors.push(`note ${e.id}: bad timestamp`);
    } else if (e.t === 'transplant') {
      if (!checkinIds.has(e.target)) errors.push(`transplant ${e.id}: unknown plant ${e.target}`);
      if (!habitIds.has(e.habit)) errors.push(`transplant ${e.id}: unknown habit ${e.habit}`);
      if (!isInt(e.x) || !isInt(e.y)) errors.push(`transplant ${e.id}: bad position`);
      if (!isDayString(e.day)) errors.push(`transplant ${e.id}: bad day`);
      if (typeof e.ts !== 'number') errors.push(`transplant ${e.id}: bad timestamp`);
    } else if (e.t === 'decor') {
      if (!habitIds.has(e.habit)) errors.push(`decoration ${e.id}: unknown habit ${e.habit}`);
      if (!CONFIG.DECOR[e.item]) errors.push(`decoration ${e.id}: unknown item ${e.item}`);
      if (!isInt(e.x) || !isInt(e.y)) errors.push(`decoration ${e.id}: bad position`);
      if (typeof e.ts !== 'number') errors.push(`decoration ${e.id}: bad timestamp`);
    } else if (e.t === 'decor-move' || e.t === 'decor-remove') {
      if (!decorIds.has(e.target)) errors.push(`${e.t} ${e.id}: unknown decoration ${e.target}`);
      if (e.t === 'decor-move' && (!isInt(e.x) || !isInt(e.y))) errors.push(`${e.t} ${e.id}: bad position`);
      if (typeof e.ts !== 'number') errors.push(`${e.t} ${e.id}: bad timestamp`);
    } else {
      errors.push(`event ${e.id}: unknown type ${e.t}`);
    }
  }
  return errors;
}

export function serialize(state) {
  return JSON.stringify(state);
}

/** Parse, migrate and validate saved or imported text. Throws a StateError if it is not sound. */
export function parseImport(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new StateError('bad-json', 'That file is not valid JSON.');
  }
  const state = migrate(raw);
  const errors = validateState(state);
  if (errors.length) throw new StateError('invalid', errors.slice(0, 5).join('; '));
  return state;
}

export function exportFilename(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `pixelgarden-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

/**
 * localStorage wrapper that never throws. `storage` is injected so tests can
 * use an in-memory fake. load() reports what happened instead of hiding it:
 * 'ok' | 'new' | 'corrupt' | 'unavailable'. Corrupt data is copied to a backup
 * key before anything can overwrite it.
 */
export function createStore(storage = globalThis.localStorage) {
  return {
    load() {
      let raw;
      try {
        raw = storage.getItem(STORAGE_KEY);
      } catch {
        return { state: createState(), status: 'unavailable' };
      }
      if (raw === null || raw === undefined) return { state: createState(), status: 'new' };
      try {
        return { state: parseImport(raw), status: 'ok' };
      } catch (error) {
        try { storage.setItem(BACKUP_KEY, raw); } catch { /* nothing more we can do */ }
        return { state: createState(), status: 'corrupt', error: error.message };
      }
    },
    save(state) {
      try {
        storage.setItem(STORAGE_KEY, serialize(state));
        return true;
      } catch {
        return false;
      }
    },
    clear() {
      try {
        storage.removeItem(STORAGE_KEY);
        return true;
      } catch {
        return false;
      }
    },
  };
}
