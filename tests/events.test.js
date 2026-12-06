import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCheckins } from '../src/core/events.js';
import { at, mkCheckin } from './helpers.js';

test('resolveCheckins: sorted by day then time, regardless of input order', () => {
  const a = mkCheckin('h1', '2026-12-03');
  const b = mkCheckin('h1', '2026-12-01');
  const c = mkCheckin('h1', '2026-12-02');
  assert.deepEqual(resolveCheckins([a, b, c]).map((e) => e.day), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(resolveCheckins([c, a, b]).map((e) => e.day), ['2026-12-01', '2026-12-02', '2026-12-03']);
});

test('resolveCheckins: a same-day move changes the position', () => {
  const c = mkCheckin('h1', '2026-12-01', { x: 10, y: 10 });
  const move = { t: 'move', id: 'm1', checkin: c.id, x: 50, y: 60, ts: at('2026-12-01', 18).getTime() };
  const [out] = resolveCheckins([c, move]);
  assert.deepEqual([out.x, out.y], [50, 60]);
});

test('resolveCheckins: a move after the day closed is ignored', () => {
  const c = mkCheckin('h1', '2026-12-01', { x: 10, y: 10 });
  const late = { t: 'move', id: 'm1', checkin: c.id, x: 50, y: 60, ts: at('2026-12-02', 12).getTime() };
  const [out] = resolveCheckins([c, late]);
  assert.deepEqual([out.x, out.y], [10, 10]);
});

test('resolveCheckins: a move just after midnight still counts for the logical day', () => {
  const c = mkCheckin('h1', '2026-12-01', { x: 10, y: 10 });
  const move = { t: 'move', id: 'm1', checkin: c.id, x: 50, y: 60, ts: at('2026-12-02', 1).getTime() };
  const [out] = resolveCheckins([c, move], 4);
  assert.deepEqual([out.x, out.y], [50, 60]);
});

test('resolveCheckins: the latest valid move wins; orphan moves are ignored', () => {
  const c = mkCheckin('h1', '2026-12-01');
  const m1 = { t: 'move', id: 'm1', checkin: c.id, x: 20, y: 20, ts: at('2026-12-01', 13).getTime() };
  const m2 = { t: 'move', id: 'm2', checkin: c.id, x: 30, y: 30, ts: at('2026-12-01', 14).getTime() };
  const orphan = { t: 'move', id: 'm3', checkin: 'nope', x: 1, y: 1, ts: at('2026-12-01', 15).getTime() };
  const [out] = resolveCheckins([m2, orphan, c, m1]);
  assert.deepEqual([out.x, out.y], [30, 30]);
});

test('resolveCheckins: does not mutate its input', () => {
  const c = mkCheckin('h1', '2026-12-01', { x: 10, y: 10 });
  const move = { t: 'move', id: 'm1', checkin: c.id, x: 50, y: 60, ts: at('2026-12-01', 18).getTime() };
  resolveCheckins([c, move]);
  assert.deepEqual([c.x, c.y], [10, 10]);
});
