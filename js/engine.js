/* Zip puzzle logic: one path from 1 to the highest number, in order, through
 * every square. Works in the browser (window.ZipEngine) and in Node.
 *
 * A puzzle is { size, numbers: [cell of 1, cell of 2, ...], walls: [[a, b], ...], path }.
 * Cells are numbered left to right, top to bottom. `path` is the solution. */
(function () {
  'use strict';

  function neighbours(puzzle) {
    const n = puzzle.size;
    const blocked = new Set(puzzle.walls.map(([a, b]) => Math.min(a, b) * 1000 + Math.max(a, b)));
    const open = (a, b) => !blocked.has(Math.min(a, b) * 1000 + Math.max(a, b));
    const out = [];
    for (let i = 0; i < n * n; i++) {
      const c = i % n;
      const list = [];
      if (i >= n && open(i, i - n)) list.push(i - n);
      if (c < n - 1 && open(i, i + 1)) list.push(i + 1);
      if (i < n * n - n && open(i, i + n)) list.push(i + n);
      if (c > 0 && open(i, i - 1)) list.push(i - 1);
      out.push(list);
    }
    return out;
  }

  // Finds up to `limit` solutions. Returns null if it needs more than `cap` steps.
  function solutions(puzzle, limit, cap) {
    const near = neighbours(puzzle);
    const total = near.length;
    const last = puzzle.numbers.length - 1;
    const end = puzzle.numbers[last];
    const label = new Int8Array(total).fill(-1);
    puzzle.numbers.forEach((cell, i) => { label[cell] = i; });
    const used = new Uint8Array(total);
    const seen = new Uint8Array(total);
    const stack = new Int16Array(total);
    const path = [puzzle.numbers[0]];
    const found = [];
    let steps = 0;
    used[path[0]] = 1;

    // Every empty square must be reachable and still have a way in and a way out.
    function alive(head) {
      seen.fill(0);
      let top = 0, count = 0;
      stack[top++] = head;
      seen[head] = 1;
      while (top) {
        const x = stack[--top];
        for (const y of near[x]) {
          if (used[y] || seen[y]) continue;
          seen[y] = 1;
          count++;
          stack[top++] = y;
        }
      }
      if (count !== total - path.length) return false;
      for (let x = 0; x < total; x++) {
        if (used[x]) continue;
        let ways = 0;
        for (const y of near[x]) if (!used[y] || y === head) ways++;
        if (ways < (x === end ? 1 : 2)) return false;
      }
      return true;
    }

    function go(head, next) {
      if (path.length === total) { found.push(path.slice()); return found.length >= limit; }
      if (++steps > cap) return true;
      if (!alive(head)) return false;
      for (const y of near[head]) {
        if (used[y] || (label[y] !== -1 && label[y] !== next)) continue;
        if (y === end && path.length !== total - 1) continue;
        used[y] = 1;
        path.push(y);
        const stop = go(y, label[y] === next ? next + 1 : next);
        path.pop();
        used[y] = 0;
        if (stop) return true;
      }
      return false;
    }
    go(path[0], 1);
    return steps > cap ? null : found;
  }

  // Can the path move from its last square to `cell`?
  function canStep(puzzle, near, path, cell) {
    const head = path[path.length - 1];
    if (path.includes(cell)) return { ok: false, why: 'used' };
    if (!near[head].includes(cell)) {
      const n = puzzle.size;
      const touching = Math.abs(head - cell) === n || (Math.abs(head - cell) === 1 && Math.floor(head / n) === Math.floor(cell / n));
      return { ok: false, why: touching ? 'wall' : 'far' };
    }
    const label = puzzle.numbers.indexOf(cell);
    if (label !== -1 && label !== reached(puzzle, path)) return { ok: false, why: 'order' };
    return { ok: true };
  }

  // How many numbers the path has collected.
  const reached = (puzzle, path) => puzzle.numbers.filter((cell) => path.includes(cell)).length;

  const isSolved = (puzzle, path) => path.length === puzzle.size * puzzle.size &&
    path[path.length - 1] === puzzle.numbers[puzzle.numbers.length - 1];

  // Number of squares at the start of `path` that match the solution.
  function correctLength(puzzle, path) {
    let k = 0;
    while (k < path.length && path[k] === puzzle.path[k]) k++;
    return k;
  }

  const api = { neighbours, solutions, canStep, reached, isSolved, correctLength };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.ZipEngine = api;
})();
