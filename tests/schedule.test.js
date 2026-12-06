import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSchedule, isDue, weeklyQuota, describeSchedule } from '../src/core/schedule.js';

test('validateSchedule: accepts the three types', () => {
  assert.deepEqual(validateSchedule({ type: 'daily' }), []);
  assert.deepEqual(validateSchedule({ type: 'weekdays' }), []);
  assert.deepEqual(validateSchedule({ type: 'weekly', n: 3 }), []);
});

test('validateSchedule: rejects bad input', () => {
  assert.notDeepEqual(validateSchedule(null), []);
  assert.notDeepEqual(validateSchedule({ type: 'monthly' }), []);
  assert.notDeepEqual(validateSchedule({ type: 'weekly' }), []);
  assert.notDeepEqual(validateSchedule({ type: 'weekly', n: 0 }), []);
  assert.notDeepEqual(validateSchedule({ type: 'weekly', n: 7 }), []);
  assert.notDeepEqual(validateSchedule({ type: 'weekly', n: 2.5 }), []);
});

test('isDue: daily is always due, weekdays skip the weekend, weekly is never fixed', () => {
  assert.equal(isDue({ type: 'daily' }, '2026-12-05'), true); // Saturday
  assert.equal(isDue({ type: 'weekdays' }, '2026-12-04'), true); // Friday
  assert.equal(isDue({ type: 'weekdays' }, '2026-12-05'), false); // Saturday
  assert.equal(isDue({ type: 'weekdays' }, '2026-12-06'), false); // Sunday
  assert.equal(isDue({ type: 'weekdays' }, '2026-12-07'), true); // Monday
  assert.equal(isDue({ type: 'weekly', n: 3 }, '2026-12-07'), false);
});

test('weeklyQuota and describeSchedule', () => {
  assert.equal(weeklyQuota({ type: 'weekly', n: 3 }), 3);
  assert.equal(weeklyQuota({ type: 'daily' }), null);
  assert.equal(describeSchedule({ type: 'daily' }), 'Every day');
  assert.equal(describeSchedule({ type: 'weekdays' }), 'Weekdays');
  assert.equal(describeSchedule({ type: 'weekly', n: 3 }), '3 times a week');
});
