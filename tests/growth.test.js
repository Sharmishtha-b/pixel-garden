import test from 'node:test';
import assert from 'node:assert/strict';
import { stageForAge, isFragile, kindOf, STAGE_ORDER } from '../src/core/growth.js';
import { CONFIG } from '../src/core/config.js';

test('kindOf: every species maps to a kind; unknown ones count as flowers', () => {
  assert.equal(kindOf('tulip'), 'flower');
  assert.equal(kindOf('rosebush'), 'shrub');
  assert.equal(kindOf('cherry'), 'tree');
  assert.equal(kindOf('mystery'), 'flower');
  for (const [species, kind] of Object.entries(CONFIG.SPECIES)) assert.ok(CONFIG.KINDS[kind], `${species} -> ${kind}`);
});

test('flowers: stages begin at ages 0, 1, 2, 4 and 8', () => {
  const at = (age) => stageForAge(age, 'flower');
  assert.deepEqual([0, 1, 2, 3, 4, 7, 8, 100].map(at), ['seed', 'sprout', 'bud', 'bud', 'bloom', 'bloom', 'mature', 'mature']);
});

test('shrubs and trees reach each stage later than flowers', () => {
  for (const stage of STAGE_ORDER.slice(1)) {
    assert.ok(CONFIG.KINDS.shrub.ages[stage] > CONFIG.KINDS.flower.ages[stage], `shrub ${stage}`);
    assert.ok(CONFIG.KINDS.tree.ages[stage] > CONFIG.KINDS.shrub.ages[stage], `tree ${stage}`);
  }
  assert.equal(stageForAge(8, 'flower'), 'mature');
  assert.equal(stageForAge(8, 'shrub'), 'bud');
  assert.equal(stageForAge(8, 'tree'), 'sprout');
  assert.equal(stageForAge(21, 'shrub'), 'mature');
  assert.equal(stageForAge(41, 'tree'), 'bloom');
  assert.equal(stageForAge(42, 'tree'), 'mature');
});

test('isFragile: flowers lose anything unbloomed; shrubs and trees only their youngest', () => {
  assert.deepEqual(['seed', 'sprout', 'bud', 'bloom', 'mature'].map((s) => isFragile(s, 'flower')), [true, true, true, false, false]);
  for (const kind of ['shrub', 'tree']) {
    assert.deepEqual(['seed', 'sprout', 'bud', 'bloom', 'mature'].map((s) => isFragile(s, kind)), [true, true, false, false, false]);
  }
});

test('unlock thresholds: flowers from the start, shrubs after 10 seeds, trees after 30', () => {
  assert.deepEqual({ ...CONFIG.UNLOCK_AT }, { flower: 0, shrub: 10, tree: 30 });
});
