/* Measures how a Zip board plays, for matching boards to past dailies.
 *
 * It solves the board the way a careful person does: every square needs a way
 * in and a way out, loops are not allowed, and numbers must join up in order.
 * Where those run out, it imagines one line, sees that it breaks, and rules it out. */
'use strict';

const { neighbours, solutions } = require('../js/engine.js');

function reason(puzzle) {
  const near = neighbours(puzzle);
  const total = near.length;
  const ends = new Set([puzzle.numbers[0], puzzle.numbers[puzzle.numbers.length - 1]]);
  const label = new Map(puzzle.numbers.map((c, i) => [c, i]));
  const edges = [];
  const at = near.map(() => []);
  near.forEach((list, a) => list.forEach((b) => { if (a < b) { at[a].push(edges.length); at[b].push(edges.length); edges.push([a, b]); } }));
  const other = (e, x) => (edges[e][0] === x ? edges[e][1] : edges[e][0]);

  // Follow the drawn line out of `x`, away from edge `from`; returns the numbers met and the far end.
  function walk(st, x, from) {
    const nums = label.has(x) ? [label.get(x)] : [];
    let len = 1;
    for (;;) {
      const e = at[x].find((k) => k !== from && st[k] === 1);
      if (e === undefined) return { end: x, nums, len };
      x = other(e, x); from = e; len++;
      if (label.has(x)) nums.push(label.get(x));
      if (len > total) return { end: x, nums, len };
    }
  }
  function lineOk(nums) {
    if (nums.length < 2) return true;
    const d = nums[1] - nums[0];
    return Math.abs(d) === 1 && nums.every((v, i) => i === 0 || v - nums[i - 1] === d);
  }
  // Would drawing edge e close a loop or join numbers out of order?
  function joins(st, e) {
    const [a, b] = edges[e];
    const left = walk(st, a, -1), right = walk(st, b, -1);
    if (left.end === b) return false;
    return lineOk(left.nums.slice().reverse().concat(right.nums));
  }

  // Returns false on a contradiction.
  function settle(st, queue) {
    while (queue.length) {
      const x = queue.pop();
      const want = ends.has(x) ? 1 : 2;
      const on = at[x].filter((e) => st[e] === 1);
      const free = at[x].filter((e) => st[e] === 0);
      if (on.length > want || on.length + free.length < want) return false;
      if (!free.length) continue;
      if (on.length === want) {
        for (const e of free) { st[e] = -1; queue.push(other(e, x)); }
      } else if (on.length + free.length === want) {
        for (const e of free) {
          if (!joins(st, e)) return false;
          st[e] = 1;
          queue.push(other(e, x), x);
          const [a, b] = edges[e];
          queue.push(walk(st, a, e).end, walk(st, b, e).end);
        }
      } else {
        for (const e of free) if (!joins(st, e)) { st[e] = -1; queue.push(other(e, x), x); }
      }
    }
    return true;
  }

  const st = new Int8Array(edges.length);
  const all = () => near.map((_, i) => i);
  if (!settle(st, all())) return null;
  const done = () => st.reduce((s, v) => s + (v === 1 ? 1 : 0), 0) / (total - 1);
  const direct = done();
  let imagined = 0;
  while (st.includes(0)) {
    // Take the impossible line that breaks soonest, as a person would spot it first.
    let best = null;
    for (let e = 0; e < edges.length; e++) {
      if (st[e]) continue;
      for (const v of [1, -1]) {
        if (v === 1 && !joins(st, e)) { best = { e, v, cost: 0 }; break; }
        const t = st.slice();
        t[e] = v;
        const [a, b] = edges[e];
        const ok = settle(t, [a, b, walk(t, a, -1).end, walk(t, b, -1).end]);
        if (ok) continue;
        const cost = t.reduce((s, x, i) => s + (x !== st[i] ? 1 : 0), 0);
        if (!best || cost < best.cost) best = { e, v, cost };
      }
    }
    if (!best) return { direct, imagined, stuck: 1 - done() };
    st[best.e] = -best.v;
    imagined++;
    const [a, b] = edges[best.e];
    if (!settle(st, [a, b, walk(st, a, -1).end, walk(st, b, -1).end])) return null;
  }
  return { direct, imagined, stuck: 0 };
}

const TURNS = {
  half: (r, c, m) => [m - r, m - c],
  sides: (r, c, m) => [r, m - c],
  topDown: (r, c, m) => [m - r, c],
  diagonal: (r, c) => [c, r],
  quarter: (r, c, m) => [c, m - r],
};

// Groups of walls that touch each other.
function wallGroups(puzzle) {
  const n = puzzle.size;
  const ends = puzzle.walls.map(([a, b]) => {
    const r = Math.floor(Math.max(a, b) / n), c = Math.max(a, b) % n;
    return Math.abs(a - b) === 1 ? [r * 99 + c, (r + 1) * 99 + c] : [r * 99 + c, r * 99 + c + 1];
  });
  const group = ends.map((_, i) => i);
  const root = (i) => (group[i] === i ? i : (group[i] = root(group[i])));
  ends.forEach((x, i) => ends.forEach((y, j) => { if (j < i && x.some((p) => y.includes(p))) group[root(i)] = root(j); }));
  return new Set(group.map((_, i) => root(i))).size;
}

// null if the board has no single solution.
function features(puzzle, cap = 400000) {
  const found = solutions(puzzle, 2, cap);
  if (!found || found.length !== 1) return null;
  const path = found[0];
  const logic = reason(puzzle);
  if (!logic) return null;
  const n = puzzle.size;
  const stops = puzzle.numbers.map((c) => path.indexOf(c));
  const gaps = stops.slice(1).map((s, i) => s - stops[i]);
  let turns = 0, detour = 0;
  for (let i = 2; i < path.length; i++) if (path[i] - path[i - 1] !== path[i - 1] - path[i - 2]) turns++;
  puzzle.numbers.slice(1).forEach((b, i) => {
    const a = puzzle.numbers[i];
    detour += gaps[i] - Math.abs(Math.floor(a / n) - Math.floor(b / n)) - Math.abs(a % n - b % n);
  });
  return {
    size: n,
    numbers: puzzle.numbers.length,
    walls: puzzle.walls.length,
    wallGroups: wallGroups(puzzle),
    direct: +logic.direct.toFixed(3),
    imagined: logic.imagined,
    stuck: +logic.stuck.toFixed(3),
    longest: Math.max(...gaps),
    turns: +(turns / path.length).toFixed(3),
    detour: +(detour / path.length).toFixed(3),
  };
}

module.exports = { features, TURNS };
