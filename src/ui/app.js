// The app controller: owns the state, turns it into a derived world, draws the
// canvas every frame and wires up the screens (overview map and plot view).

import { derive } from '../core/simulate.js';
import {
  addHabit, archiveHabit, renameHabit, addCheckin, moveCheckin, RuleError,
  transplant, placeDecor, moveDecor, removeDecor, annotateCheckin, harvestPlant, waterSeed,
} from '../core/actions.js';
import { canPlant, canPlaceDecor, hasRoom } from '../core/plot.js';
import { CONFIG } from '../core/config.js';
import { describeSchedule } from '../core/schedule.js';
import { parseDay, addDays } from '../core/time.js';
import { createState, parseImport, serialize, exportFilename, StateError } from '../storage/store.js';
import { drawMap, mapLayout, MAP_W, MAP_H, slotRect } from '../render/mapRenderer.js';
import { drawPlot, plotCanvasSize, plotOrigin, hitPlant } from '../render/plotRenderer.js';
import { FAMILY_COLORS, MOODS, RARE } from '../render/palette.js';
import {
  timeOfDay, seasonOf, weatherFor, sunFor, moonFor, TOD_HOURS,
} from '../core/world.js';
import { lookFor } from '../render/grading.js';
import { sound } from '../audio/synth.js';
import { spriteThumb, previewStage } from '../render/sprites.js';
import { kindOf } from '../core/growth.js';
import { flameIcon, sproutIcon, lockIcon } from './icons.js';
import { renderCalendar, shiftMonth } from './calendar.js';
import { decorThumb, hitDecor } from '../render/decor.js';
import { h, clear } from './dom.js';
import { addHabitDialog, confirmDialog, textDialog, settingsDialog } from './dialogs.js';
import { albumDialog } from './album.js';

const MAX_SCALE = 5;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pct = (v, total) => `${(v / total) * 100}%`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const STATUS_LABEL = {
  healthy: 'Thriving', waiting: 'Tend me', behind: 'Behind', drooping: 'Wilting', weedy: 'Weedy',
};

function statusText(v) {
  switch (v.status) {
    case 'drooping': return `Your garden is wilting after ${plural(v.missStreak, 'missed day')}. Plant a seed to perk it up.`;
    case 'behind': return "You're behind on this week's seeds. Plant one today.";
    case 'waiting': return v.weeds.length
      ? `Today's seed is waiting. ${plural(v.weeds.length, 'weed')} to pull.`
      : "Today's seed is waiting.";
    case 'weedy': return `${plural(v.weeds.length, 'weed')} to pull. Each seed you plant pulls one.`;
    default: return v.checkedInToday ? 'Tended today. Nicely done.' : 'All good here.';
  }
}

function streakText(habit, view) {
  return `streak ${plural(view.streak, habit.schedule.type === 'weekly' ? 'week' : 'day')}`;
}

function dayLabel(day) {
  return parseDay(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function startApp({ root, store, state, status, clock, demo }) {
  const app = {
    state,
    world: null,
    screen: { name: 'map', habitId: null },
    placing: false,
    ghost: null,
    drag: null,
    hoverId: null,
    effects: [],
    tending: false,
    tendQueue: [],
    pick: null, // the plant chosen for the seed about to be planted
    pickKind: 'flower', // which tab of the seed picker is showing
    tool: null, // 'shovel' | 'replant' | 'harvest' | 'decorate' | 'decor' while a garden tool is out
    packet: null, // a rare seed packet chosen for the seed about to be planted
    decorPick: null, // the decoration being placed
    moving: null, // the plant being replanted with the shovel
    highlightId: null, // a plant picked out from the calendar
    pinHighlight: false,
    calMonth: null, // the month the calendar shows (null: this month)
    sky: { tod: 'day', weather: 'sunny', season: 'summer' },
    skyOverride: { tod: null, weather: null, season: null }, // demo switches
    dims: { w: MAP_W, h: MAP_H },
    toastTimer: null,
  };

  // ---------------------------------------------------------------- shell
  const todayEl = h('p', { class: 'today' });
  const actionsEl = h('div', { class: 'actions' });
  const bannerEl = h('div', { class: 'banner', hidden: true, role: 'status' });
  const canvas = h('canvas', { role: 'img' });
  const overlay = h('div', { class: 'overlay' });
  const tipEl = h('div', { class: 'tip', hidden: true });
  const stage = h('div', { class: 'stage' }, canvas, overlay, tipEl);
  const stageWrap = h('div', { class: 'stage-wrap' }, stage);
  const panel = h('section', { class: 'panel' });
  const toastEl = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  const demoBar = demo ? buildDemoBar() : null;

  root.append(
    h('div', { class: 'app' },
      h('header', { class: 'top' },
        h('div', { class: 'brand' }, spriteThumb('tulip', 'bloom', 2, true), h('h1', {}, 'Pixel Garden'), todayEl),
        actionsEl),
      bannerEl,
      demoBar,
      h('main', { class: 'layout' }, stageWrap, panel)),
    toastEl,
  );
  const ctx = canvas.getContext('2d');

  // ---------------------------------------------------------------- state helpers
  const active = () => app.state.habits.filter((hb) => !hb.archivedDay);
  const habitById = (id) => app.state.habits.find((hb) => hb.id === id);
  const viewOf = (id) => app.world.habits[id];
  const currentHabit = () => (app.screen.name === 'plot' ? habitById(app.screen.habitId) : null);
  const reduceMotion = () => {
    const pref = app.state.settings.reducedMotion;
    if (pref === 'on') return true;
    if (pref === 'off') return false;
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  };

  function refresh() {
    app.world = derive(app.state, clock.now());
    const o = app.skyOverride;
    const now = clock.now();
    const hour = o.tod ? TOD_HOURS[o.tod] : now.getHours() + now.getMinutes() / 60;
    const afterRain = o.weather === 'rainbow';
    const weather = afterRain ? 'sunny' : (o.weather ?? weatherFor(app.world));
    app.sky = {
      tod: o.tod ?? timeOfDay(now),
      weather,
      // A rainbow the first day the rain stops.
      rainbow: afterRain || (!o.weather && weather !== 'rain'
        && weatherFor({ ...app.world, today: addDays(app.world.today, -1) }) === 'rain'),
      // Seasonal surprises count tended days since the season began; a demo season override
      // has no real start, so it counts the last four weeks instead.
      seasonFrom: o.season ? addDays(app.world.today, -28) : null,
      season: o.season ?? seasonOf(app.world.today, app.state.settings.hemisphere),
      hour,
    };
    app.look = lookFor(app.sky);
    // The cat naps in whichever garden has the longest streak going (at least 3).
    const best = active().map((hb) => ({ id: hb.id, s: app.world.habits[hb.id].streak }))
      .filter((x) => x.s >= 3).sort((a, b) => b.s - a.s)[0];
    app.catHabitId = best?.id ?? null;
    app.sun = sunFor(hour);
    app.moon = moonFor(hour);
    sound.setEnabled(app.state.settings.sound);
    document.documentElement.dataset.theme = app.state.settings.theme ?? 'meadow';
  }

  function toast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
  }

  function showBanner(message) {
    bannerEl.textContent = message;
    bannerEl.hidden = false;
  }

  function commit(next) {
    app.state = next;
    if (!demo && !store.save(next)) {
      showBanner('Could not save. Your browser may be blocking storage. Export your garden from Settings to keep a copy.');
    }
    refresh();
    // A habit may have been archived or removed under the current screen.
    if (app.screen.name === 'plot' && !active().some((hb) => hb.id === app.screen.habitId)) {
      app.screen = { name: 'map', habitId: null };
      app.placing = false;
    }
    renderAll();
  }

  /** Run a rule-checked action, showing the rule's message instead of crashing. */
  function attempt(fn) {
    try {
      return fn();
    } catch (error) {
      if (error instanceof RuleError || error instanceof StateError) {
        toast(error.message);
        return null;
      }
      throw error;
    }
  }

  // ---------------------------------------------------------------- navigation
  function go(name, habitId = null, { placing = false } = {}) {
    app.screen = { name, habitId };
    app.placing = placing;
    app.ghost = null;
    app.drag = null;
    app.hoverId = null;
    app.tool = null;
    app.moving = null;
    app.highlightId = null;
    app.pinHighlight = false;
    app.calMonth = null;
    if (name === 'map') app.tending = false;
    hideTip();
    renderAll();
    if (placing) startPlacing();
  }

  function openPlot(habitId, opts) {
    go('plot', habitId, opts);
  }

  function startPlacing() {
    const v = viewOf(app.screen.habitId);
    app.tool = null;
    app.moving = null;
    app.placing = true;
    app.pick = defaultPick(app.screen.habitId);
    app.pickKind = kindOf(app.pick);
    app.packet = null;
    app.ghost = { x: Math.floor(v.size.w / 2), y: Math.floor(v.size.h / 2), valid: false };
    app.ghost.valid = fits(v, app.ghost.x, app.ghost.y);
    renderPanel();
    canvas.focus({ preventScroll: true });
  }

  function cancelPlacing() {
    app.placing = false;
    app.tool = null;
    app.moving = null;
    app.ghost = null;
    renderPanel();
  }

  function startTending() {
    const ids = active().filter((hb) => viewOf(hb.id).needsCheckin).map((hb) => hb.id);
    if (!ids.length) return;
    app.tending = true;
    app.tendQueue = ids;
    openPlot(ids[0], { placing: true });
  }

  // ---------------------------------------------------------------- actions
  async function createGarden() {
    const values = await addHabitDialog();
    if (!values) return;
    const next = attempt(() => addHabit(app.state, values, clock.now()));
    if (!next) return;
    const habit = next.habits.at(-1);
    commit(next);
    openPlot(habit.id, { placing: true });
  }

  function plantAt(x, y) {
    const habitId = app.screen.habitId;
    const family = app.pick ?? habitById(habitId).family;
    const packet = app.packet;
    const earnedBefore = app.world.packets.earned;
    const next = attempt(() => addCheckin(app.state, { habitId, x, y, family, ...(packet ? { packet } : {}) }, clock.now()));
    if (!next) return;
    app.packet = null;
    if (!reduceMotion()) {
      app.effects.push({ x, y, t0: performance.now(), color: FAMILY_COLORS[family].petal });
    }
    sound.pop(family);
    app.placing = false;
    app.ghost = null;
    commit(next);
    const fresh = viewOf(habitId)?.plants.find((p) => p.id === next.events.at(-1).id);
    let lucky = fresh?.rare && !packet ? `Lucky! A rare ${RARE[fresh.rare].label.toLowerCase()} seed. ` : '';
    if (app.world.packets.earned > earnedBefore) lucky = `Day ${fresh?.milestone ?? ''} milestone! You earned a rare seed packet. `;
    if (app.tending) {
      app.tendQueue = app.tendQueue.filter((id) => id !== habitId);
      const nextId = app.tendQueue[0];
      if (nextId) {
        toast(`${lucky}Seed planted. On to the next garden.`);
        openPlot(nextId, { placing: true });
      } else {
        toast(`${lucky}Every garden tended for today.`);
        go('map');
      }
    } else {
      toast(`${lucky}Seed planted. You can drag it to move it until the day ends.`);
    }
  }

  function moveSeed(id, x, y) {
    const next = attempt(() => moveCheckin(app.state, { checkinId: id, x, y }, clock.now()));
    if (next) commit(next);
  }

  async function rename(habit) {
    const name = await textDialog({ title: 'Rename garden', label: 'Garden name', value: habit.name, max: CONFIG.NAME_MAX });
    if (name === null) return;
    const next = attempt(() => renameHabit(app.state, habit.id, name));
    if (next) commit(next);
  }

  async function archive(habit) {
    const ok = await confirmDialog({
      title: `Archive "${habit.name}"?`,
      message: 'The garden is hidden from the map but its history is kept. This frees up a plot.',
      confirmLabel: 'Archive',
      danger: true,
    });
    if (!ok) return;
    const next = attempt(() => archiveHabit(app.state, habit.id, clock.now()));
    if (next) { commit(next); go('map'); }
  }

  function openSettings() {
    const dlg = settingsDialog({
      settings: app.state.settings,
      demo: Boolean(demo),
      onChange: (patch) => commit({ ...app.state, settings: { ...app.state.settings, ...patch } }),
      onExport: () => {
        const blob = new Blob([serialize(app.state)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = h('a', { href: url, download: exportFilename(new Date()) });
        document.body.append(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      },
      onImport: async (text) => {
        const imported = attempt(() => parseImport(text));
        if (!imported) return;
        const ok = await confirmDialog({
          title: 'Replace your garden?',
          message: 'Importing replaces everything in this browser with the contents of that file.',
          confirmLabel: 'Replace',
          danger: true,
        });
        if (ok) { dlg.close('ok'); commit(imported); go('map'); toast('Garden imported.'); }
      },
      onDelete: async () => {
        const ok = await confirmDialog({
          title: 'Delete everything?',
          message: 'All your gardens and check-ins will be removed from this browser. This cannot be undone. Export first if you might want them back.',
          confirmLabel: 'Delete all data',
          danger: true,
        });
        if (ok) { dlg.close('ok'); store.clear(); commit(createState()); go('map'); toast('All data deleted.'); }
      },
    });
    return dlg;
  }

  // ---------------------------------------------------------------- the shovel and decorations
  function startShovel() {
    app.placing = false;
    app.tool = 'shovel';
    app.ghost = null;
    renderPanel();
    canvas.focus({ preventScroll: true });
  }

  function startDecor(item) {
    app.placing = false;
    app.tool = 'decor';
    app.decorPick = item;
    const v = viewOf(app.screen.habitId);
    setGhost(v, Math.floor(v.size.w / 2), Math.floor(v.size.h / 2));
    renderPanel();
    canvas.focus({ preventScroll: true });
  }

  function placeDecorAt(x, y) {
    const item = app.decorPick;
    const next = attempt(() => placeDecor(app.state, { habitId: app.screen.habitId, item, x, y }, clock.now()));
    if (!next) return;
    app.tool = 'decorate';
    app.ghost = null;
    sound.place();
    commit(next);
    toast(`${CONFIG.DECOR[item].label} placed. Drag it any time to move it.`);
  }

  function replantAt(x, y) {
    const id = app.moving;
    const next = attempt(() => transplant(app.state, { checkinId: id, x, y }, clock.now()));
    if (!next) return;
    if (!reduceMotion()) app.effects.push({ x, y, t0: performance.now(), color: '#8a6444' });
    sound.dig();
    app.tool = null;
    app.moving = null;
    app.ghost = null;
    commit(next);
    toast('Replanted. The shovel is back in this garden next Monday.');
  }

  function moveDecorTo(id, x, y) {
    const next = attempt(() => moveDecor(app.state, { decorId: id, x, y }, clock.now()));
    if (next) { sound.place(); commit(next); }
  }

  function takeDecorOut(id) {
    const next = attempt(() => removeDecor(app.state, { decorId: id }, clock.now()));
    if (next) { commit(next); toast('Back in the shed. You can place it again any time.'); }
  }

  function startHarvest() {
    app.placing = false;
    app.tool = 'harvest';
    app.ghost = null;
    renderPanel();
    canvas.focus({ preventScroll: true });
  }

  async function pressPlant(plant) {
    const name = FAMILY_COLORS[plant.family].label.toLowerCase();
    const ok = await confirmDialog({
      title: `Press this ${name}?`,
      message: 'It leaves the garden and is kept in your pressed-flower album for good, with its date, mood and note. This makes room for new seeds.',
      confirmLabel: 'Press it',
    });
    if (!ok) return;
    const next = attempt(() => harvestPlant(app.state, { checkinId: plant.id }, clock.now()));
    if (!next) return;
    if (!reduceMotion()) app.effects.push({ x: plant.x, y: plant.y, t0: performance.now(), color: FAMILY_COLORS[plant.family].petal });
    sound.press();
    app.tool = null;
    app.hoverId = null;
    commit(next);
    toast(`Pressed into the album. ${plural(app.world.album.length, 'page')} so far.`);
  }

  function waterToday(plant) {
    const next = attempt(() => waterSeed(app.state, { checkinId: plant.id }, clock.now()));
    if (!next) return;
    if (!reduceMotion()) app.effects.push({ kind: 'water', x: plant.x, y: plant.y, t0: performance.now() });
    sound.water();
    commit(next);
    toast('Watered. It will sit in dark, damp soil for the rest of the day.');
  }

  function openAlbum() {
    albumDialog(app.world, app.state.habits);
  }

  // ---------------------------------------------------------------- rendering the DOM
  function renderAll() {
    todayEl.textContent = dayLabel(app.world.today);
    renderActions();
    layoutCanvas();
    renderOverlay();
    renderPanel();
  }

  function renderActions() {
    clear(actionsEl);
    const needs = active().filter((hb) => viewOf(hb.id).needsCheckin).length;
    if (needs > 0 && !app.tending) {
      actionsEl.append(h('button', { type: 'button', class: 'btn primary', onClick: startTending },
        `Tend all (${needs})`));
    }
    const on = app.state.settings.sound;
    actionsEl.append(h('button', {
      type: 'button', class: 'btn', 'aria-pressed': String(on), title: on ? 'Mute sounds' : 'Turn sounds on',
      onClick: () => commit({ ...app.state, settings: { ...app.state.settings, sound: !on } }),
    }, on ? 'Sound on' : 'Sound off'));
    actionsEl.append(h('button', { type: 'button', class: 'btn', onClick: openAlbum }, `Album (${app.world.album.length})`));
    actionsEl.append(h('button', { type: 'button', class: 'btn', onClick: openSettings }, 'Settings'));
  }

  function layoutCanvas() {
    const habit = currentHabit();
    // The smallest canvas that shows everything, then the biggest whole-number zoom that fits.
    const content = habit ? plotCanvasSize(viewOf(habit.id).size) : { w: MAP_W, h: MAP_H };
    const availW = Math.max(200, stageWrap.clientWidth - 60); // padding plus the frame
    const availH = Math.max(300, window.innerHeight - 170);
    const s = clamp(Math.floor(Math.min(availW / content.w, availH / content.h)), 1, MAX_SCALE);
    // The canvas then grows to fill the space; scenery extends to cover what the content does not.
    app.dims = {
      w: Math.max(content.w, Math.min(Math.floor(availW / s), Math.ceil(content.w * 2.2))),
      h: Math.max(content.h, Math.min(Math.floor(availH / s), Math.ceil(content.h * 1.6))),
    };
    canvas.width = app.dims.w;
    canvas.height = app.dims.h;
    canvas.style.width = `${app.dims.w * s}px`;
    canvas.style.height = `${app.dims.h * s}px`;
    stage.style.setProperty('--s', String(s));
    ctx.imageSmoothingEnabled = false;
    canvas.tabIndex = habit ? 0 : -1;
    canvas.setAttribute('aria-label', habit
      ? `${habit.name} garden. ${statusText(viewOf(habit.id))} Use the buttons below the garden to plant, or press Enter here.`
      : 'Your gardens. Use the list below to open one.');
  }

  function renderOverlay() {
    clear(overlay);
    if (app.screen.name !== 'map') return;
    const habits = active();
    const { w: W, h: Hh } = app.dims;
    const { ox, oy } = mapLayout(W, Hh);
    habits.forEach((hb, i) => {
      const r = slotRect(i, ox, oy);
      const v = viewOf(hb.id);
      overlay.append(h('button', {
        type: 'button',
        class: 'slot',
        'aria-label': `${hb.name}. ${STATUS_LABEL[v.status]}. Open garden.`,
        style: { left: pct(r.x - 2, W), top: pct(r.y - 2, Hh), width: pct(r.w + 4, W), height: pct(r.h + 16, Hh) },
        onClick: () => openPlot(hb.id),
      }, h('span', { class: `chip ${v.status}` }, hb.name)));
    });
    if (habits.length < CONFIG.MAX_HABITS) {
      const r = slotRect(habits.length, ox, oy);
      overlay.append(h('button', {
        type: 'button',
        class: 'slot add',
        'aria-label': 'Add a garden',
        style: { left: pct(r.x - 2, W), top: pct(r.y - 2, Hh), width: pct(r.w + 4, W), height: pct(r.h + 4, Hh) },
        onClick: createGarden,
      }));
    }
  }

  /** The flower to pre-select: the one used for this garden's most recent seed, else its own. */
  function defaultPick(habitId) {
    const last = app.state.events
      .filter((e) => e.t === 'checkin' && e.habit === habitId)
      .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.ts - a.ts))[0];
    return last?.family ?? habitById(habitId).family;
  }

  const speciesOfKind = (kind) => Object.keys(CONFIG.SPECIES).filter((id) => CONFIG.SPECIES[id] === kind);

  /** Can the spot be used by the plant being placed (or by the plant being moved)? */
  function fits(view, x, y, ignoreId = null) {
    const kind = ignoreId
      ? (view.plants.find((p) => p.id === ignoreId)?.kind ?? 'flower')
      : kindOf(app.pick ?? 'tulip');
    return canPlant(view, x, y, ignoreId, kind);
  }

  /** Choose which plant the next seed grows into. A bigger plant needs more room, so re-check the spot. */
  function choose(species) {
    app.pick = species;
    app.pickKind = kindOf(species);
    const v = viewOf(app.screen.habitId);
    if (app.ghost) app.ghost.valid = fits(v, app.ghost.x, app.ghost.y);
    renderPanel();
    canvas.focus({ preventScroll: true });
  }

  /** The seed picker: a tab per kind (flowers, shrubs, trees), then a packet per species. */
  function renderPackets() {
    const unlocked = app.world.unlocked;
    const kind = app.pickKind;
    const tabs = h('div', { class: 'kind-tabs', role: 'tablist', 'aria-label': 'Kind of plant' },
      Object.keys(CONFIG.KINDS).map((k) => h('button', {
        type: 'button',
        role: 'tab',
        'aria-selected': String(k === kind),
        class: `kind-tab${k === kind ? ' selected' : ''}${unlocked[k] ? '' : ' locked'}`,
        onClick: () => { app.pickKind = k; renderPanel(); },
      }, CONFIG.KINDS[k].label, unlocked[k] ? null : lockIcon(2))));

    const open = unlocked[kind];
    const packets = h('div', { class: 'packets', role: 'radiogroup', 'aria-label': 'Choose a seed' },
      speciesOfKind(kind).map((key, i) => h('button', {
        type: 'button',
        role: 'radio',
        disabled: !open,
        'aria-checked': String(app.pick === key),
        class: `packet${app.pick === key ? ' selected' : ''}`,
        title: open ? `${FAMILY_COLORS[key].label} (press ${i + 1})` : 'Locked',
        onClick: () => choose(key),
      }, spriteThumb(key, previewStage(key), 2), h('span', { class: 'packet-name' }, FAMILY_COLORS[key].label))));

    const note = open ? null : h('p', { class: 'note' },
      `${CONFIG.KINDS[kind].label} unlock after ${CONFIG.UNLOCK_AT[kind]} seeds planted. You have planted ${app.world.seedsPlanted}.`);
    const sizeNote = open && kind !== 'flower'
      ? h('p', { class: 'note' }, `${CONFIG.KINDS[kind].label} grow slowly and need more room.`)
      : null;
    const v = viewOf(app.screen.habitId);
    const full = open && app.pick && !hasRoom(v, kindOf(app.pick))
      ? h('div', { class: 'full-note' },
        h('p', {}, kind === 'flower'
          ? 'This bed is full. Press a plant that has bloomed into your album to make room.'
          : `There is no room left for ${CONFIG.KINDS[kind].label.toLowerCase()} here. Pick a flower, or press a grown plant into your album.`),
        h('button', { type: 'button', class: 'btn', onClick: startHarvest }, 'Press a plant'))
      : null;
    return h('div', { class: 'picker' }, tabs, packets, ...(note ? [note] : []), ...(sizeNote ? [sizeNote] : []),
      ...(full ? [full] : []), ...(app.world.packets.left > 0 ? [renderRarePackets()] : []));
  }

  /** Rare seed packets earned at milestones: spend one to make this seed a rare colour. */
  function renderRarePackets() {
    const left = app.world.packets.left;
    return h('div', { class: 'rare-packets' },
      h('p', { class: 'hint-strong' }, `Rare seed packets: ${left}`),
      h('div', { class: 'row', role: 'radiogroup', 'aria-label': 'Use a rare seed packet' },
        CONFIG.RARES.map((r) => h('button', {
          type: 'button',
          role: 'radio',
          'aria-checked': String(app.packet === r),
          class: `rare-btn${app.packet === r ? ' selected' : ''}`,
          style: `--rare: ${RARE[r].petalPal.base}`,
          onClick: () => { app.packet = app.packet === r ? null : r; renderPanel(); canvas.focus({ preventScroll: true }); },
        }, h('span', { class: 'rare-dot' }), RARE[r].label))),
      h('p', { class: 'note' }, app.packet ? `This seed will grow ${RARE[app.packet].label.toLowerCase()}. Click it again to keep the packet.` : 'You earn one at every streak milestone.'));
  }

  function renderPanel() {
    clear(panel);
    if (app.screen.name === 'plot') renderPlotPanel();
    else renderMapPanel();
  }

  function renderMapPanel() {
    const habits = active();
    if (!habits.length) {
      panel.append(
        h('h2', {}, 'Welcome to your garden'),
        h('p', {}, 'Every habit you want to keep becomes its own garden. Each day you do it, plant a seed and watch it grow. Miss days and weeds creep in; come back and everything recovers.'),
        h('button', { type: 'button', class: 'btn primary', onClick: createGarden }, 'Plant your first garden'),
      );
      return;
    }
    panel.append(
      h('h2', {}, 'Your gardens'),
      ...(app.world.perfectDays.includes(app.world.today)
        ? [h('p', { class: 'perfect-note' }, 'Perfect day: every garden that was due is tended. A golden butterfly is visiting the map.')]
        : []),
      ...(app.sky.tod === 'night' && habits.some((hb) => viewOf(hb.id).bestStreak >= 5)
        ? [h('p', { class: 'note' }, 'Each garden with a best streak of 5 or more has its own constellation in the night sky. Longer streaks add stars.')]
        : []),
      ...(app.catHabitId
        ? [h('p', { class: 'note' }, `A cat is napping by "${habitById(app.catHabitId).name}", your longest streak going.`)]
        : []),
      h('ul', { class: 'cards' }, habits.map((hb) => {
        const v = viewOf(hb.id);
        return h('li', {}, h('button', { type: 'button', class: `card ${v.status}`, onClick: () => openPlot(hb.id) },
          h('span', { class: 'card-thumb' }, spriteThumb(hb.family, 'bloom', 2)),
          h('span', { class: 'card-body' },
            h('strong', {}, hb.name),
            h('span', { class: 'meta' }, describeSchedule(hb.schedule)),
            h('span', { class: 'stats' },
              h('span', { class: 'stat' }, flameIcon(2), streakText(hb, v)),
              h('span', { class: 'stat' }, sproutIcon(2), plural(v.totalCheckins, 'seed'))),
            h('span', { class: `badge ${v.status}` }, STATUS_LABEL[v.status]),
            h('span', { class: 'hint' }, statusText(v)))));
      })),
      habits.length < CONFIG.MAX_HABITS
        ? h('button', { type: 'button', class: 'btn', onClick: createGarden }, 'Add a garden')
        : h('p', { class: 'note' }, `You are tending the most gardens you can at once (${CONFIG.MAX_HABITS}).`),
      renderOverviewCalendar(habits),
    );
  }

  function renderPlotPanel() {
    const habit = currentHabit();
    if (!habit) return;
    const v = viewOf(habit.id);
    const tendingNote = app.tending
      ? h('p', { class: 'note' }, `Tending ${app.tendQueue.length} garden${app.tendQueue.length === 1 ? '' : 's'} left, including this one.`)
      : null;

    const plantRow = [];
    if (app.placing) {
      plantRow.push(
        h('p', { class: 'hint-strong' }, 'Pick a seed, then click a spot in the garden. With a keyboard: number keys pick a plant, arrow keys move (Shift goes faster), Enter plants.'),
        h('button', { type: 'button', class: 'btn', onClick: cancelPlacing }, 'Cancel'),
      );
    } else if (app.tool) {
      // The tools draw their own instructions below.
    } else if (!v.checkedInToday) {
      plantRow.push(h('button', {
        type: 'button', class: `btn ${v.needsCheckin ? 'primary' : ''}`, onClick: startPlacing,
      }, v.needsCheckin ? "Plant today's seed" : 'Plant an extra seed'));
    } else {
      plantRow.push(h('p', { class: 'hint-strong' }, "Today's seed is planted. Drag it to move it until the day ends."));
    }

    panel.append(
      h('div', { class: 'plot-head' },
        h('h2', {}, habit.name),
        h('span', { class: `badge ${v.status}` }, STATUS_LABEL[v.status])),
      h('p', { class: 'meta' }, describeSchedule(habit.schedule)),
      h('p', { class: 'stats' },
        h('span', { class: 'stat' }, flameIcon(2), streakText(habit, v)),
        h('span', { class: 'stat' }, sproutIcon(2), `${plural(v.totalCheckins, 'seed')} planted`)),
      h('p', {}, statusText(v)),
      ...(tendingNote ? [tendingNote] : []),
      ...(app.placing ? [renderPackets()] : []),
      ...(plantRow.length ? [h('div', { class: 'row' }, plantRow)] : []),
      ...(!app.placing && !app.tool && v.checkedInToday ? [renderMoodRow(v)].filter(Boolean) : []),
      ...(app.placing ? [] : [renderTools(v)]),
      renderGardenCalendar(v),
      h('div', { class: 'row spread' },
        h('button', { type: 'button', class: 'btn', onClick: () => go('map') }, 'Back to map'),
        h('span', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onClick: () => rename(habit) }, 'Rename'),
          h('button', { type: 'button', class: 'btn', onClick: () => archive(habit) }, 'Archive'))),
    );
  }

  /** After planting: how did it go? A mood tints today's flower; a note is shown on hover. */
  function renderMoodRow(v) {
    const id = v.days[app.world.today]?.plantId;
    const plant = v.plants.find((p) => p.id === id);
    if (!plant) return null;
    const note = h('input', {
      type: 'text', class: 'note-input', maxlength: CONFIG.NOTE_MAX, value: plant.note ?? '',
      placeholder: 'A note for today (optional)', 'aria-label': 'Note for today',
    });
    const save = (mood) => {
      const next = attempt(() => annotateCheckin(app.state, { checkinId: id, mood, note: note.value }, clock.now()));
      if (next) { commit(next); toast('Saved.'); }
    };
    const water = plant.watered
      ? h('p', { class: 'watered' }, 'Watered today.')
      : h('button', { type: 'button', class: 'btn water-btn', onClick: () => waterToday(plant) }, 'Water it');
    return h('div', { class: 'mood' },
      h('div', { class: 'row spread' }, h('p', { class: 'hint-strong' }, 'How did it go?'), water),
      h('div', { class: 'mood-row', role: 'radiogroup', 'aria-label': 'Mood' },
        MOODS.map((m, i) => h('button', {
          type: 'button',
          role: 'radio',
          'aria-checked': String(plant.mood === i),
          class: `mood-btn${plant.mood === i ? ' selected' : ''}`,
          style: `--mood: ${m.color}`,
          onClick: () => save(plant.mood === i ? null : i),
        }, m.label))),
      h('div', { class: 'row note-row' }, note,
        h('button', { type: 'button', class: 'btn', onClick: () => save(plant.mood ?? null) }, 'Save note')));
  }

  /** The shovel and the decorations: closed buttons, or the active tool's instructions. */
  function renderTools(v) {
    if (app.tool === 'harvest') {
      return h('div', { class: 'tools active' },
        h('p', { class: 'hint-strong' }, 'Click a plant that has bloomed to press it into your album.'),
        h('button', { type: 'button', class: 'btn', onClick: cancelPlacing }, 'Cancel'));
    }
    if (app.tool === 'shovel' || app.tool === 'replant') {
      const msg = app.tool === 'shovel'
        ? 'Click a plant that has bloomed to dig it up.'
        : 'Now click where it should go. The shovel can be used once a week in each garden.';
      return h('div', { class: 'tools active' },
        h('p', { class: 'hint-strong' }, msg),
        h('button', { type: 'button', class: 'btn', onClick: cancelPlacing }, 'Cancel'));
    }
    if (app.tool === 'decorate' || app.tool === 'decor') {
      const here = new Map(v.decor.map((d) => [d.item, d]));
      const items = Object.keys(CONFIG.DECOR).map((item) => {
        const spec = CONFIG.DECOR[item];
        const open = app.world.decorUnlocked[item];
        const placed = here.get(item);
        const status = placed ? 'In this garden' : open ? 'Ready to place' : `Locked: ${spec.hint}`;
        return h('div', { class: `decor-item${app.tool === 'decor' && app.decorPick === item ? ' selected' : ''}${open ? '' : ' locked'}` },
          h('button', {
            type: 'button',
            class: 'decor-pick',
            disabled: !open || Boolean(placed),
            'aria-label': `${spec.label}. ${status}`,
            onClick: () => startDecor(item),
          }, decorThumb(item, 2), h('span', { class: 'packet-name' }, spec.label)),
          placed
            ? h('button', { type: 'button', class: 'link-btn', onClick: () => takeDecorOut(placed.id) }, 'Remove')
            : h('span', { class: 'decor-status' }, open ? 'Ready' : spec.hint));
      });
      const msg = app.tool === 'decor'
        ? `Click a spot for the ${CONFIG.DECOR[app.decorPick].label.toLowerCase()}.`
        : 'Pick a decoration to place. Ones already in the garden can be dragged to move them.';
      return h('div', { class: 'tools active' },
        h('p', { class: 'hint-strong' }, msg),
        h('div', { class: 'decor-grid' }, items),
        h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn', onClick: cancelPlacing }, 'Done')));
    }
    return h('div', { class: 'tools' },
      h('button', {
        type: 'button', class: 'btn', disabled: v.shovelLeft <= 0, onClick: startShovel,
        title: 'Dig up a plant that has bloomed and replant it. Once a week per garden.',
      }, v.shovelLeft > 0 ? 'Shovel' : 'Shovel used this week'),
      h('button', {
        type: 'button', class: 'btn', onClick: startHarvest,
        title: 'Press a plant that has bloomed into your album. It leaves the garden and makes room.',
      }, 'Press'),
      h('button', { type: 'button', class: 'btn', onClick: () => { app.tool = 'decorate'; renderPanel(); } }, 'Decorate'));
  }

  /** This garden's calendar. Hover or click a tended day to find the plant from that day. */
  function renderGardenCalendar(v) {
    const month = app.calMonth ?? app.world.today.slice(0, 7);
    const byId = new Map(v.plants.map((p) => [p.id, p]));
    const words = {
      rain: 'rain day (forgiven)', missed: 'missed', off: 'not due', waiting: "waiting for today's seed", open: 'no seed',
    };
    return h('section', { class: 'cal-wrap' },
      h('h3', {}, 'Calendar'),
      renderCalendar({
        month,
        today: app.world.today,
        onMonth: (step) => { app.calMonth = shiftMonth(month, step); renderPanel(); },
        cell: (day) => {
          const info = v.days[day];
          if (!info || day > app.world.today) return { state: 'empty', label: dayLabel(day) };
          if (info.state !== 'tended') return { state: info.state, label: `${dayLabel(day)}: ${words[info.state]}` };
          const plant = byId.get(info.plantId);
          if (!plant) return { state: 'tended', color: '#8a6a50', label: `${dayLabel(day)}: tended (that plant has since died)` };
          return {
            state: 'tended',
            color: FAMILY_COLORS[plant.family].petal,
            label: `${dayLabel(day)}: tended, ${FAMILY_COLORS[plant.family].label.toLowerCase()}${plant.mood !== null && plant.mood !== undefined ? `, felt ${MOODS[plant.mood].label.toLowerCase()}` : ''}${plant.note ? `. "${plant.note}"` : ''}. Click to find it.`,
            onHover: () => { app.highlightId = plant.id; },
            onLeave: () => { if (!app.pinHighlight) app.highlightId = null; },
            onPick: () => {
              const same = app.pinHighlight && app.highlightId === plant.id;
              app.pinHighlight = !same;
              app.highlightId = same ? null : plant.id;
            },
          };
        },
        legend: [['tended', 'Tended'], ['missed', 'Missed'], ['rain', 'Rain day'], ['off', 'Not due']],
      }));
  }

  /** All gardens at once: how many of the day's due gardens were tended. */
  function renderOverviewCalendar(habits) {
    const month = app.calMonth ?? app.world.today.slice(0, 7);
    return h('section', { class: 'cal-wrap' },
      h('h3', {}, 'This month'),
      renderCalendar({
        month,
        today: app.world.today,
        onMonth: (step) => { app.calMonth = shiftMonth(month, step); renderPanel(); },
        cell: (day) => {
          if (day > app.world.today) return { state: 'empty', label: dayLabel(day) };
          let due = 0;
          let done = 0;
          for (const hb of habits) {
            const s = viewOf(hb.id).days[day]?.state;
            if (s === 'tended') { done += 1; due += 1; } else if (s === 'missed' || s === 'rain' || s === 'waiting') due += 1;
          }
          let state = 'off';
          if (due > 0 && done === due) state = 'perfect';
          else if (done > 0) state = 'some';
          else if (due > 0) state = day === app.world.today ? 'waiting' : 'missed';
          return { state, label: `${dayLabel(day)}: ${done} of ${due} gardens tended` };
        },
        legend: [['perfect', 'All tended'], ['some', 'Some'], ['missed', 'None']],
      }));
  }

  function buildDemoBar() {
    const label = h('span', { class: 'demo-date' });
    const slider = h('input', {
      type: 'range', min: '-59', max: '14', value: '0', 'aria-label': 'Move through time',
      onInput: (e) => {
        clock.offset.days = Number(e.target.value);
        refresh();
        renderAll();
        label.textContent = dayLabel(app.world.today);
      },
    });
    const pick = (key, label, options) => h('label', { class: 'demo-pick' }, label,
      h('select', {
        onChange: (e) => { app.skyOverride[key] = e.target.value || null; refresh(); },
      }, h('option', { value: '' }, 'Auto'), options.map((o) => h('option', { value: o }, o[0].toUpperCase() + o.slice(1)))));
    return h('div', { class: 'demo-bar' },
      h('strong', {}, 'Demo garden'), h('span', {}, 'Not saved. Scrub through time:'), slider, label,
      pick('tod', 'Time', ['dawn', 'day', 'dusk', 'night']),
      pick('weather', 'Weather', ['sunny', 'cloudy', 'overcast', 'rain', 'rainbow']),
      pick('season', 'Season', ['spring', 'summer', 'autumn', 'winter']));
  }

  // ---------------------------------------------------------------- pointer and keyboard on the plot
  function toPlotPoint(e) {
    const r = canvas.getBoundingClientRect();
    const o = plotOrigin(app.dims.w, app.dims.h, viewOf(currentHabit().id).size);
    return {
      x: Math.round(((e.clientX - r.left) / r.width) * app.dims.w - o.x),
      y: Math.round(((e.clientY - r.top) / r.height) * app.dims.h - o.y),
    };
  }

  function hideTip() {
    tipEl.hidden = true;
  }

  function showTipText(text, e) {
    const r = stage.getBoundingClientRect();
    tipEl.textContent = text;
    tipEl.style.left = `${e.clientX - r.left}px`;
    tipEl.style.top = `${e.clientY - r.top}px`;
    tipEl.hidden = false;
  }

  function plantTip(plant) {
    const bits = [FAMILY_COLORS[plant.family].label, dayLabel(plant.day), plant.stage];
    if (plant.drooping) bits.push('wilting');
    if (plant.stalled && plant.stage !== 'mature') bits.push('stalled by a weed');
    if (plant.milestone) bits.push(`day ${plant.milestone} milestone`);
    if (plant.moon) bits.push('moon flower');
    if (plant.rare) bits.push(`rare ${plant.rare}`);
    if (plant.mood !== null && plant.mood !== undefined) bits.push(MOODS[plant.mood].label.toLowerCase());
    if (plant.note) bits.push(`"${plant.note}"`);
    return bits.join(' · ');
  }

  const isGrown = (p) => p.stage === 'bloom' || p.stage === 'mature';
  const aiming = () => app.placing || app.tool === 'decor' || app.tool === 'replant';

  /** Is (x, y) a good spot for whatever is being placed right now? */
  function spotOk(view, x, y) {
    if (app.tool === 'decor') return canPlaceDecor(view, x, y, app.decorPick);
    if (app.tool === 'replant') return fits(view, x, y, app.moving);
    return fits(view, x, y);
  }

  function setGhost(view, x, y) {
    app.ghost = {
      x,
      y,
      valid: spotOk(view, x, y),
      decor: app.tool === 'decor' ? app.decorPick : null,
      plant: app.tool === 'replant' ? view.plants.find((p) => p.id === app.moving) : null,
    };
  }

  /** Put whatever is being placed (a seed, a decoration, a dug-up plant) at the ghost's spot. */
  function commitAim() {
    const g = app.ghost;
    if (!g) return;
    if (!g.valid) { toast('Not enough room there. Try another spot.'); return; }
    if (app.tool === 'decor') placeDecorAt(g.x, g.y);
    else if (app.tool === 'replant') replantAt(g.x, g.y);
    else plantAt(g.x, g.y);
  }

  canvas.addEventListener('pointermove', (e) => {
    const habit = currentHabit();
    if (!habit) return;
    const v = viewOf(habit.id);
    const p = toPlotPoint(e);
    const x = clamp(p.x, 0, v.size.w - 1);
    const y = clamp(p.y, 0, v.size.h - 1);
    if (app.drag) {
      const valid = app.drag.what === 'decor'
        ? canPlaceDecor(v, x, y, app.drag.item, app.drag.id)
        : fits(v, x, y, app.drag.id);
      app.drag = { ...app.drag, x, y, valid };
      return;
    }
    if (aiming()) { setGhost(v, x, y); return; }
    const plant = hitPlant(v, p.x, p.y);
    if (app.tool === 'harvest') {
      app.hoverId = plant && isGrown(plant) ? plant.id : null;
      if (plant) showTipText(isGrown(plant) ? `Press this ${FAMILY_COLORS[plant.family].label.toLowerCase()}` : 'Not in bloom yet', e);
      else hideTip();
      canvas.style.cursor = plant && isGrown(plant) ? 'pointer' : 'default';
      return;
    }
    if (app.tool === 'shovel') {
      app.hoverId = plant && isGrown(plant) ? plant.id : null;
      if (plant) showTipText(isGrown(plant) ? `Dig up this ${FAMILY_COLORS[plant.family].label.toLowerCase()}` : 'Too young to move', e);
      else hideTip();
      canvas.style.cursor = plant && isGrown(plant) ? 'pointer' : 'default';
      return;
    }
    const decor = plant ? null : hitDecor(v, p.x, p.y);
    const before = app.hoverId;
    app.hoverId = plant?.id ?? decor?.id ?? null;
    if (plant && before !== plant.id) sound.chime(plant.family);
    if (plant) showTipText(plantTip(plant), e);
    else if (decor) showTipText(`${CONFIG.DECOR[decor.item].label} · drag to move`, e);
    else hideTip();
    canvas.style.cursor = (plant && plant.day === app.world.today) || decor ? 'grab' : 'default';
  });

  canvas.addEventListener('pointerdown', (e) => {
    const habit = currentHabit();
    if (!habit) return;
    const v = viewOf(habit.id);
    const p = toPlotPoint(e);
    const x = clamp(p.x, 0, v.size.w - 1);
    const y = clamp(p.y, 0, v.size.h - 1);
    if (aiming()) { setGhost(v, x, y); return; }
    const plant = hitPlant(v, p.x, p.y);
    if (app.tool === 'harvest') {
      if (!plant) return;
      if (!isGrown(plant)) { toast('Only plants that have bloomed can be pressed.'); return; }
      hideTip();
      pressPlant(plant);
      return;
    }
    if (app.tool === 'shovel') {
      if (!plant) return;
      if (!isGrown(plant)) { toast('Only plants that have bloomed can be dug up.'); return; }
      app.tool = 'replant';
      app.moving = plant.id;
      app.ignoreNextUp = true; // the release of this click picks the plant up; the next click places it
      app.hoverId = null;
      hideTip();
      setGhost(v, x, y);
      renderPanel();
      return;
    }
    const decor = plant ? null : hitDecor(v, p.x, p.y);
    if (decor) {
      app.drag = {
        what: 'decor', id: decor.id, item: decor.item, x: decor.x, y: decor.y, valid: true, from: { x: decor.x, y: decor.y },
      };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      hideTip();
      return;
    }
    if (!plant) return;
    app.hoverId = plant.id;
    showTipText(plantTip(plant), e);
    if (plant.day === app.world.today) {
      app.drag = { what: 'plant', id: plant.id, x: plant.x, y: plant.y, valid: true, from: { x: plant.x, y: plant.y } };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    }
  });

  canvas.addEventListener('pointerup', () => {
    if (!currentHabit()) return;
    if (app.ignoreNextUp) { app.ignoreNextUp = false; return; }
    if (app.drag) {
      const d = app.drag;
      app.drag = null;
      canvas.style.cursor = 'default';
      if (Math.hypot(d.x - d.from.x, d.y - d.from.y) <= 1) return;
      if (!d.valid) { toast('Not enough room there. Try a different spot.'); return; }
      if (d.what === 'decor') moveDecorTo(d.id, d.x, d.y);
      else moveSeed(d.id, d.x, d.y);
      return;
    }
    if (aiming() && app.ghost) commitAim();
  });

  canvas.addEventListener('pointerleave', () => {
    if (!app.drag) { app.hoverId = null; hideTip(); }
  });

  canvas.addEventListener('keydown', (e) => {
    const habit = currentHabit();
    if (!habit) return;
    const v = viewOf(habit.id);
    if (e.key === 'Escape' && (app.placing || app.tool)) { e.preventDefault(); cancelPlacing(); return; }
    if (!aiming()) {
      if (e.key === 'Enter' && !v.checkedInToday && !app.tool) { e.preventDefault(); startPlacing(); }
      return;
    }
    const step = e.shiftKey ? 16 : 4;
    let { x, y } = app.ghost ?? { x: Math.floor(v.size.w / 2), y: Math.floor(v.size.h / 2) };
    switch (e.key) {
      case 'ArrowLeft': x -= step; break;
      case 'ArrowRight': x += step; break;
      case 'ArrowUp': y -= step; break;
      case 'ArrowDown': y += step; break;
      case 'Enter': e.preventDefault(); commitAim(); return;
      default:
        if (app.placing && /^[1-8]$/.test(e.key)) {
          const species = speciesOfKind(app.pickKind)[Number(e.key) - 1];
          if (species && app.world.unlocked[app.pickKind]) { e.preventDefault(); choose(species); }
        }
        return;
    }
    e.preventDefault();
    setGhost(v, clamp(x, 0, v.size.w - 1), clamp(y, 0, v.size.h - 1));
  });

  // ---------------------------------------------------------------- the draw loop
  function frame(ts) {
    const reduce = reduceMotion();
    const t = ts / 1000;
    app.effects = app.effects.filter((fx) => ts - fx.t0 < (fx.kind === 'water' ? 950 : 650));
    const habit = currentHabit();
    if (habit) {
      drawPlot(ctx, habit, viewOf(habit.id), app.world.today, {
        w: app.dims.w,
        h: app.dims.h,
        time: t,
        amp: reduce ? 0 : 1.2,
        hoverId: app.hoverId,
        ghost: aiming() ? app.ghost : null,
        shovel: app.tool === 'shovel' || app.tool === 'harvest',
        catHere: app.catHabitId === habit.id,
        packet: app.placing ? app.packet : null,
        moving: app.tool === 'replant' ? app.moving : null,
        highlightId: app.highlightId,
        sky: app.sky,
        look: app.look,
        sun: app.sun,
        reduce,
        pick: app.placing ? app.pick : null,
        drag: app.drag,
        effects: app.effects,
        now: ts,
      });
    } else {
      drawMap(ctx, active(), app.world, {
        w: app.dims.w, h: app.dims.h, time: t, reduce, sky: app.sky, look: app.look, sun: app.sun, moon: app.moon,
        canAdd: active().length < CONFIG.MAX_HABITS,
        catHabitId: app.catHabitId,
      });
    }
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- start
  refresh();
  if (status === 'corrupt') showBanner('Your saved garden could not be read, so you are starting fresh. A copy of the old data was kept in this browser.');
  if (status === 'unavailable') showBanner('This browser is blocking storage, so your garden will not be saved. Export it from Settings if you want to keep it.');
  renderAll();
  requestAnimationFrame(frame);

  // Browsers allow sound only after a click or key press.
  document.addEventListener('pointerdown', () => sound.unlock());
  document.addEventListener('keydown', () => sound.unlock());

  let resizePending = false;
  window.addEventListener('resize', () => {
    if (resizePending) return;
    resizePending = true;
    requestAnimationFrame(() => {
      resizePending = false;
      layoutCanvas();
      renderOverlay(); // the clickable signs must follow the scene
    });
  });
  const recheckDay = () => {
    const before = app.world.today;
    refresh();
    if (app.world.today !== before) renderAll();
  };
  setInterval(recheckDay, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) recheckDay(); });

  return app;
}
