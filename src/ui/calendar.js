// A small month calendar for the side panel. Each day is a cell whose look and behaviour
// come from `cell(day)`, so the same component serves one garden or all of them.

import { h } from './dom.js';
import { weekdayOf } from '../core/time.js';

const pad = (n) => String(n).padStart(2, '0');

/**
 * month: 'YYYY-MM'. today: 'YYYY-MM-DD'. onMonth(step): show the previous (-1) or next (+1) month.
 * cell(day) returns { state, label, color?, onHover?, onLeave?, onPick? }.
 * legend: [[state, text], ...] shown under the grid.
 */
export function renderCalendar({ month, today, cell, onMonth, legend = [] }) {
  const [y, m] = month.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const lead = weekdayOf(`${month}-01`); // weeks run Monday to Sunday
  const title = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const isCurrent = month >= today.slice(0, 7);

  const grid = h('div', { class: 'cal-grid' });
  for (const d of ['M', 'T', 'W', 'T', 'F', 'S', 'S']) grid.append(h('span', { class: 'cal-dow', 'aria-hidden': 'true' }, d));
  for (let i = 0; i < lead; i++) grid.append(h('span', { class: 'cal-pad', 'aria-hidden': 'true' }));
  for (let d = 1; d <= daysInMonth; d++) {
    const day = `${month}-${pad(d)}`;
    const info = cell(day);
    const tag = info.onPick ? 'button' : 'span';
    grid.append(h(tag, {
      type: info.onPick ? 'button' : null,
      class: `cal-day ${info.state}${day === today ? ' today' : ''}`,
      title: info.label,
      'aria-label': info.label,
      style: info.color ? `--dot: ${info.color}` : null,
      onMouseenter: info.onHover,
      onMouseleave: info.onLeave,
      onFocus: info.onHover,
      onBlur: info.onLeave,
      onClick: info.onPick,
    }, String(d)));
  }

  return h('div', { class: 'calendar' },
    h('div', { class: 'cal-head' },
      h('button', { type: 'button', class: 'cal-nav', 'aria-label': 'Previous month', onClick: () => onMonth(-1) }, '‹'),
      h('strong', {}, title),
      h('button', { type: 'button', class: 'cal-nav', 'aria-label': 'Next month', disabled: isCurrent, onClick: () => onMonth(1) }, '›')),
    grid,
    legend.length
      ? h('div', { class: 'cal-legend' }, legend.map(([state, text]) => h('span', {}, h('i', { class: `cal-key ${state}` }), text)))
      : null);
}

/** 'YYYY-MM' shifted by a number of months. */
export function shiftMonth(month, step) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + step, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
