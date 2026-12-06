import test from 'node:test';
import assert from 'node:assert/strict';
import { plotSize, canPlant, inBounds, dist } from '../src/core/plot.js';

const view = (plants = [], weeds = []) => ({ size: { w: 192, h: 128 }, plants, weeds });

test('plotSize: grows at 30, 90 and 180 check-ins', () => {
  assert.deepEqual(plotSize(0), { w: 192, h: 128 });
  assert.deepEqual(plotSize(29), { w: 192, h: 128 });
  assert.deepEqual(plotSize(30), { w: 224, h: 144 });
  assert.deepEqual(plotSize(90), { w: 256, h: 160 });
  assert.deepEqual(plotSize(500), { w: 288, h: 176 });
});

test('inBounds and dist', () => {
  assert.equal(inBounds({ w: 10, h: 10 }, 9, 9), true);
  assert.equal(inBounds({ w: 10, h: 10 }, 10, 9), false);
  assert.equal(dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

test('canPlant: inside the plot and clear of everything', () => {
  assert.equal(canPlant(view(), 50, 50), true);
  assert.equal(canPlant(view(), -1, 50), false);
  assert.equal(canPlant(view(), 192, 50), false);
});

test('canPlant: keeps MIN_SPACING (16) from other plants', () => {
  const v = view([{ id: 'a', x: 50, y: 50 }]);
  assert.equal(canPlant(v, 60, 50), false); // 10 away
  assert.equal(canPlant(v, 66, 50), true); // exactly 16 away
});

test('canPlant: bigger plants need more room (the sum of the two radii)', () => {
  const flower = view([{ id: 'a', x: 50, y: 50, kind: 'flower' }]);
  assert.equal(canPlant(flower, 70, 50, null, 'tree'), false); // 20 away, needs 8 + 18 = 26
  assert.equal(canPlant(flower, 76, 50, null, 'tree'), true);
  assert.equal(canPlant(flower, 66, 50, null, 'shrub'), false); // 16 away, a shrub needs 8 + 12 = 20
  assert.equal(canPlant(flower, 70, 50, null, 'shrub'), true);
});

test('canPlant: a flower beside a tree, and two trees', () => {
  const tree = view([{ id: 't', x: 50, y: 50, kind: 'tree' }]);
  assert.equal(canPlant(tree, 70, 50), false); // flower needs 26
  assert.equal(canPlant(tree, 76, 50), true);
  assert.equal(canPlant(tree, 80, 50, null, 'tree'), false); // two trees need 36
  assert.equal(canPlant(tree, 86, 50, null, 'tree'), true);
});

test('canPlant: big seeds keep further from weeds', () => {
  const weedy = view([], [{ id: 'w', x: 50, y: 50 }]);
  assert.equal(canPlant(weedy, 58, 50), true); // a flower only needs 8
  assert.equal(canPlant(weedy, 58, 50, null, 'tree'), false); // a tree needs 18
  assert.equal(canPlant(weedy, 70, 50, null, 'tree'), true);
});

test('canPlant: moving a seed does not collide with itself', () => {
  const v = view([{ id: 'a', x: 50, y: 50 }]);
  assert.equal(canPlant(v, 52, 50), false);
  assert.equal(canPlant(v, 52, 50, 'a'), true);
});

test('canPlant: stays off weeds (8 pixels)', () => {
  const v = view([], [{ id: 'w', x: 50, y: 50 }]);
  assert.equal(canPlant(v, 55, 50), false);
  assert.equal(canPlant(v, 58, 50), true);
});
