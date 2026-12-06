import test from 'node:test';
import assert from 'node:assert/strict';
import {
  logicalDay, addDays, dayDiff, weekdayOf, weekStart, eachDay, isClosed, isDayString, hourOf,
} from '../src/core/time.js';
import { at } from './helpers.js';

test('logicalDay: before the rollover hour still belongs to the previous day', () => {
  assert.equal(logicalDay(at('2026-12-05', 3, 59), 4), '2026-12-04');
  assert.equal(logicalDay(at('2026-12-05', 4, 0), 4), '2026-12-05');
  assert.equal(logicalDay(at('2026-12-05', 23, 59), 4), '2026-12-05');
  assert.equal(logicalDay(at('2026-12-06', 0, 30), 4), '2026-12-05');
});

test('logicalDay: rollover 0 is plain calendar days', () => {
  assert.equal(logicalDay(at('2026-12-05', 0, 0), 0), '2026-12-05');
  assert.equal(logicalDay(at('2026-12-05', 23, 59), 0), '2026-12-05');
});

test('logicalDay: crosses month and year boundaries', () => {
  assert.equal(logicalDay(at('2027-01-01', 3, 0), 4), '2026-12-31');
  assert.equal(logicalDay(at('2026-03-01', 2, 0), 4), '2026-02-28');
});

test('logicalDay: accepts epoch milliseconds as well as Dates', () => {
  const d = at('2026-12-05', 12);
  assert.equal(logicalDay(d.getTime(), 4), logicalDay(d, 4));
});

test('addDays: month, year and leap-year edges', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-12-05', -5), '2026-11-30');
  assert.equal(addDays('2026-12-05', 0), '2026-12-05');
});

test('dayDiff: whole days, signed', () => {
  assert.equal(dayDiff('2026-12-05', '2026-12-31'), 26);
  assert.equal(dayDiff('2026-12-31', '2026-12-05'), -26);
  assert.equal(dayDiff('2026-12-05', '2026-12-05'), 0);
  assert.equal(dayDiff('2026-02-28', '2026-03-01'), 1);
});

test('weekdayOf and weekStart: weeks run Monday to Sunday', () => {
  assert.equal(weekdayOf('2026-12-05'), 5); // Saturday
  assert.equal(weekdayOf('2026-12-07'), 0); // Monday
  assert.equal(weekdayOf('2026-12-06'), 6); // Sunday
  assert.equal(weekStart('2026-12-05'), '2026-11-30');
  assert.equal(weekStart('2026-12-06'), '2026-11-30');
  assert.equal(weekStart('2026-12-07'), '2026-12-07');
});

test('eachDay: inclusive range, empty when reversed', () => {
  assert.deepEqual([...eachDay('2026-12-29', '2027-01-02')], [
    '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02',
  ]);
  assert.deepEqual([...eachDay('2026-12-05', '2026-12-05')], ['2026-12-05']);
  assert.deepEqual([...eachDay('2026-12-06', '2026-12-05')], []);
});

test('isClosed: a day closes when the logical day moves past it', () => {
  assert.equal(isClosed('2026-12-05', at('2026-12-05', 12), 4), false);
  assert.equal(isClosed('2026-12-05', at('2026-12-06', 3, 59), 4), false);
  assert.equal(isClosed('2026-12-05', at('2026-12-06', 4, 0), 4), true);
});

test('isDayString: rejects impossible dates', () => {
  assert.equal(isDayString('2026-12-05'), true);
  assert.equal(isDayString('2026-02-30'), false);
  assert.equal(isDayString('2026-13-01'), false);
  assert.equal(isDayString('12/05/2026'), false);
  assert.equal(isDayString(null), false);
});

test('hourOf: local wall-clock hour', () => {
  assert.equal(hourOf(at('2026-12-05', 21, 30).getTime()), 21);
});
