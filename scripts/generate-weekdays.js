/*
 * Build the weekday packs: js/weekdays.js, 100 boards for each day, Monday first.
 *
 *   node scripts/generate-weekdays.js
 *
 * scripts/weekday-profile.json describes past LinkedIn dailies as measurements
 * only (size, how many numbers and walls, reasoning needed), never the boards.
 * Each day draws original boards shaped like that day's profiles, then keeps
 * the ones that play closest to them. Same seeds, same output.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const { solutions } = require('../js/engine.js');
const { features, TURNS } = require('./grade.js');
const PROFILE = require('./weekday-profile.json');

const PER_DAY = 100;
const POOL = 1500; // boards drawn per day
const SLICES = 10;
const STEPS = 8000; // give up on a layout that takes longer than this to check
const OUT = path.join(__dirname, '..', 'js', 'weekdays.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (list, rng) => list[Math.floor(rng() * list.length)];
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// A random path through every square: start from a snake and keep re-tying its ends.
function randomPath(n, rng) {
  let p = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) p.push(r * n + (r % 2 ? n - 1 - c : c));
  for (let k = 0; k < n * n * 12; k++) {
    if (rng() < 0.5) p.reverse();
    const x = p[0], r = Math.floor(x / n), c = x % n;
    const to = pick([r > 0 && x - n, r < n - 1 && x + n, c > 0 && x - 1, c < n - 1 && x + 1].filter((v) => v !== false), rng);
    const i = p.indexOf(to);
    if (i > 1) p = p.slice(0, i).reverse().concat(p.slice(i));
  }
  return p;
}

const wallKey = (a, b) => Math.min(a, b) + ',' + Math.max(a, b);

function drawPuzzle(p, rng) {
  const n = p.size;
  const route = randomPath(n, rng);
  const flip = (x) => {
    if (!p.mirror) return x;
    const [r, c] = TURNS[p.mirror](Math.floor(x / n), x % n, n - 1);
    return r * n + c;
  };
  // Numbers sit in a mirrored layout, as on nearly every LinkedIn board.
  const spots = new Set([route[0], route[n * n - 1]].flatMap((x) => [x, flip(x)]));
  for (let tries = 0; spots.size < p.numbers && tries < 200; tries++) {
    const x = Math.floor(rng() * n * n);
    if (new Set([...spots, x, flip(x)]).size <= p.numbers) spots.add(x).add(flip(x));
  }
  if (spots.size !== p.numbers) return null;

  const walls = new Map();
  if (p.walls) {
    const used = new Set(route.slice(1).map((x, i) => wallKey(x, route[i])));
    const options = [];
    for (let x = 0; x < n * n; x++) for (const y of [x % n < n - 1 ? x + 1 : -1, x + n]) {
      if (y < 0 || y >= n * n) continue;
      if (!used.has(wallKey(x, y)) && !used.has(wallKey(flip(x), flip(y)))) options.push([x, y]);
    }
    const corners = ([a, b]) => {
      const r = Math.floor(Math.max(a, b) / n), c = Math.max(a, b) % n;
      return Math.abs(a - b) === 1 ? [r * 99 + c, (r + 1) * 99 + c] : [r * 99 + c, r * 99 + c + 1];
    };
    const touched = new Set();
    const cling = p.wallGroups / p.walls; // few groups for many walls means long runs
    for (let tries = 0; walls.size < p.walls && tries < 400; tries++) {
      const near = options.filter((w) => !walls.has(wallKey(...w)) && corners(w).some((k) => touched.has(k)));
      const w = near.length && rng() > cling ? pick(near, rng) : pick(options, rng);
      if (!w) return null;
      const twin = w.map(flip);
      const adds = new Set([wallKey(...w), wallKey(...twin)]);
      if (walls.size + adds.size > p.walls + 1) continue;
      for (const one of [w, twin]) { walls.set(wallKey(...one), one); corners(one).forEach((k) => touched.add(k)); }
    }
    if (Math.abs(walls.size - p.walls) > 1) return null;
  }
  const puzzle = {
    size: n,
    walls: [...walls.values()].map(([a, b]) => [Math.min(a, b), Math.max(a, b)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    path: route,
  };
  const inOrder = (set) => route.filter((x) => set.has(x));

  // If other paths also fit, move a number to a square that rules one of them out,
  // and keep the change when fewer paths remain.
  const fits = (set) => solutions({ ...puzzle, numbers: inOrder(set) }, 24, STEPS);
  let set = spots;
  let found = fits(set);
  const fixed = new Set([route[0], route[n * n - 1]].flatMap((x) => [x, flip(x)]));
  for (let tries = 0; found && found.length > 1 && tries < 60; tries++) {
    const loose = [...set].filter((x) => !fixed.has(x));
    if (!loose.length) return null;
    const rival = pick(found, rng);
    const stops = (p2) => { let k = 0; return new Map(p2.map((x) => [x, set.has(x) ? k++ : k])); };
    const mine = stops(route), theirs = stops(rival);
    const telling = route.filter((x) => !set.has(x) && mine.get(x) !== theirs.get(x));
    const add = telling.length ? pick(telling, rng) : pick(route, rng);
    const drop = pick(loose, rng);
    const trial = new Set(set);
    trial.delete(drop); trial.delete(flip(drop));
    trial.add(add).add(flip(add));
    if (trial.size !== p.numbers) continue;
    const now = fits(trial);
    if (now && now.length <= found.length) { set = trial; found = now; }
  }
  if (!found || found.length !== 1) return null;
  puzzle.numbers = inOrder(set);
  const f = features(puzzle, STEPS);
  return f && { puzzle, f };
}

const KEYS = { numbers: 1.5, walls: 1.5, wallGroups: 0.5, direct: 2, imagined: 2.5, stuck: 1, longest: 1.5, turns: 1, detour: 1 };

// One slice of a day's pool. Slices have their own seeds, so they can run at once.
function drawSlice({ day, slice }) {
  const rng = mulberry32(0x21b9 + day * 7919 + slice * 104729);
  const profiles = PROFILE[day];
  const pool = [];
  for (let i = slice; i < POOL; i += SLICES) {
    let drawn = null;
    for (let tries = 0; !drawn && tries < 60; tries++) drawn = drawPuzzle(profiles[i % profiles.length], rng);
    if (drawn) pool.push(drawn);
  }
  return pool;
}

function chooseDay(day, pool) {
  const rng = mulberry32(0x77 + day);
  const everyone = PROFILE.flat();
  const sd = {};
  for (const k in KEYS) {
    const mean = everyone.reduce((s, p) => s + p[k], 0) / everyone.length;
    sd[k] = Math.sqrt(everyone.reduce((s, p) => s + (p[k] - mean) ** 2, 0) / everyone.length);
  }
  // Deal the day's profiles round and round; each takes its nearest unused board.
  const chosen = [];
  const used = new Set();
  const order = shuffle(PROFILE[day].slice(), rng);
  for (let i = 0; i < PER_DAY; i++) {
    const p = order[i % order.length];
    let best = -1, bestD = Infinity;
    pool.forEach((b, j) => {
      if (used.has(j) || b.f.size !== p.size) return;
      let d = 0;
      for (const k in KEYS) d += KEYS[k] * ((b.f[k] - p[k]) / sd[k]) ** 2;
      if (d < bestD) { bestD = d; best = j; }
    });
    used.add(best);
    chosen.push(pool[best].puzzle);
  }
  return shuffle(chosen, rng);
}

if (!isMainThread) {
  parentPort.postMessage(drawSlice(workerData));
} else {
  const jobs = [];
  for (let slice = 0; slice < SLICES; slice++) for (let day = 6; day >= 0; day--) jobs.push({ day, slice });
  const pools = Array.from({ length: 7 }, () => []);
  let left = jobs.length;
  const run = () => {
    const job = jobs.shift();
    if (!job) return;
    new Worker(__filename, { workerData: job })
      .on('error', (e) => { throw e; })
      .on('message', (pool) => {
        pools[job.day][job.slice] = pool;
        if (--left === 0) {
          const days = pools.map((p, day) => chooseDay(day, p.flat()));
          console.log('chose from ' + pools.map((p) => p.flat().length).join(', '));
          fs.writeFileSync(OUT, '/* Weekday boards, Monday first. Generated by scripts/generate-weekdays.js. Do not edit by hand. */\n' +
            'window.ZIP_WEEKDAYS = [\n' + days.map((d) => '[\n' + d.map((p) => JSON.stringify(p)).join(',\n') + '\n]').join(',\n') + '\n];\n');
        }
        run();
      });
  };
  for (let i = 0; i < Math.max(1, os.cpus().length - 4); i++) run();
}
