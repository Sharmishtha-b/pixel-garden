import test from 'node:test';
import assert from 'node:assert/strict';
import { hash32, mulberry32, rngFor } from '../src/core/rng.js';

test('hash32: same input, same output (golden values, never change these)', () => {
  assert.equal(hash32('pixel-garden'), 2469256077);
  assert.equal(hash32(1, 'weed', '2026-12-05'), 1462716502);
});

test('hash32: different inputs give different hashes', () => {
  assert.notEqual(hash32('a'), hash32('b'));
  assert.notEqual(hash32(1, 2), hash32(2, 1));
});

test('hash32: always an unsigned 32-bit integer', () => {
  for (const input of ['', 'x', 'a much longer string with spaces', 0, -1, 2 ** 40]) {
    const h = hash32(input);
    assert.ok(Number.isInteger(h) && h >= 0 && h < 2 ** 32, `bad hash for ${input}`);
  }
});

test('mulberry32: deterministic sequence (golden values)', () => {
  const r = mulberry32(42);
  assert.equal(r(), 0.6011037519201636);
  assert.equal(r(), 0.44829055899754167);
  assert.equal(r(), 0.8524657934904099);
});

test('mulberry32: values stay in [0, 1)', () => {
  const r = mulberry32(7);
  for (let i = 0; i < 10000; i++) {
    const v = r();
    assert.ok(v >= 0 && v < 1);
  }
});

test('rngFor: same parts replay the same sequence, different parts do not', () => {
  const a = rngFor(1, 'weed', '2026-12-05');
  const b = rngFor(1, 'weed', '2026-12-05');
  const c = rngFor(1, 'weed', '2026-12-06');
  const seqA = [a(), a(), a()];
  assert.deepEqual([b(), b(), b()], seqA);
  assert.notDeepEqual([c(), c(), c()], seqA);
});
