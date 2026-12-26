'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const engine = require('../js/engine.js');

const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'weekdays.js'), 'utf8'))(win);
const PACK = win.ZIP_WEEKDAYS;
const each = (check) => PACK.forEach((day, d) => day.forEach((p, i) => check(p, 'day ' + (d + 1) + ' board ' + (i + 1))));

test('weekdays: 100 different boards for each of the seven days', () => {
  assert.deepEqual(PACK.map((d) => d.length), new Array(7).fill(100));
  assert.equal(new Set(PACK.flat().map((p) => JSON.stringify(p))).size, 700);
});

test('weekdays: every board has exactly one line, and it is the stored one', () => each((p, label) => {
  const found = engine.solutions(p, 2, 1e6);
  assert.equal(found && found.length, 1, label + ': one solution');
  assert.deepEqual(found[0], p.path, label + ': stored solution');
}));
