// The only ways the state changes. Each action is pure: it takes a state and
// returns a new one, or throws a RuleError explaining which rule was broken.
// "Only today counts" is structural here: no action accepts a day, the day is
// always derived from `now`.

import { CONFIG } from './config.js';
import { logicalDay, hourOf } from './time.js';
import { validateSchedule } from './schedule.js';
import { plotSize, inBounds, canPlant, canPlaceDecor } from './plot.js';
import { derive } from './simulate.js';

export class RuleError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RuleError';
    this.code = code;
  }
}

const nowMs = (now) => (now instanceof Date ? now.getTime() : now);
const randomId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
const randomSeed = () => Math.floor(Math.random() * 2 ** 32) >>> 0;

function findHabit(state, habitId) {
  return state.habits.find((h) => h.id === habitId);
}

function checkinsOf(state, habitId) {
  return state.events.filter((e) => e.t === 'checkin' && e.habit === habitId);
}

function cleanHabitName(name) {
  const clean = String(name ?? '').trim();
  if (clean.length < 1 || clean.length > CONFIG.NAME_MAX) {
    throw new RuleError('bad-name', `Name must be 1 to ${CONFIG.NAME_MAX} characters.`);
  }
  return clean;
}

/** Add a habit (a new garden plot). `ids` lets tests supply a fixed id and seed. */
export function addHabit(state, { name, schedule, family }, now, ids = {}) {
  const cleanName = cleanHabitName(name);
  const problems = validateSchedule(schedule);
  if (problems.length) throw new RuleError('bad-schedule', problems.join('; '));
  if (!CONFIG.FAMILIES.includes(family)) throw new RuleError('bad-family', `Unknown flower family: ${family}`);
  const active = state.habits.filter((h) => !h.archivedDay).length;
  if (active >= CONFIG.MAX_HABITS) {
    throw new RuleError('too-many-habits', `You can tend up to ${CONFIG.MAX_HABITS} gardens at once.`);
  }

  const habit = {
    id: ids.id ?? randomId('h'),
    name: cleanName,
    schedule: { ...schedule },
    family,
    seed: ids.seed ?? randomSeed(),
    geneVersion: state.settings.geneVersion,
    createdDay: logicalDay(now, state.settings.rolloverHour),
    archivedDay: null,
  };
  return { ...state, habits: [...state.habits, habit] };
}

/** Archive a habit: its plot is hidden but every event is kept. */
export function archiveHabit(state, habitId, now) {
  const habit = findHabit(state, habitId);
  if (!habit) throw new RuleError('no-habit', 'That garden does not exist.');
  const day = logicalDay(now, state.settings.rolloverHour);
  return {
    ...state,
    habits: state.habits.map((h) => (h.id === habitId ? { ...h, archivedDay: day } : h)),
  };
}

/** Rename a habit. Its history is untouched. */
export function renameHabit(state, habitId, name) {
  const cleanName = cleanHabitName(name);
  if (!findHabit(state, habitId)) throw new RuleError('no-habit', 'That garden does not exist.');
  return {
    ...state,
    habits: state.habits.map((h) => (h.id === habitId ? { ...h, name: cleanName } : h)),
  };
}

/** Plant today's seed for a habit. Today is always derived from `now`. */
export function addCheckin(state, { habitId, x, y, mood = null, note = null, family = null, packet = null }, now, ids = {}) {
  const habit = findHabit(state, habitId);
  if (!habit || habit.archivedDay) throw new RuleError('no-habit', 'That garden is not available.');

  // Each seed is its own pick from every species; the garden's flower is the default.
  const flower = family ?? habit.family;
  const kind = CONFIG.SPECIES[flower];
  if (!kind) throw new RuleError('bad-family', `Unknown plant: ${flower}`);
  // Shrubs and trees unlock as the total number of seeds planted grows.
  const planted = state.events.filter((e) => e.t === 'checkin').length;
  const needed = CONFIG.UNLOCK_AT[kind];
  if (planted < needed) {
    throw new RuleError('locked', `${CONFIG.KINDS[kind].label} unlock after ${needed} seeds planted. You have planted ${planted}.`);
  }
  // A rare seed packet (earned at milestones) makes this seed grow in a rare colour.
  if (packet !== null) {
    if (!CONFIG.RARES.includes(packet)) throw new RuleError('bad-packet', `Unknown rare colour: ${packet}`);
    if (derive(state, now).packets.left <= 0) throw new RuleError('no-packet', 'You have no rare seed packets left. Reach a milestone to earn one.');
  }

  const day = logicalDay(now, state.settings.rolloverHour);
  const all = state.events.filter((e) => e.t === 'checkin');
  const latestDay = all.reduce((max, e) => (e.day > max ? e.day : max), habit.createdDay);
  if (day < latestDay) {
    throw new RuleError('clock-backwards', 'Your clock looks behind your last check-in. Fix the date to keep planting.');
  }

  const mine = checkinsOf(state, habitId);
  if (mine.some((e) => e.day === day)) {
    throw new RuleError('already-checked-in', 'You already planted a seed here today.');
  }

  if (!inBounds(plotSize(mine.length), x, y)) {
    throw new RuleError('out-of-bounds', 'That spot is outside the plot.');
  }
  if (mood !== null && !(Number.isInteger(mood) && mood >= 0 && mood <= 4)) {
    throw new RuleError('bad-mood', 'Mood must be 0 to 4.');
  }
  let cleanNote = null;
  if (note !== null && note !== undefined) {
    cleanNote = String(note).trim() || null;
    if (cleanNote && cleanNote.length > CONFIG.NOTE_MAX) {
      throw new RuleError('bad-note', `Notes can be up to ${CONFIG.NOTE_MAX} characters.`);
    }
  }

  const ts = nowMs(now);
  const event = {
    t: 'checkin',
    id: ids.id ?? randomId('c'),
    habit: habitId,
    day,
    ts,
    x,
    y,
    family: flower,
    ...(packet ? { packet } : {}),
    mood,
    note: cleanNote,
    hour: hourOf(ts),
  };
  return { ...state, events: [...state.events, event] };
}

/** Move a seed. Only allowed on the day it was planted, before that day closes. */
export function moveCheckin(state, { checkinId, x, y }, now, ids = {}) {
  const checkin = state.events.find((e) => e.t === 'checkin' && e.id === checkinId);
  if (!checkin) throw new RuleError('no-checkin', 'That seed does not exist.');

  if (logicalDay(now, state.settings.rolloverHour) !== checkin.day) {
    throw new RuleError('day-closed', 'Seeds can only be moved on the day they were planted.');
  }
  const before = checkinsOf(state, checkin.habit).filter((e) => e.day < checkin.day).length;
  if (!inBounds(plotSize(before), x, y)) {
    throw new RuleError('out-of-bounds', 'That spot is outside the plot.');
  }

  const event = {
    t: 'move',
    id: ids.id ?? randomId('m'),
    checkin: checkinId,
    x,
    y,
    ts: nowMs(now),
  };
  return { ...state, events: [...state.events, event] };
}

// ---------------------------------------------------------------- the shovel and decorations
// These rules depend on how the garden looks right now (a plant's stage, what is in the
// way), so they derive the world first. derive() is pure, so this stays pure too.

/** Dig up a grown plant (bloom or mature) and replant it elsewhere. Limited per garden per week. */
export function transplant(state, { checkinId, x, y }, now, ids = {}) {
  const world = derive(state, now);
  const view = Object.values(world.habits).find((v) => v.plants.some((p) => p.id === checkinId));
  if (!view) throw new RuleError('no-plant', 'That plant is not growing in any garden.');
  const habit = findHabit(state, view.habitId);
  if (!habit || habit.archivedDay) throw new RuleError('no-habit', 'That garden is not available.');
  const plant = view.plants.find((p) => p.id === checkinId);
  if (plant.stage !== 'bloom' && plant.stage !== 'mature') {
    throw new RuleError('too-young', 'Only plants that have bloomed can be dug up and moved.');
  }
  if (view.shovelLeft <= 0) {
    throw new RuleError('shovel-used', 'The shovel has been used in this garden this week. It is back on Monday.');
  }
  if (!canPlant(view, x, y, checkinId, plant.kind)) throw new RuleError('no-room', 'There is no room for it there.');
  const ts = nowMs(now);
  const event = {
    t: 'transplant', id: ids.id ?? randomId('t'), habit: habit.id, target: checkinId,
    x, y, day: logicalDay(now, state.settings.rolloverHour), ts,
  };
  return { ...state, events: [...state.events, event] };
}

/** Put a decoration in a garden. One of each per garden, once it is unlocked. */
export function placeDecor(state, { habitId, item, x, y }, now, ids = {}) {
  const habit = findHabit(state, habitId);
  if (!habit || habit.archivedDay) throw new RuleError('no-habit', 'That garden is not available.');
  const spec = CONFIG.DECOR[item];
  if (!spec) throw new RuleError('bad-item', `Unknown decoration: ${item}`);
  const world = derive(state, now);
  if (!world.decorUnlocked[item]) throw new RuleError('locked', `The ${spec.label.toLowerCase()} is still locked: ${spec.hint}.`);
  const view = world.habits[habitId];
  if (view.decor.some((d) => d.item === item)) {
    throw new RuleError('already-placed', `This garden already has a ${spec.label.toLowerCase()}. Drag it to move it.`);
  }
  if (!canPlaceDecor(view, x, y, item)) throw new RuleError('no-room', 'There is no room for it there.');
  const ts = nowMs(now);
  const event = { t: 'decor', id: ids.id ?? randomId('d'), habit: habitId, item, x, y, ts };
  return { ...state, events: [...state.events, event] };
}

function findDecor(state, now, decorId) {
  const world = derive(state, now);
  for (const view of Object.values(world.habits)) {
    const d = view.decor.find((e) => e.id === decorId);
    if (d) return { d, view };
  }
  throw new RuleError('no-decor', 'That decoration is not in a garden.');
}

/** Move a decoration. Decorations can move any time. */
export function moveDecor(state, { decorId, x, y }, now, ids = {}) {
  const { d, view } = findDecor(state, now, decorId);
  if (!canPlaceDecor(view, x, y, d.item, decorId)) throw new RuleError('no-room', 'There is no room for it there.');
  const event = { t: 'decor-move', id: ids.id ?? randomId('dm'), target: decorId, x, y, ts: nowMs(now) };
  return { ...state, events: [...state.events, event] };
}

/** Take a decoration out of a garden (it can be placed again later). */
export function removeDecor(state, { decorId }, now, ids = {}) {
  findDecor(state, now, decorId);
  const event = { t: 'decor-remove', id: ids.id ?? randomId('dr'), target: decorId, ts: nowMs(now) };
  return { ...state, events: [...state.events, event] };
}

/** Set the mood and note of a check-in. Only on the day it was planted, like moving it. */
export function annotateCheckin(state, { checkinId, mood = null, note = null }, now, ids = {}) {
  const checkin = state.events.find((e) => e.t === 'checkin' && e.id === checkinId);
  if (!checkin) throw new RuleError('no-checkin', 'That seed does not exist.');
  if (logicalDay(now, state.settings.rolloverHour) !== checkin.day) {
    throw new RuleError('day-closed', 'A mood or note can only be added on the day the seed was planted.');
  }
  if (mood !== null && !(Number.isInteger(mood) && mood >= 0 && mood <= 4)) {
    throw new RuleError('bad-mood', 'Mood must be 0 to 4.');
  }
  let cleanNote = null;
  if (note !== null && note !== undefined) {
    cleanNote = String(note).trim() || null;
    if (cleanNote && cleanNote.length > CONFIG.NOTE_MAX) {
      throw new RuleError('bad-note', `Notes can be up to ${CONFIG.NOTE_MAX} characters.`);
    }
  }
  const event = { t: 'annotate', id: ids.id ?? randomId('a'), checkin: checkinId, mood, note: cleanNote, ts: nowMs(now) };
  return { ...state, events: [...state.events, event] };
}

/** Harvest a grown plant (bloom or mature): it leaves the bed and is pressed into the album. */
export function harvestPlant(state, { checkinId }, now, ids = {}) {
  const world = derive(state, now);
  const view = Object.values(world.habits).find((v) => v.plants.some((p) => p.id === checkinId));
  if (!view) throw new RuleError('no-plant', 'That plant is not growing in any garden.');
  const habit = findHabit(state, view.habitId);
  if (!habit || habit.archivedDay) throw new RuleError('no-habit', 'That garden is not available.');
  const plant = view.plants.find((p) => p.id === checkinId);
  if (plant.stage !== 'bloom' && plant.stage !== 'mature') {
    throw new RuleError('too-young', 'Only plants that have bloomed can be harvested.');
  }
  const event = {
    t: 'harvest', id: ids.id ?? randomId('hv'), habit: habit.id, target: checkinId,
    day: logicalDay(now, state.settings.rolloverHour), ts: nowMs(now),
  };
  return { ...state, events: [...state.events, event] };
}

/** Water today's seed: a little ritual with a splash. Only on the day it was planted. */
export function waterSeed(state, { checkinId }, now, ids = {}) {
  const checkin = state.events.find((e) => e.t === 'checkin' && e.id === checkinId);
  if (!checkin) throw new RuleError('no-checkin', 'That seed does not exist.');
  if (logicalDay(now, state.settings.rolloverHour) !== checkin.day) {
    throw new RuleError('day-closed', 'Only today\'s seed can be watered.');
  }
  const event = { t: 'water', id: ids.id ?? randomId('w'), checkin: checkinId, ts: nowMs(now) };
  return { ...state, events: [...state.events, event] };
}
