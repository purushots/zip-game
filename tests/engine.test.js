'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

// 1 . .      a wall between the first two squares of the middle row
// .|. .
// . . 2
const P = { size: 3, numbers: [0, 8], walls: [[3, 4]], path: [0, 3, 6, 7, 4, 1, 2, 5, 8] };
const near = E.neighbours(P);

test('walls separate neighbours', () => {
  assert.deepEqual(near[3].sort(), [0, 6]);
  assert.equal(E.canStep(P, near, [0, 3], 4).why, 'wall');
});

test('the line only moves to free, touching squares', () => {
  assert.equal(E.canStep(P, near, [0], 4).why, 'far');
  assert.equal(E.canStep(P, near, [0, 1], 0).why, 'used');
  assert.equal(E.canStep(P, near, [0], 1).ok, true);
});

test('squares at opposite ends of neighbouring rows do not touch', () => {
  assert.equal(E.canStep(P, near, [0, 1, 2], 3).why, 'far');
});

test('numbers must come in order', () => {
  const q = { ...P, numbers: [0, 2, 1, 8], walls: [] };
  assert.equal(E.canStep(q, E.neighbours(q), [0], 1).why, 'order');
});

test('solver finds every line', () => {
  assert.equal(E.solutions({ ...P, walls: [] }, 9, 1e5).length, 2);
  assert.deepEqual(E.solutions(P, 9, 1e5), [P.path]);
});

test('solved only when full and on the last number', () => {
  assert.equal(E.isSolved(P, P.path), true);
  assert.equal(E.isSolved(P, [0, 1, 2, 5, 8]), false);
  assert.equal(E.correctLength(P, [0, 3, 6, 7, 8]), 4);
});
