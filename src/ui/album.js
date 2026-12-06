// The pressed-flower album: everything you have harvested, kept forever, plus a collection page
// showing which species and rare colours you have ever grown.

import { h } from './dom.js';
import { openModal } from './dialogs.js';
import { CONFIG } from '../core/config.js';
import { parseDay } from '../core/time.js';
import { FAMILY_COLORS, MOODS, RARE } from '../render/palette.js';
import { spriteThumb, previewStage } from '../render/sprites.js';

const shortDate = (day) => parseDay(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function collectionPage(world) {
  const found = new Set(world.collection.species);
  const all = Object.keys(CONFIG.SPECIES);
  return h('section', { class: 'album-collection' },
    h('h3', {}, `Species found: ${found.size} of ${all.length}`),
    h('div', { class: 'species-grid' }, all.map((id) => h('span', {
      class: `species${found.has(id) ? '' : ' unfound'}`,
      title: found.has(id) ? FAMILY_COLORS[id].label : 'Not grown yet',
    }, spriteThumb(id, previewStage(id), 2), h('span', { class: 'species-name' }, found.has(id) ? FAMILY_COLORS[id].label : '?')))),
    h('div', { class: 'rare-row' },
      CONFIG.RARES.map((r) => h('span', { class: 'rare-chip', style: `--rare: ${RARE[r].petalPal.base}` },
        h('span', { class: 'rare-dot' }), `${RARE[r].label}: ${world.collection.rares[r] ?? 0}`)),
      h('span', { class: 'rare-chip plain' }, `Milestones: ${world.collection.milestones}`),
      h('span', { class: 'rare-chip plain' }, `Rare seed packets left: ${world.packets.left}`)));
}

function pressedCard(entry, habitName) {
  const name = FAMILY_COLORS[entry.family].label;
  const bits = [];
  if (entry.rare) bits.push(`rare ${RARE[entry.rare].label.toLowerCase()}`);
  if (entry.milestone) bits.push(`day ${entry.milestone} milestone`);
  if (entry.moon) bits.push('moon flower');
  if (entry.mood !== null && entry.mood !== undefined) bits.push(`felt ${MOODS[entry.mood].label.toLowerCase()}`);
  return h('li', { class: `pressed${entry.rare ? ' is-rare' : ''}` },
    h('span', { class: 'pressed-thumb' }, spriteThumb(entry.family, entry.stage, 3, Boolean(entry.milestone), entry.rare)),
    h('span', { class: 'pressed-body' },
      h('strong', {}, entry.rare ? `${RARE[entry.rare].label} ${name.toLowerCase()}` : name),
      h('span', { class: 'meta' }, habitName),
      h('span', { class: 'meta' }, `Planted ${shortDate(entry.plantedDay)} · pressed ${shortDate(entry.pressedDay)}`),
      ...(bits.length ? [h('span', { class: 'meta' }, bits.join(' · '))] : []),
      ...(entry.note ? [h('span', { class: 'pressed-note' }, `"${entry.note}"`)] : [])));
}

/** Open the album. `habits` is every habit (archived ones too, so old pages keep their names). */
export function albumDialog(world, habits) {
  const names = new Map(habits.map((hb) => [hb.id, hb.name]));
  const pages = world.album.length
    ? h('ul', { class: 'pressed-list' }, world.album.map((e) => pressedCard(e, names.get(e.habitId) ?? 'A garden')))
    : h('p', { class: 'note' }, 'No pressed flowers yet. When a plant has bloomed, use Press in its garden to keep it here forever. It also makes room when a bed is full.');
  const dlg = openModal('Pressed-flower album',
    collectionPage(world),
    h('h3', {}, `Pressed (${world.album.length})`),
    pages,
    h('div', { class: 'row end' }, h('button', { type: 'button', class: 'btn', onClick: () => dlg.close('ok') }, 'Close')));
  dlg.classList.add('album');
  return dlg;
}
