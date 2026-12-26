/* Everything around the board that Sumbreak, Wend and Zip share: timer, saving,
 * undo, sheets, weekday choice and the win panel. The same file ships in all
 * three repos. Each game's app.js supplies the board itself. */
(function () {
  'use strict';

  // game: {
  //   id, name, pack, colors, size(puzzle),
  //   fresh(puzzle)  -> the starting play state (plain JSON),
  //   build()        -> set up the board for state.puzzle,
  //   draw()         -> show state.play,
  //   hint(), share() -> text under the first line, and optional finish() animation.
  // }
  window.Shell = function (game) {
    const $ = (id) => document.getElementById(id);
    const boardEl = $('board');
    const messageEl = $('message');
    const sheets = { rules: $('rulesOverlay'), days: $('levelsOverlay'), fresh: $('newOverlay') };
    const KEY = { state: game.id + '.state.v1', days: game.id + '.weekdays', solves: game.id + '.solves', seen: game.id + '.seenRules' };
    const WIN_DELAY_MS = 700; // let the flourish play before the panel

    const state = { puzzle: null, play: null, undo: [], elapsed: 0, day: 0, index: 0, won: false };
    let timerId = null;
    let round = 0; // tells a late win panel that a new board has started

    const store = {
      get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } },
      set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or off: play on */ } },
      drop(key) { try { localStorage.removeItem(key); } catch (e) { /* ignore */ } },
    };

    // ---------- Timer ----------

    const clock = () => Math.floor(state.elapsed / 60) + ':' + String(state.elapsed % 60).padStart(2, '0');
    const sheetOpen = () => Object.values(sheets).some((s) => !s.hidden);

    function startTimer() {
      if (timerId !== null || state.won || document.hidden || sheetOpen()) return;
      timerId = setInterval(() => {
        state.elapsed++;
        $('timer').textContent = clock();
        save();
      }, 1000);
    }
    function stopTimer() { clearInterval(timerId); timerId = null; }

    document.addEventListener('visibilitychange', () => (document.hidden ? stopTimer() : startTimer()));

    // ---------- Play ----------

    const save = () => store.set(KEY.state, {
      puzzle: state.puzzle, play: state.play, undo: state.undo, elapsed: state.elapsed, day: state.day, index: state.index,
    });

    function message(text, kind) {
      messageEl.textContent = text || '';
      messageEl.className = 'message' + (kind ? ' ' + kind : '');
    }

    function refresh() {
      $('undoBtn').disabled = !state.undo.length || state.won;
      game.draw();
    }

    // Make a move that Undo can take back.
    function commit(play) {
      state.undo.push(state.play);
      state.play = play;
      refresh();
      save();
    }

    function undo() {
      if (state.won || !state.undo.length) return;
      state.play = state.undo.pop();
      message('');
      refresh();
      window.Feel.play('erase');
      save();
    }

    const touched = () => JSON.stringify(state.play) !== JSON.stringify(game.fresh(state.puzzle));

    function clear() {
      if (state.won || !touched()) return;
      commit(game.fresh(state.puzzle));
      message('');
      window.Feel.play('erase');
    }

    function win() {
      state.won = true;
      stopTimer();
      $('undoBtn').disabled = $('hintBtn').disabled = true;
      const solves = (Number(store.get(KEY.solves)) || 0) + 1;
      store.set(KEY.solves, solves);
      store.drop(KEY.state);
      days.markSolved(state.day, state.index);
      $('winTitle').textContent = days.label(state.day, state.index) + ' solved';
      $('winSub').textContent = 'In ' + clock() + ', ' + (solves === 1 ? 'your first solve' : solves + ' solved so far');
      message('');
      const mine = round;
      setTimeout(() => {
        if (mine !== round) return;
        boardEl.classList.add('won');
        window.Feel.celebrate(boardEl, game.colors);
        $('tools').hidden = true;
        $('winPanel').hidden = false;
        $('newPuzzleBtn').focus();
      }, WIN_DELAY_MS);
    }

    function share() {
      const text = game.name + ', ' + days.label(state.day, state.index) + ', solved in ' + clock() + '\n' + game.share();
      if (navigator.share) { navigator.share({ text }).catch(() => {}); return; }
      navigator.clipboard?.writeText(text).then(() => {
        $('shareBtn').textContent = 'Copied';
        setTimeout(() => { $('shareBtn').textContent = 'Share'; }, 1400);
      }).catch(() => {});
    }

    // ---------- Starting boards ----------

    function start(saved) {
      stopTimer();
      round++;
      Object.assign(state, { undo: [], elapsed: 0, won: false }, saved);
      if (!state.play) state.play = game.fresh(state.puzzle);
      Object.values(sheets).forEach((s) => { s.hidden = true; });
      $('winPanel').hidden = true;
      $('tools').hidden = false;
      $('hintBtn').disabled = false;
      boardEl.classList.remove('won');
      $('puzzleNo').textContent = days.label(state.day, state.index);
      $('newPuzzleBtn').textContent = 'Next ' + days.NAMES[state.day];
      $('boardSize').textContent = game.size(state.puzzle);
      $('timer').textContent = clock();
      message('');
      game.build();
      refresh();
      save();
      startTimer();
    }

    const playDay = (day, index) => start({ puzzle: game.pack[day][index], play: null, day, index });
    const next = () => playDay(state.day, days.next(state.day, state.index));

    const days = window.Days({
      pack: game.pack,
      key: KEY.days,
      current: () => ({ day: state.day, index: state.index }),
      play: playDay,
    });

    // ---------- Sheets ----------

    function open(name, focus) {
      sheets[name].hidden = false;
      stopTimer();
      focus.focus({ preventScroll: true });
    }
    function close(name, focus) {
      sheets[name].hidden = true;
      if (name === 'rules') store.set(KEY.seen, 1);
      startTimer();
      if (focus) focus.focus();
    }
    const openRules = () => open('rules', sheets.rules.firstElementChild);
    const closers = {
      rules: () => close('rules'),
      days: () => close('days', $('dayBtn')),
      fresh: () => close('fresh', $('newBtn')),
    };
    for (const name in sheets) sheets[name].addEventListener('click', (e) => { if (e.target === sheets[name]) closers[name](); });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const name = Object.keys(sheets).find((k) => !sheets[k].hidden);
      if (name) closers[name]();
    });

    $('howBtn').addEventListener('click', openRules);
    $('rulesCloseBtn').addEventListener('click', closers.rules);
    $('dayBtn').addEventListener('click', () => { open('days', $('levelsCloseBtn')); days.show(state.day); });
    $('levelsCloseBtn').addEventListener('click', closers.days);
    $('newBtn').addEventListener('click', () => (touched() ? open('fresh', $('newCancelBtn')) : next()));
    $('newConfirmBtn').addEventListener('click', next);
    $('newCancelBtn').addEventListener('click', closers.fresh);
    $('undoBtn').addEventListener('click', undo);
    $('hintBtn').addEventListener('click', () => { if (!state.won) game.hint(); });
    $('clearBtn').addEventListener('click', clear);
    $('newPuzzleBtn').addEventListener('click', next);
    $('shareBtn').addEventListener('click', share);
    boardEl.addEventListener('contextmenu', (e) => e.preventDefault());

    return {
      state, commit, message, win, undo, clear, playDay,
      busy: () => state.won || sheetOpen(),
      save,
      // Pick up a board that's under way; otherwise open today's weekday.
      begin() {
        const saved = store.get(KEY.state);
        if (saved && saved.puzzle && saved.play && saved.undo.length) start(saved);
        else playDay(days.today(), days.next(days.today(), -1));
        if (!store.get(KEY.seen)) openRules();
      },
    };
  };
})();
