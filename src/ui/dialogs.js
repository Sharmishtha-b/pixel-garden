// Modal dialogs built on the native <dialog> element (focus trap and Escape come free).

import { h } from './dom.js';
import { CONFIG } from '../core/config.js';
import { FAMILY_COLORS } from '../render/palette.js';
import { spriteThumb } from '../render/sprites.js';

export function openModal(title, ...content) {
  const dlg = h('dialog', { class: 'modal', 'aria-label': title },
    h('div', { class: 'modal-body' }, h('h2', {}, title), ...content));
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close('cancel'); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const dlg = openModal(
      title,
      h('p', {}, message),
      h('div', { class: 'row end' },
        h('button', { type: 'button', class: 'btn', onClick: () => dlg.close('cancel') }, 'Cancel'),
        h('button', { type: 'button', class: `btn ${danger ? 'danger' : 'primary'}`, onClick: () => dlg.close('ok') }, confirmLabel)),
    );
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'));
  });
}

export function textDialog({ title, label, value = '', max = 40, confirmLabel = 'Save' }) {
  return new Promise((resolve) => {
    let result = null;
    const input = h('input', { type: 'text', id: 'text-dialog', maxlength: max, required: true, value, autocomplete: 'off' });
    const form = h('form', {
      class: 'form',
      onSubmit: (e) => { e.preventDefault(); result = input.value; dlg.close('ok'); },
    },
    h('label', { for: 'text-dialog' }, label), input,
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'btn', onClick: () => dlg.close('cancel') }, 'Cancel'),
      h('button', { type: 'submit', class: 'btn primary' }, confirmLabel)));
    const dlg = openModal(title, form);
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' ? result : null));
    input.focus();
    input.select();
  });
}

/** Ask for a new garden: name, schedule and flower family. Resolves to the values, or null. */
export function addHabitDialog() {
  return new Promise((resolve) => {
    let result = null;
    const name = h('input', {
      type: 'text', id: 'habit-name', maxlength: CONFIG.NAME_MAX, required: true,
      placeholder: 'e.g. Read 20 pages', autocomplete: 'off',
    });
    const weeklyN = h('select', { id: 'habit-n', 'aria-label': 'Times per week' },
      [1, 2, 3, 4, 5, 6].map((i) => h('option', { value: String(i), selected: i === 3 }, String(i))));

    const schedChoice = (value, label, extra) => h('label', { class: 'choice' },
      h('input', { type: 'radio', name: 'sched', value, checked: value === 'daily' }),
      h('span', {}, label), extra);

    const families = CONFIG.FAMILIES.map((key, i) => h('label', { class: 'swatch' },
      h('input', { type: 'radio', name: 'family', value: key, checked: i === 0 }),
      h('span', { class: 'dot' }, spriteThumb(key, 'bloom', 2)),
      h('span', {}, FAMILY_COLORS[key].label)));

    const form = h('form', {
      class: 'form',
      onSubmit: (e) => {
        e.preventDefault();
        const type = form.elements.sched.value;
        result = {
          name: name.value,
          schedule: type === 'weekly' ? { type, n: Number(weeklyN.value) } : { type },
          family: form.elements.family.value,
        };
        dlg.close('ok');
      },
    },
    h('label', { for: 'habit-name' }, 'What habit is this garden for?'), name,
    h('fieldset', {},
      h('legend', {}, 'How often?'),
      schedChoice('daily', 'Every day'),
      schedChoice('weekdays', 'Weekdays only'),
      schedChoice('weekly', 'Times a week', weeklyN)),
    h('fieldset', {},
      h('legend', {}, 'Favorite flower'),
      h('div', { class: 'swatches' }, families),
      h('p', { class: 'note' }, 'You can pick a different flower for any seed you plant.')),
    h('div', { class: 'row end' },
      h('button', { type: 'button', class: 'btn', onClick: () => dlg.close('cancel') }, 'Cancel'),
      h('button', { type: 'submit', class: 'btn primary' }, 'Create garden')));

    const dlg = openModal('New garden', form);
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok' ? result : null));
    name.focus();
  });
}

export function settingsDialog({ settings, demo, onChange, onExport, onImport, onDelete }) {
  const rollover = h('select', {
    id: 'set-rollover',
    onChange: (e) => onChange({ rolloverHour: Number(e.target.value) }),
  }, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((hr) => h('option', { value: String(hr), selected: hr === settings.rolloverHour },
    `${String(hr).padStart(2, '0')}:00`)));

  const motion = h('select', {
    id: 'set-motion',
    onChange: (e) => onChange({ reducedMotion: e.target.value }),
  }, [['auto', 'Follow my device'], ['on', 'Reduce motion'], ['off', 'Allow motion']].map(([v, label]) =>
    h('option', { value: v, selected: v === settings.reducedMotion }, label)));

  const soundSel = h('select', {
    id: 'set-sound',
    onChange: (e) => onChange({ sound: e.target.value === 'on' }),
  }, [['on', 'On'], ['off', 'Off']].map(([v, label]) =>
    h('option', { value: v, selected: (v === 'on') === settings.sound }, label)));

  const themeBtns = CONFIG.THEMES.map((t) => {
    const btn = h('button', {
      type: 'button', role: 'radio', class: 'theme-btn', title: t.label,
      'aria-checked': String(t.id === settings.theme),
      onClick: () => {
        onChange({ theme: t.id });
        themeBtns.forEach((b) => b.setAttribute('aria-checked', String(b === btn)));
      },
    }, h('span', { class: 'theme-swatch' }, t.swatch.map((c) => h('span', { style: `background: ${c}` }))),
    h('span', { class: 'theme-name' }, t.label));
    return btn;
  });

  const file = h('input', {
    type: 'file', id: 'set-import', accept: 'application/json,.json',
    onChange: async (e) => {
      const f = e.target.files[0];
      if (f) await onImport(await f.text());
      e.target.value = '';
    },
  });

  const dlg = openModal('Settings',
    demo ? h('p', { class: 'note' }, 'Demo mode: nothing here is saved. Reload to start the demo over.') : null,
    h('div', { class: 'form' },
      h('label', { for: 'set-rollover' }, 'A new day starts at'), rollover,
      h('p', { class: 'note' }, 'Late-night check-ins count for the day before until this hour. Changing it only affects future days.'),
      h('label', { for: 'set-motion' }, 'Motion'), motion,
      h('label', { for: 'set-sound' }, 'Sounds'), soundSel,
      h('fieldset', {}, h('legend', {}, 'Colours'),
        h('div', { class: 'theme-grid', role: 'radiogroup', 'aria-label': 'Colour theme' }, themeBtns)),
      demo ? null : h('fieldset', {},
        h('legend', {}, 'Your garden data'),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onClick: onExport }, 'Export to a file'),
          h('label', { class: 'btn file', for: 'set-import' }, 'Import from a file')),
        file,
        h('p', { class: 'note' }, 'Your garden lives in this browser only. Export a copy now and then to keep it safe.'),
        h('button', { type: 'button', class: 'btn danger', onClick: onDelete }, 'Delete all data')),
      h('div', { class: 'row end' },
        h('button', { type: 'button', class: 'btn primary', onClick: () => dlg.close('ok') }, 'Done'))));
  return dlg;
}
