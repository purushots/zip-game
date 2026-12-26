/* Zip: drawing the line. Puzzle logic is in engine.js, the rest of the page in shell.js. */
(function () {
  'use strict';

  const E = window.ZipEngine;
  const boardEl = document.getElementById('board');
  const SVG = 'http://www.w3.org/2000/svg';
  let near, cells, line, tip, n;
  let drag = null; // the path before this drag began

  const shell = window.Shell({
    id: 'zip',
    name: 'Zip',
    pack: window.ZIP_WEEKDAYS,
    colors: ['#d9481c', '#f2a33a', '#1f5e8c', '#3b1d12'],
    size: (p) => p.size + ' by ' + p.size,
    fresh: (p) => [p.numbers[0]],
    build,
    draw,
    hint,
    share: () => shell.state.puzzle.numbers.length + ' numbers in one line',
  });
  const { state } = shell;

  // ---------- Board ----------

  const at = (i) => [i % n + 0.5, Math.floor(i / n) + 0.5];

  function build() {
    const p = state.puzzle;
    n = p.size;
    near = E.neighbours(p);
    drag = null;
    boardEl.style.setProperty('--n', n);
    boardEl.innerHTML = '';
    cells = [];
    for (let i = 0; i < n * n; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      boardEl.appendChild(cell);
      cells.push(cell);
    }
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + n + ' ' + n);
    svg.setAttribute('class', 'track');
    svg.setAttribute('aria-hidden', 'true');
    const add = (tag, cls) => { const el = document.createElementNS(SVG, tag); el.setAttribute('class', cls); svg.appendChild(el); return el; };
    line = add('polyline', 'line');
    tip = add('circle', 'tip');
    tip.setAttribute('r', 0.3);
    add('path', 'walls').setAttribute('d', p.walls.map(([a, b]) => {
      const c = b % n, r = Math.floor(b / n);
      return b - a === 1 ? `M${c} ${r}v1` : `M${c} ${r}h1`;
    }).join(''));
    boardEl.appendChild(svg);
    p.numbers.forEach((cell, i) => {
      const stop = document.createElement('span');
      stop.className = 'stop';
      stop.textContent = i + 1;
      cells[cell].appendChild(stop);
    });
  }

  function draw() {
    const path = state.play;
    const on = new Set(path);
    cells.forEach((cell, i) => cell.classList.toggle('on', on.has(i)));
    line.setAttribute('points', path.map((i) => at(i).join()).join(' '));
    const [x, y] = at(path[path.length - 1]);
    tip.setAttribute('cx', x);
    tip.setAttribute('cy', y);
    cells.forEach((cell) => cell.classList.remove('hinted'));
    boardEl.setAttribute('aria-label', 'Zip board, ' + path.length + ' of ' + n * n + ' squares filled, ' +
      E.reached(state.puzzle, path) + ' of ' + state.puzzle.numbers.length + ' numbers reached');
  }

  // ---------- Drawing ----------

  // Extends the line to `cell`, or cuts it back if the line already runs through it.
  // Returns false when the way is blocked.
  function step(cell) {
    const path = state.play;
    const seen = path.indexOf(cell);
    if (seen === path.length - 1) return true;
    if (seen !== -1) { state.play = path.slice(0, seen + 1); draw(); return true; }
    if (path[path.length - 1] === state.puzzle.numbers[state.puzzle.numbers.length - 1]) return false;
    const can = E.canStep(state.puzzle, near, path, cell);
    if (!can.ok) {
      if (can.why === 'order') shell.message('Next is ' + (E.reached(state.puzzle, path) + 1) + '.', 'error');
      return false;
    }
    const number = state.puzzle.numbers.indexOf(cell);
    state.play = path.concat(cell);
    shell.message('');
    window.Feel.play(number === -1 ? 'mark' : 'place');
    draw();
    return true;
  }

  // Goes to `cell` one square at a time, so a quick swipe doesn't skip any.
  function moveTo(cell) {
    if (state.play.includes(cell)) return step(cell);
    for (let guard = 0; guard < n * 2; guard++) {
      const head = state.play[state.play.length - 1];
      if (head === cell) return true;
      const dr = Math.floor(cell / n) - Math.floor(head / n), dc = cell % n - head % n;
      const ways = [];
      if (dc) ways.push(head + Math.sign(dc));
      if (dr) ways.push(head + n * Math.sign(dr));
      if (Math.abs(dr) > Math.abs(dc)) ways.reverse();
      if (!ways.some((x) => !state.play.includes(x) && step(x))) return false;
    }
    return false;
  }

  // Turns everything since `before` into one move that Undo takes back.
  function settle(before) {
    const after = state.play;
    if (after.join() === before.join()) return;
    state.play = before;
    if (after.length < before.length) window.Feel.play('erase');
    shell.commit(after);
    if (E.isSolved(state.puzzle, after)) { finish(); return; }
    const p = state.puzzle;
    if (after[after.length - 1] === p.numbers[p.numbers.length - 1]) {
      const left = n * n - after.length;
      shell.message((left === 1 ? '1 square is' : left + ' squares are') + ' still empty. The line has to fill them all.', 'error');
    }
  }

  function finish() {
    const [first, ...rest] = state.play.map((i) => at(i).join(' '));
    const train = document.createElementNS(SVG, 'circle');
    train.setAttribute('class', 'train');
    train.setAttribute('r', 0.16);
    const run = document.createElementNS(SVG, 'animateMotion');
    run.setAttribute('path', 'M' + first + 'L' + rest.join(' '));
    run.setAttribute('dur', '1.6s');
    run.setAttribute('begin', 'indefinite');
    run.setAttribute('fill', 'freeze');
    train.appendChild(run);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      line.parentNode.appendChild(train);
      run.beginElement();
    }
    shell.win();
  }

  function cellAt(e) {
    const b = boardEl.getBoundingClientRect();
    const c = Math.floor((e.clientX - b.left) / b.width * n), r = Math.floor((e.clientY - b.top) / b.height * n);
    return c < 0 || r < 0 || c >= n || r >= n ? -1 : r * n + c;
  }

  boardEl.addEventListener('pointerdown', (e) => {
    if (shell.busy() || e.button) return;
    const cell = cellAt(e);
    if (cell === -1) return;
    drag = { id: e.pointerId, before: state.play };
    boardEl.setPointerCapture(e.pointerId);
    // A press ahead of the line joins up only if it's straight on from the tip.
    const head = state.play[state.play.length - 1];
    if (state.play.includes(cell)) step(cell);
    else if (cell % n === head % n || Math.floor(cell / n) === Math.floor(head / n)) moveTo(cell);
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    for (const m of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const cell = cellAt(m);
      if (cell !== -1) moveTo(cell);
    }
  });
  const drop = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { before } = drag;
    drag = null;
    settle(before);
  };
  boardEl.addEventListener('pointerup', drop);
  boardEl.addEventListener('pointercancel', drop);

  boardEl.addEventListener('keydown', (e) => {
    if (shell.busy() || drag) return;
    const head = state.play[state.play.length - 1];
    const by = { ArrowLeft: head % n > 0 && -1, ArrowRight: head % n < n - 1 && 1, ArrowUp: head >= n && -n, ArrowDown: head < n * n - n && n }[e.key];
    if (e.key === 'Backspace' && state.play.length > 1) { e.preventDefault(); const before = state.play; step(before[before.length - 2]); settle(before); }
    if (by === undefined) return;
    e.preventDefault();
    if (!by) return;
    const to = head + by, before = state.play;
    // An arrow back along the line rubs out one square; it never cuts across.
    if (before.includes(to) && to !== before[before.length - 2]) return;
    step(to);
    settle(before);
  });

  // ---------- Hint ----------

  function hint() {
    const p = state.puzzle;
    const good = E.correctLength(p, state.play);
    const cut = good < state.play.length;
    const next = p.path[good];
    shell.commit(p.path.slice(0, good + 1));
    window.Feel.play('hint');
    if (E.isSolved(p, state.play)) { finish(); return; }
    cells[next].classList.add('hinted');
    shell.message(cut ? 'Went back to where the line was right, then added the next square.' : 'Added the next square.');
  }

  shell.begin();
  window.__zip = { state, moveTo, settle, playDay: shell.playDay }; // for automated tests
})();
