(function () {
  'use strict';

  const E = ENGINE();
  const { N, KNIGHTS, DRAGON, WIN_SCORE, fmt, moveLabel, rowOf, colOf, isPath } = E;
  const SIDE = { 1: 'Knights', 2: 'Dragon' };
  // Dragon head silhouette in a 48x48 box; the two holes are the eye and the nostril.
  const DRAGON_PATH = 'M6 45L7 37L1.5 34L9 31.5L5 26L12.5 25L13.5 20L2 9L19 14.5L14 3L25 12C30 12 36 13.5 40 15.5L45.5 18.5'
    + 'L46 21.5L33 23L43.5 26.5L41.5 29C36 30 31 30 27 30C23 33 20.5 39 19.5 45ZM28 18.2L34.5 15L33.2 18.6ZM42.3 18.6a.9.9 0 1 0 .01 0Z';
  const ICON = {
    1: '<span class="glyph">♞</span>',
    2: `<svg class="glyph" viewBox="0 0 48 48" aria-hidden="true"><path fill-rule="evenodd" d="${DRAGON_PATH}"/></svg>`,
  };
  const SHIELD_OUTER = 'M4 4H52V26C52 44 41 55 28 61C15 55 4 44 4 26Z';
  const SHIELD_INNER = 'M9.5 9.5H46.5V26C46.5 40.5 38 49.5 28 55C18 49.5 9.5 40.5 9.5 26Z';
  const SHIELD = {
    1: `<svg viewBox="0 0 56 64" aria-hidden="true"><path d="${SHIELD_OUTER}" fill="#2f4a7a" stroke="#e0c27a" stroke-width="3"/>`
      + `<path d="${SHIELD_INNER}" fill="none" stroke="#1b2c4d" stroke-width="1.3"/>`
      + '<text x="28" y="42" text-anchor="middle" font-size="31" fill="#efe7d4" font-family="DejaVu Sans, Segoe UI Symbol, serif">♞</text></svg>',
    2: `<svg viewBox="0 0 56 64" aria-hidden="true"><path d="${SHIELD_OUTER}" fill="#8e2a1c" stroke="#e0c27a" stroke-width="3"/>`
      + `<path d="${SHIELD_INNER}" fill="none" stroke="#4e130b" stroke-width="1.3"/>`
      + `<g transform="translate(9 11) scale(0.8)"><path fill-rule="evenodd" fill="#e8c46a" d="${DRAGON_PATH}"/></g></svg>`,
  };
  const ALGO_NAMES = { minimax: 'Minimax', alphabeta: 'Alpha-Beta', ordered: 'AB + ordering' };
  const BAR_COLORS = { minimax: '#a8977a', alphabeta: '#2f4a7a', ordered: '#3d6b3a' };

  const LEVELS = [
    { name: 'Village Apprentice', icon: 'I', depth: 1, evalName: 'E1', oracle: Infinity,
      blurb: 'Knows the rules, little else. Perfect for learning.' },
    { name: 'Court Wizard', icon: 'II', depth: 3, evalName: 'E2', oracle: 5,
      blurb: 'Thinks three moves ahead and hunts for open squares.' },
    { name: 'Grand Sorcerer', icon: 'III', depth: 5, evalName: 'E3', oracle: 3,
      blurb: 'Sees five moves ahead and knows every escape route.' },
    { name: 'Ancient Archmage', icon: 'IV', depth: 7, evalName: 'E3', oracle: 1,
      blurb: 'Seven moves deep. Few have ever beaten it.' },
  ];

  const QUALITY = {
    best: { mark: '!', label: 'best move', color: '#2e8b57' },
    good: { mark: '✓', label: 'good move', color: '#8aa83c' },
    dubious: { mark: '?!', label: 'risky move', color: '#e0a526' },
    blunder: { mark: '??', label: 'blunder', color: '#b3311f' },
  };

  // Board geometry in canvas units (the canvas is scaled to fit the page).
  const CELL = 64, BX = 26, BY = 92;
  const BW = N * CELL;
  const CW = BX * 2 + BW, CH = BY + BW + 58;
  const COL = {
    forest: ['#6d8a5a', '#67845a'], tree: '#3f5e36', treeLight: '#55784a', trunk: '#4a3420',
    path: ['#dcc9a0', '#d6c296'], stone: '#b4ab98', stoneDark: '#8c8270', cave: '#3a2a22',
    wood: '#3b2a1c', gold: '#f0c75a', magic: '#1f3d78', ink: '#2b2118', paper: '#f4ecd9', label: '#e6d3a8',
    red: '#8e2a1c',
  };
  const DRAGON_SHAPE = typeof Path2D === 'function' ? new Path2D(DRAGON_PATH) : null;
  const FONT = '"IM Fell English SC", "IM Fell English", Georgia, serif';

  const $ = id => document.getElementById(id);
  const canvas = $('board');
  const ctx = canvas.getContext('2d');

  // ------------------------------------------------------------------ storage
  const load = (key, fallback) => {
    try { return Object.assign({}, fallback, JSON.parse(localStorage.getItem(key)) || {}); } catch (e) { return fallback; }
  };
  const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ } };
  const settings = load('kvd2-settings', { side: KNIGHTS, level: 1, algo: 'ordered', strength: true, warn: true, sound: true });
  const progress = load('kvd2-progress', { cleared: { 1: [0, 0, 0, 0], 2: [0, 0, 0, 0] }, wins: 0, losses: 0 });
  const saveSettings = () => store('kvd2-settings', settings);

  // ------------------------------------------------------------------ AI worker
  let worker = null;
  const callbacks = new Map();
  let reqId = 0;

  function makeWorker() {
    try {
      const src = `(${ENGINE.toString()})();`;
      const w = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
      w.onmessage = e => deliver(e.data);
      return w;
    } catch (e) {
      return null; // fall back to computing on the page
    }
  }

  function deliver(msg) {
    const cb = msg && callbacks.get(msg.id);
    if (!cb) return;
    callbacks.delete(msg.id);
    cb(msg);
  }

  function ask(msg, s, cb) {
    const id = ++reqId;
    Object.assign(msg, { id, knights: s.knights, dragon: s.dragon, toMove: s.toMove, last: s.last });
    callbacks.set(id, cb);
    if (worker) worker.postMessage(msg);
    else setTimeout(() => deliver(E.handle(msg)), 20);
  }

  function resetWorker() {
    if (worker && callbacks.size) {
      worker.terminate();
      worker = makeWorker();
    }
    callbacks.clear();
  }

  // ------------------------------------------------------------------ sound
  let audio = null;
  function sfx(kind) {
    if (!settings.sound) return;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const t = audio.currentTime;
    const tone = (freq, start, dur, type, vol, slideTo) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t + start);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + start + dur);
      g.gain.setValueAtTime(0.0001, t + start);
      g.gain.exponentialRampToValueAtTime(vol, t + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + start + dur);
      o.connect(g).connect(audio.destination);
      o.start(t + start);
      o.stop(t + start + dur + 0.05);
    };
    if (kind === 'step') tone(190, 0, 0.14, 'triangle', 0.22, 110);
    else if (kind === 'whoosh') tone(320, 0, 0.32, 'sawtooth', 0.05, 80);
    else if (kind === 'select') tone(660, 0, 0.08, 'sine', 0.07);
    else if (kind === 'warn') { tone(440, 0, 0.15, 'square', 0.06); tone(311, 0.17, 0.22, 'square', 0.06); }
    else if (kind === 'magic') [880, 1109, 1319, 1760].forEach((f, i) => tone(f, i * 0.07, 0.3, 'sine', 0.06));
    else if (kind === 'win') [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, 0.45, 'triangle', 0.12));
    else if (kind === 'lose') [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.17, 0.5, 'sawtooth', 0.05));
  }

  // ------------------------------------------------------------------ game state
  const game = { token: 0, mode: 'human', state: E.startState(), history: [], log: [], chances: [] };
  const analyses = new Map();
  let screen = 'menu';
  let hoverSq = null;

  const keyOf = s => `${s.knights.join(',')}|${s.dragon}|${s.toMove}`;
  const sameMove = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const level = () => LEVELS[game.level];
  const isHumanGame = () => game.mode === 'human';
  const aiTurn = () => !isHumanGame() || game.state.toMove !== game.side;
  const canHumanMove = () => screen === 'game' && isHumanGame() && !game.over && !game.anim && !game.thinking
    && game.state.toMove === game.side;
  const currentAnalysis = () => analyses.get(keyOf(game.state));

  function newGame(mode, restore) {
    resetWorker();
    analyses.clear();
    Object.assign(game, {
      token: game.token + 1, mode, side: settings.side, level: settings.level,
      state: E.startState(), anim: null, thinking: false, over: false, paused: false, lastAI: null,
      hint: null, selected: null, confirm: null, oracleLeft: LEVELS[settings.level].oracle,
      stats: { oracle: 0, blunders: 0, best: 0 }, log: [], chances: [], message: null,
      nextAIAt: performance.now() + 800,
    });
    game.history = [game.state];
    if (restore) {
      game.history = restore.history.map(([k, d, t, l]) => E.makeState(k, d, t, l));
      game.state = game.history[game.history.length - 1];
      game.log = restore.log;
      game.chances = restore.chances || [];
      game.stats = restore.stats;
      game.oracleLeft = restore.oracleLeft === null ? Infinity : restore.oracleLeft;
    }
    showScreen('game');
    requestAnalysis(game.state);
    autoSelect();
    sayIntro(Boolean(restore));
    renderAll();
  }

  function autoSelect() {
    game.selected = canHumanMove() && game.side === DRAGON ? game.state.dragon : null;
  }

  // ------------------------------------------------------------------ save / continue
  function saveGame() {
    if (!isHumanGame() || game.over) return;
    store('kvd2-save', {
      side: game.side, level: game.level,
      history: game.history.map(s => [s.knights, s.dragon, s.toMove, s.last]),
      log: game.log, chances: game.chances, stats: game.stats,
      oracleLeft: Number.isFinite(game.oracleLeft) ? game.oracleLeft : null,
    });
  }
  const loadSave = () => { try { return JSON.parse(localStorage.getItem('kvd2-save')); } catch (e) { return null; } };
  const clearSave = () => { try { localStorage.removeItem('kvd2-save'); } catch (e) { /* ignore */ } };

  // ------------------------------------------------------------------ the Oracle
  function requestAnalysis(s) {
    const k = keyOf(s);
    if (analyses.has(k)) { onAnalysis(s, analyses.get(k)); return; }
    if (E.isTerminal(s)) return;
    const token = game.token;
    ask({ type: 'analyze' }, s, msg => {
      if (token !== game.token) return;
      analyses.set(k, msg.result);
      onAnalysis(s, msg.result);
    });
  }

  function onAnalysis(s, a) {
    const ply = game.history.indexOf(s);
    if (ply >= 0) game.chances[ply] = a.knightsChance;
    classifyLog();
    if (s === game.state) {
      if (canHumanMove() && !game.hint && !game.confirm) sayAssessment(a);
      else if (!isHumanGame()) sayDuel(a);
    }
    renderFate();
    renderChronicle();
  }

  const mine = (a, x) => (a.player === KNIGHTS ? x.knightsChance : 1 - x.knightsChance);

  function qualityOf(a, move) {
    const best = a.moves[0];
    const e = a.moves.find(x => sameMove(x.move, move));
    if (!e) return null;
    const sign = a.player === KNIGHTS ? 1 : -1;
    const drop = mine(a, best) - mine(a, e);
    if (e.value === best.value || drop <= 0.02) return 'best';
    if ((sign * e.value <= -WIN_SCORE / 2 && sign * best.value > -WIN_SCORE / 2) || drop > 0.22) return 'blunder';
    if (sign * best.value >= WIN_SCORE / 2 || drop > 0.1) return 'dubious';
    return 'good';
  }

  function classifyLog() {
    for (const entry of game.log) {
      if (entry.quality) continue;
      const a = analyses.get(entry.prevKey);
      if (!a) continue;
      entry.quality = qualityOf(a, entry.move);
      if (entry.byHuman && entry.quality === 'blunder') game.stats.blunders++;
      if (entry.byHuman && entry.quality === 'best') game.stats.best++;
    }
  }

  const pct = p => `${Math.round(p * 100)}%`;
  const movesIn = plies => Math.ceil(plies / 2);
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const foe = () => `the ${SIDE[3 - game.side] === 'Dragon' ? 'dragon' : 'knights'}`;

  function say(html, warn = false, intro = false) {
    game.message = { html, warn, intro };
    renderOracle();
  }

  function sayIntro(restored) {
    const visions = Number.isFinite(game.oracleLeft) ? `<b>${plural(game.oracleLeft, 'time')}</b>` : '<b>whenever you wish</b>';
    if (!isHumanGame()) {
      say(`Behold, a duel of minds! The <b>dragon</b> thinks with <b>Minimax</b>, the <b>knights</b> with <b>Alpha-Beta</b>, both ${level().depth} moves deep. I shall tell you who fate favours.`);
    } else if (restored) {
      say('Welcome back! The battle continues where you left it.', false, true);
    } else if (game.side === KNIGHTS) {
      say(`Hail, Sir Knight! Your knights march <b>down</b> the forest and can never turn back. Trap the dragon before it reaches the castle. You may ask for my visions ${visions}.`, false, true);
    } else {
      say(`Greetings, mighty Dragon! Fly diagonally in any direction and reach the <b>castle</b> at the top before the knights box you in. You may ask for my visions ${visions}.`, false, true);
    }
  }

  function sayAssessment(a) {
    const best = a.moves[0];
    const sign = a.player === KNIGHTS ? 1 : -1;
    const p = mine(a, best);
    const last = game.log[game.log.length - 1];
    const intro = game.message && game.message.intro ? `${game.message.html}<br><br>` : '';
    let prefix = intro;
    if (last && !last.byHuman && (last.quality === 'blunder' || last.quality === 'dubious')) {
      const verb = game.side === KNIGHTS ? 'has' : 'have';
      prefix += last.quality === 'blunder' ? `<b>${capital(foe())} ${verb} blundered!</b> ` : `${capital(foe())} ${verb} made a risky move. `;
    }
    if (sign * best.value >= WIN_SCORE / 2) {
      say(`${prefix}I see <b>victory</b>! You can force a win in <b>${plural(movesIn(best.plies), 'move')}</b>. Choose wisely, or ask me.`);
      return;
    }
    if (sign * best.value <= -WIN_SCORE / 2) {
      say(`${prefix}Dark visions... ${foe()} can force a win in ${plural(movesIn(best.plies), 'move')} whatever you do. Hold out and hope for a mistake!`, true);
      return;
    }
    const mood = p > 0.75 ? 'The stars shine on you.' : p > 0.55 ? 'You hold the upper hand.'
      : p >= 0.45 ? 'The battle hangs in the balance.' : p >= 0.25 ? 'A shadow grows over your cause.' : 'Grim times, but all is not lost.';
    const bad = a.moves.filter(x => qualityOf(a, x.move) === 'blunder').length;
    const warning = bad
      ? ` Beware: <b>${bad} of your ${a.moves.length} moves</b> lead to ruin.`
      : ' None of your moves is a disaster.';
    say(`${prefix}${mood} Your chance of victory: <b>${pct(p)}</b>.${warning}`);
  }

  function sayDuel(a) {
    const k = a.knightsChance;
    say(`The knights' chance stands at <b>${pct(k)}</b>, the dragon's at <b>${pct(1 - k)}</b>. ${k > 0.6 ? 'The wall holds firm.' : k < 0.4 ? 'The dragon smells an opening.' : 'Neither side gives way.'}`);
  }

  const capital = s => s.charAt(0).toUpperCase() + s.slice(1);

  // Why a move is good, in words, from the position features the engine returns.
  function explain(a, e) {
    const sign = a.player === KNIGHTS ? 1 : -1;
    const label = `<b>${moveLabel(e.move)}</b>`;
    if (sign * e.value >= WIN_SCORE / 2) {
      const n = movesIn(e.plies);
      return a.player === KNIGHTS
        ? `${label}! ${n === 1 ? 'It traps the dragon <b>right now</b>.' : `The dragon will be trapped in <b>${n} moves</b>, whatever it does.`}`
        : `${label}! ${n === 1 ? 'Fly straight into the <b>castle</b>!' : `You reach the castle in <b>${n} moves</b>, whatever the knights do.`}`;
    }
    if (sign * e.value <= -WIN_SCORE / 2) {
      return `${label}. All paths are dark, but this one holds out longest (${plural(movesIn(e.plies), 'move')}).`;
    }
    let why;
    if (a.player === KNIGHTS) {
      if (e.escape < 0 && a.escapeBefore >= 0) why = 'It <b>seals the wall</b>: the dragon has no road to the castle left.';
      else if (e.escape < 0) why = 'It keeps your wall sealed. The dragon cannot slip past.';
      else if (e.mobility < a.mobilityBefore) why = `It takes squares away from the dragon: only <b>${e.mobility}</b> left to fly to.`;
      else if (a.escapeBefore >= 0 && e.escape > a.escapeBefore) why = `It lengthens the dragon's road to the castle to <b>${e.escape}</b> moves.`;
      else why = 'It moves a rear knight and keeps your line tight, with no gap for the dragon.';
    } else if (e.escape >= 0 && a.escapeBefore < 0) {
      why = 'It finds a <b>gap</b> in the knights\' wall!';
    } else if (e.escape >= 0 && e.escape < a.escapeBefore) {
      why = `It heads for the gap: only <b>${plural(e.escape, 'move')}</b> from the castle if the knights stand still.`;
    } else if (e.mobility >= 3) {
      why = `It keeps you free, with <b>${e.mobility}</b> squares to fly to.`;
    } else {
      why = 'It is the safest flight: the other squares let the knights close in.';
    }
    const others = a.moves.filter(x => x !== e);
    const second = others.length ? ` (next best: ${pct(mine(a, others[0]))})` : '';
    return `${label}. ${why} Your chance after it: <b>${pct(mine(a, e))}</b>${second}.`;
  }

  function askOracle() {
    if (!canHumanMove()) return;
    if (game.oracleLeft <= 0) {
      say('My visions are spent for this battle. Trust your own sight now, or watch the colours of the squares.');
      return;
    }
    const a = currentAnalysis();
    if (!a) { say('The mists are still clearing... ask me again in a moment.'); return; }
    game.oracleLeft--;
    game.stats.oracle++;
    const best = a.moves[0];
    game.hint = best.move;
    if (game.side === KNIGHTS) game.selected = best.move[0];
    sfx('magic');
    say(explain(a, best));
    saveGame();
    renderOracleBtn();
  }

  function warnBlunder(a, m) {
    const e = a.moves.find(x => sameMove(x.move, m));
    const sign = a.player === KNIGHTS ? 1 : -1;
    let why;
    if (sign * e.value <= -WIN_SCORE / 2) {
      why = a.player === KNIGHTS
        ? `the dragon will reach the castle in ${plural(movesIn(e.plies), 'move')}`
        : `the knights will trap you in ${plural(movesIn(e.plies), 'move')}`;
    } else {
      why = `your chance would fall from ${pct(mine(a, a.moves[0]))} to <b>${pct(mine(a, e))}</b>`;
    }
    say(`<b>Beware!</b> After ${moveLabel(m)}, ${why}. Click the same square again if you are sure.`, true);
    sfx('warn');
  }

  // ------------------------------------------------------------------ moves
  function startMove(m) {
    game.hint = null;
    game.selected = null;
    game.confirm = null;
    const piece = game.state.toMove;
    game.anim = { move: m, piece, t0: performance.now(), dur: 340, next: E.play(game.state, m) };
    sfx(piece === DRAGON ? 'whoosh' : 'step');
  }

  function finishMove() {
    const prev = game.state;
    const m = game.anim.move;
    game.state = game.anim.next;
    game.history.push(game.state);
    game.anim = null;
    game.log.push({
      ply: game.history.length - 1, side: prev.toMove, move: m, prevKey: keyOf(prev), quality: null,
      byHuman: isHumanGame() && prev.toMove === game.side,
    });
    classifyLog();
    if (E.isTerminal(game.state)) {
      game.chances[game.history.length - 1] = game.state.winner === KNIGHTS ? 1 : 0;
      endGame();
    } else {
      game.nextAIAt = performance.now() + (isHumanGame() ? 250 : 700);
      requestAnalysis(game.state);
      autoSelect();
      if (aiTurn() && isHumanGame()) say(`${capital(foe())} ${game.side === KNIGHTS ? 'is' : 'are'} plotting... (${level().name}, ${level().depth} moves deep)`);
      saveGame();
    }
    renderAll();
  }

  function startAI() {
    const algo = isHumanGame() ? settings.algo : (game.state.toMove === DRAGON ? 'minimax' : 'ordered');
    game.thinking = true;
    game.thinkingAlgo = algo;
    const token = game.token;
    ask({ type: 'think', algo, depth: level().depth, evalName: level().evalName }, game.state, msg => {
      if (token !== game.token) return;
      game.thinking = false;
      game.lastAI = msg.result;
      renderDecision();
      renderTree();
      startMove(msg.result.move);
      renderBanner();
    });
    renderBanner();
  }

  function endGame() {
    game.over = true;
    const w = game.state.winner;
    clearSave();
    let won = null;
    if (isHumanGame()) {
      won = w === game.side;
      if (won) { progress.wins++; progress.cleared[game.side][game.level] = 1; } else progress.losses++;
      store('kvd2-progress', progress);
      sfx(won ? 'win' : 'lose');
      say(won ? 'A glorious victory! The bards will sing of this day.' : 'Defeat... but every great hero has lost a battle. Try again!', !won);
    } else {
      sfx('win');
      say(`The duel is over: the <b>${SIDE[w].toLowerCase()}</b> win.`);
    }
    const token = game.token;
    setTimeout(() => { if (token === game.token) showEndModal(won); }, 1100);
  }

  function undo() {
    if (!isHumanGame() || game.thinking || game.anim || game.history.length <= 1) return;
    game.token++;
    resetWorker();
    game.history.pop();
    while (game.history.length > 1 && game.history[game.history.length - 1].toMove !== game.side) game.history.pop();
    game.state = game.history[game.history.length - 1];
    const ply = game.history.length - 1;
    game.log = game.log.filter(e => e.ply <= ply);
    game.chances.length = ply + 1;
    Object.assign(game, { over: false, hint: null, confirm: null, thinking: false, nextAIAt: performance.now() + 400 });
    $('endModal').hidden = true;
    requestAnalysis(game.state);
    autoSelect();
    if (canHumanMove() && currentAnalysis()) sayAssessment(currentAnalysis());
    saveGame();
    renderAll();
  }

  const targets = () => (game.selected === null ? [] : game.state.moves.filter(m => m[0] === game.selected));

  function clickSquare(sq) {
    if (sq === null || !canHumanMove()) return;
    const m = targets().find(t => t[1] === sq);
    if (m) {
      const a = currentAnalysis();
      if (settings.warn && a && qualityOf(a, m) === 'blunder' && !sameMove(game.confirm, m)) {
        game.confirm = m;
        warnBlunder(a, m);
        renderBanner();
        return;
      }
      startMove(m);
      renderBanner();
      return;
    }
    if (game.state.moves.some(t => t[0] === sq)) {
      game.selected = sq;
      game.confirm = null;
      sfx('select');
    } else if (game.side === KNIGHTS) {
      game.selected = null;
    }
  }

  // ------------------------------------------------------------------ main loop
  function frame(now) {
    if (screen === 'game') {
      if (game.anim && now - game.anim.t0 >= game.anim.dur) finishMove();
      if (!game.over && !game.anim && !game.thinking && aiTurn() && !game.paused && now >= game.nextAIAt) startAI();
      drawBoard(now);
    }
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------ canvas drawing
  let scenery = null;

  function fitCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = CW * dpr;
    canvas.height = CH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scenery = document.createElement('canvas');
    scenery.width = CW * dpr;
    scenery.height = CH * dpr;
    const sctx = scenery.getContext('2d');
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawScenery(sctx);
  }

  const center = i => [BX + colOf(i) * CELL + CELL / 2, BY + rowOf(i) * CELL + CELL / 2];

  function circle(c, x, y, r, fill, stroke, width) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
  }

  function poly(c, points, fill) {
    c.beginPath();
    points.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }

  function drawPine(c, x, y, i) {
    const cx = x + CELL / 2 + ((i * 7) % 5) - 2;
    c.lineJoin = 'round';
    c.strokeStyle = COL.ink;
    c.lineWidth = 1.3;
    c.fillStyle = COL.trunk;
    c.fillRect(cx - 3, y + CELL - 17, 6, 9);
    c.strokeRect(cx - 3, y + CELL - 17, 6, 9);
    for (const [top, half, bottom] of [[y + 22, 19, y + CELL - 16], [y + 12, 14, y + 37], [y + 5, 9, y + 24]]) {
      poly(c, [[cx, top], [cx - half, bottom], [cx + half, bottom]], COL.tree);
      poly(c, [[cx, top], [cx - half, bottom], [cx - half * 0.15, bottom]], COL.treeLight);
      c.beginPath();
      c.moveTo(cx, top); c.lineTo(cx - half, bottom); c.lineTo(cx + half, bottom); c.closePath();
      c.stroke();
    }
  }

  function drawScenery(c) {
    c.fillStyle = COL.wood;
    c.fillRect(0, 0, CW, CH);
    c.strokeStyle = 'rgba(0,0,0,0.22)';
    c.lineWidth = 1;
    for (let k = 0; k < 46; k++) {
      const yy = (k * 41) % CH + 0.5;
      c.beginPath(); c.moveTo(0, yy);
      c.bezierCurveTo(CW * 0.3, yy + 5 - (k % 3) * 3, CW * 0.65, yy - 4 + (k % 4) * 2, CW, yy + 2);
      c.stroke();
    }

    // castle wall with two towers and banners
    const wallY = BY - 46;
    c.lineWidth = 1.5;
    c.strokeStyle = COL.ink;
    c.fillStyle = COL.stone;
    c.fillRect(BX, wallY, BW, 44);
    c.strokeRect(BX, wallY, BW, 44);
    for (let k = 0; k < BW; k += 32) { c.fillRect(BX + k, wallY - 12, 20, 12); c.strokeRect(BX + k, wallY - 12, 20, 12); }
    c.strokeStyle = 'rgba(43,33,24,0.35)';
    c.lineWidth = 1;
    for (let row = 0; row < 4; row++) {
      const yy = wallY + 11 * row + 0.5;
      c.beginPath(); c.moveTo(BX, yy); c.lineTo(BX + BW, yy); c.stroke();
      for (let xx = BX + (row % 2 ? 12 : 0); xx < BX + BW; xx += 24) {
        c.beginPath(); c.moveTo(xx + 0.5, yy); c.lineTo(xx + 0.5, yy + 11); c.stroke();
      }
    }
    for (const tx of [BX - 4, BX + BW - 34]) {
      c.lineWidth = 1.5;
      c.strokeStyle = COL.ink;
      c.fillStyle = COL.stoneDark;
      c.fillRect(tx, wallY - 22, 38, 66);
      c.strokeRect(tx, wallY - 22, 38, 66);
      for (let k = 0; k < 38; k += 13) { c.fillRect(tx + k, wallY - 31, 9, 9); c.strokeRect(tx + k, wallY - 31, 9, 9); }
      c.fillStyle = COL.gold;
      c.beginPath(); c.moveTo(tx + 14, wallY + 12); c.lineTo(tx + 14, wallY + 2); c.arc(tx + 19, wallY + 2, 5, Math.PI, 0); c.lineTo(tx + 24, wallY + 12); c.closePath();
      c.fill(); c.stroke();
      c.beginPath(); c.moveTo(tx + 19, wallY - 31); c.lineTo(tx + 19, wallY - 44); c.stroke();
      poly(c, [[tx + 19, wallY - 44], [tx + 36, wallY - 39], [tx + 19, wallY - 34]], COL.red);
      c.stroke();
    }
    c.fillStyle = COL.ink;
    c.font = `20px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('The Castle', BX + BW / 2, wallY + 23);

    for (let i = 0; i < N * N; i++) {
      const x = BX + colOf(i) * CELL, y = BY + rowOf(i) * CELL;
      if (isPath(i)) {
        c.fillStyle = rowOf(i) === 0 ? '#cfc6b3' : COL.path[(i >> 2) % 2];
        c.fillRect(x, y, CELL, CELL);
        c.fillStyle = 'rgba(43,33,24,0.22)';
        for (let k = 0; k < 14; k++) {
          const px = x + ((i * 37 + k * 23) % 56) + 4, py = y + ((i * 53 + k * 31) % 56) + 4;
          c.fillRect(px, py, 1.4, 1.4);
        }
      } else {
        c.fillStyle = COL.forest[(i >> 3) % 2];
        c.fillRect(x, y, CELL, CELL);
        drawPine(c, x, y, i);
      }
    }
    c.strokeStyle = 'rgba(43,33,24,0.4)';
    c.lineWidth = 1;
    for (let k = 1; k < N; k++) {
      c.beginPath(); c.moveTo(BX + k * CELL + 0.5, BY); c.lineTo(BX + k * CELL + 0.5, BY + BW); c.stroke();
      c.beginPath(); c.moveTo(BX, BY + k * CELL + 0.5); c.lineTo(BX + BW, BY + k * CELL + 0.5); c.stroke();
    }
    c.strokeStyle = COL.ink;
    c.lineWidth = 2;
    c.strokeRect(BX - 1, BY - 1, BW + 2, BW + 2);

    c.fillStyle = COL.cave;
    c.fillRect(BX, BY + BW + 5, BW, 26);
    c.strokeStyle = '#1c130b';
    c.strokeRect(BX, BY + BW + 5, BW, 26);
    c.fillStyle = COL.label;
    c.font = `16px ${FONT}`;
    c.fillText("The Dragon's Cave", BX + BW / 2, BY + BW + 18);
    c.font = `14px ${FONT}`;
    for (let k = 0; k < N; k++) c.fillText('abcdefgh'[k], BX + k * CELL + CELL / 2, BY + BW + 45);
    for (let r = 0; r < N; r++) c.fillText(String(N - r), BX - 14, BY + r * CELL + CELL / 2);
  }

  function drawKnight(x, y, scale = 1) {
    const r = 23 * scale;
    circle(ctx, x + 2, y + 3, r, 'rgba(28,19,11,0.4)');
    circle(ctx, x, y, r, '#efe7d4', COL.ink, 2.2);
    circle(ctx, x, y, r - 4.5, null, 'rgba(43,33,24,0.45)', 1);
    ctx.fillStyle = COL.ink;
    ctx.font = `${Math.round(30 * scale)}px "DejaVu Sans", "Segoe UI Symbol", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♞', x, y + 1);
  }

  function drawDragon(x, y, scale = 1) {
    const r = 24 * scale;
    circle(ctx, x + 2, y + 3, r, 'rgba(28,19,11,0.4)');
    circle(ctx, x, y, r, COL.red, COL.ink, 2.2);
    circle(ctx, x, y, r - 4.5, null, 'rgba(244,236,217,0.45)', 1);
    if (DRAGON_SHAPE) {
      const k = (r * 1.45) / 48;
      ctx.save();
      ctx.translate(x - 24 * k, y - 24 * k - 1);
      ctx.scale(k, k);
      ctx.fillStyle = COL.paper;
      ctx.fill(DRAGON_SHAPE, 'evenodd');
      ctx.restore();
    }
  }

  function drawArrow(a, b, color, width) {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const head = [b, [b[0] - 20 * Math.cos(ang - 0.45), b[1] - 20 * Math.sin(ang - 0.45)],
      [b[0] - 20 * Math.cos(ang + 0.45), b[1] - 20 * Math.sin(ang + 0.45)]];
    const end = [b[0] - 10 * Math.cos(ang), b[1] - 10 * Math.sin(ang)];
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = COL.paper;
    ctx.lineWidth = width + 4;
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...end); ctx.stroke();
    ctx.beginPath(); head.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...end); ctx.stroke();
    poly(ctx, head, color);
    ctx.restore();
  }

  function drawBoard(now) {
    ctx.clearRect(0, 0, CW, CH);
    if (scenery) ctx.drawImage(scenery, 0, 0, CW, CH);
    const s = game.state;

    if (s.last && !game.anim) {
      const a = center(s.last[0]), b = center(s.last[1]);
      ctx.fillStyle = 'rgba(240,199,90,0.3)';
      ctx.fillRect(BX + colOf(s.last[0]) * CELL, BY + rowOf(s.last[0]) * CELL, CELL, CELL);
      ctx.strokeStyle = 'rgba(43,33,24,0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
      ctx.setLineDash([]);
    }

    if (canHumanMove()) {
      const pulse = 0.5 + 0.35 * Math.sin(now / 300);
      for (const p of new Set(s.moves.map(m => m[0]))) circle(ctx, ...center(p), 29, null, `rgba(240,199,90,${pulse})`, 3);
    }
    if (game.selected !== null) {
      circle(ctx, ...center(game.selected), 30, null, COL.ink, 6);
      circle(ctx, ...center(game.selected), 30, null, COL.gold, 3);
    }

    for (const k of s.knights) {
      if (game.anim && game.anim.piece === KNIGHTS && k === game.anim.move[0]) continue;
      drawKnight(...center(k));
    }
    if (!(game.anim && game.anim.piece === DRAGON)) drawDragon(...center(s.dragon));
    if (game.anim) {
      const p = Math.min(1, (now - game.anim.t0) / game.anim.dur);
      const e = 1 - Math.pow(1 - p, 3);
      const a = center(game.anim.move[0]), b = center(game.anim.move[1]);
      const pos = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e - Math.sin(Math.PI * p) * 14];
      if (game.anim.piece === KNIGHTS) drawKnight(...pos, 1.08);
      else drawDragon(...pos, 1.1);
    }

    if (game.hint) drawArrow(center(game.hint[0]), center(game.hint[1]), COL.magic, 5);

    const a = currentAnalysis();
    for (const m of targets()) {
      const [x, y] = center(m[1]);
      const big = hoverSq === m[1];
      const q = settings.strength && a ? qualityOf(a, m) : null;
      circle(ctx, x, y, big ? 14 : 10, q ? QUALITY[q].color : COL.gold, COL.ink, 2);
      if (q) {
        const e = a.moves.find(z => sameMove(z.move, m));
        ctx.font = `bold 14px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.5;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = COL.paper;
        ctx.strokeText(pct(mine(a, e)), x, y + 23);
        ctx.fillStyle = COL.ink;
        ctx.fillText(pct(mine(a, e)), x, y + 23);
      }
      if (sameMove(game.confirm, m)) {
        circle(ctx, x, y, 21 + 2 * Math.sin(now / 150), null, COL.red, 3);
      }
    }

    if (game.over) {
      ctx.fillStyle = 'rgba(43,33,24,0.25)';
      ctx.fillRect(BX, BY, BW, BW);
    }
  }

  // ------------------------------------------------------------------ rendering: game screen
  function renderBanner() {
    const b = $('banner');
    let text = '';
    let cls = '';
    if (game.over) {
      const w = game.state.winner;
      const reason = w === KNIGHTS ? 'The dragon is trapped!' : rowOf(game.state.dragon) === 0 ? 'The dragon reached the castle!' : 'The knights are stuck!';
      if (isHumanGame()) { text = `${w === game.side ? 'Victory' : 'Defeat'} · ${reason}`; cls = w === game.side ? 'win' : 'lose'; } else text = `The ${SIDE[w]} win · ${reason}`;
    } else if (game.thinking) {
      text = isHumanGame()
        ? `The ${level().name} (${SIDE[game.state.toMove]}) is plotting its move`
        : `The ${SIDE[game.state.toMove]} (${ALGO_NAMES[game.thinkingAlgo]}) are thinking`;
      cls = 'thinking';
    } else if (!isHumanGame()) {
      text = game.paused ? 'The duel is paused' : `The duel: Dragon (Minimax) vs Knights (Alpha-Beta), ${level().depth} moves deep`;
    } else if (game.confirm) {
      text = 'A risky move! Click it again to confirm';
      cls = 'lose';
    } else if (game.state.toMove === game.side) {
      text = game.side === KNIGHTS ? 'Your move, Sir Knight' : 'Your move, mighty Dragon';
    }
    b.textContent = text;
    b.className = `banner ${cls}`;
  }

  function renderBadge() {
    const l = level();
    $('levelBadge').textContent = isHumanGame()
      ? `${l.name} · you play the ${SIDE[game.side]}`
      : `Duel · ${l.name} strength`;
  }

  function renderOracle() {
    const box = $('oracleSays');
    if (game.message) {
      box.innerHTML = game.message.html;
      box.classList.toggle('warn', game.message.warn);
    }
  }

  function renderOracleBtn() {
    const b = $('askOracle');
    const left = game.oracleLeft;
    b.textContent = `Ask the Oracle (${Number.isFinite(left) ? left : '∞'} left)`;
    b.disabled = !isHumanGame() || game.over || left <= 0;
    b.hidden = !isHumanGame();
  }

  function renderFate() {
    const ply = game.history.length - 1;
    let k = game.chances[ply];
    if (k === undefined) for (let i = ply; i >= 0 && k === undefined; i--) k = game.chances[i];
    if (k === undefined) k = 0.5;
    $('fateFill').style.width = `${k * 100}%`;
    $('fateK').textContent = pct(k);
    $('fateD').textContent = pct(1 - k);
    const W = 260, H = 70, n = Math.max(10, game.chances.length);
    const pts = [];
    game.chances.forEach((c, i) => { if (c !== undefined) pts.push([(i / (n - 1)) * W, H - 4 - c * (H - 8)]); });
    const line = pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
    const area = pts.length ? `0,${H} ${line} ${pts[pts.length - 1][0].toFixed(1)},${H}` : '';
    $('fateChart').innerHTML = `
      <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#b3a283" stroke-dasharray="3 3"/>
      ${pts.length ? `<polygon points="${area}" fill="#2f4a7a" fill-opacity="0.14"/><polyline points="${line}" fill="none" stroke="#2f4a7a" stroke-width="1.6" stroke-linejoin="round"/>` : ''}
      <text x="4" y="11" fill="#7a6a52" font-size="10" font-style="italic">knights win</text>
      <text x="4" y="${H - 3}" fill="#7a6a52" font-size="10" font-style="italic">dragon wins</text>`;
  }

  function renderChronicle() {
    const list = $('chronicle');
    if (!game.log.length) {
      list.innerHTML = '<li class="empty">The tale has not yet begun...</li>';
      return;
    }
    list.innerHTML = game.log.map(e => {
      const q = e.quality ? QUALITY[e.quality] : null;
      const who = isHumanGame() ? (e.byHuman ? 'you' : 'AI') : SIDE[e.side];
      return `<li class="${e.quality || ''}" title="${who}${q ? ': ' + q.label : ''}"><span class="n">${e.ply}.</span>`
        + `<span>${ICON[e.side]}</span><span class="mv">${moveLabel(e.move)}</span>`
        + `<span class="muted small">${isHumanGame() ? who : ''}</span><span class="mark">${q ? q.mark : '…'}</span></li>`;
    }).join('');
    list.scrollTop = list.scrollHeight;
  }

  function renderActions() {
    $('undoBtn').disabled = !isHumanGame() || game.history.length <= 1;
    $('undoBtn').hidden = !isHumanGame();
    $('pauseBtn').hidden = isHumanGame();
    $('pauseBtn').textContent = game.paused ? 'Resume' : 'Pause';
    $('soundBtn').textContent = settings.sound ? 'Sound on' : 'Sound off';
    $('optStrength').checked = settings.strength;
    $('optWarn').checked = settings.warn;
    document.querySelectorAll('#algoSeg button').forEach(b => {
      b.classList.toggle('selected', b.dataset.value === settings.algo);
      b.disabled = !isHumanGame();
    });
  }

  function renderDecision() {
    const box = $('decision');
    const a = game.lastAI;
    if (!a) {
      box.innerHTML = '<p class="muted">After the AI moves, this shows how Minimax and Alpha-Beta searched the game tree.</p>';
      return;
    }
    const sign = a.player === KNIGHTS ? 1 : -1;
    const chosen = a.runs[a.algo];
    const maxNodes = Math.max(...Object.values(a.runs).map(r => r.nodes));
    const bars = Object.entries(a.runs).map(([name, r]) => `
      <span class="name ${name === a.algo ? 'chosen' : ''}">${ALGO_NAMES[name]}${name === a.algo ? ' ◀' : ''}</span>
      <span class="bar-line">
        <span class="bar" style="width:${Math.max(1, 45 * r.nodes / maxNodes)}%;background:${BAR_COLORS[name]}"></span>
        ${r.nodes.toLocaleString()} nodes · ${r.ms.toFixed(1)} ms
      </span>`).join('');
    const mm = a.runs.minimax.nodes, ab = a.runs.alphabeta.nodes, abo = a.runs.ordered.nodes;
    const same = new Set(Object.values(a.runs).map(r => r.value)).size === 1;
    box.innerHTML = `
      <div class="headline">${SIDE[a.player]} played ${moveLabel(a.move)} · ${ALGO_NAMES[a.algo]}, depth ${a.depth}, ${a.evalName}</div>
      <div class="meta">value for the AI ${fmt(sign * a.value)} · ${chosen.nodes.toLocaleString()} nodes · ${chosen.cutoffs.toLocaleString()} cut-offs</div>
      <div class="bars">${bars}</div>
      <div class="verdict ${same ? '' : 'bad'}">Alpha-Beta searched ${Math.round(100 * (1 - ab / mm))}% fewer nodes
        (${Math.round(100 * (1 - abo / mm))}% with ordering) and found the same answer: ${same ? 'yes' : 'NO'}</div>`;
  }

  function renderTree() {
    const svg = $('tree');
    const tree = game.lastAI && game.lastAI.tree;
    if (!tree) {
      svg.innerHTML = '<text x="320" y="145" text-anchor="middle" fill="#7a6a52" font-size="18" font-style="italic">Appears after the AI moves.</text>';
      return;
    }
    const W = 640, levels = [40, 145, 252];
    const leaves = [];
    (function collect(n) { if (n.children.length) n.children.forEach(collect); else leaves.push(n); })(tree);
    const step = Math.min(60, (W - 40) / Math.max(1, leaves.length));
    const x0 = (W - step * (leaves.length - 1)) / 2;
    const pos = new Map();
    let k = 0;
    (function place(n, d) {
      let x;
      if (n.children.length) {
        const xs = n.children.map(c => place(c, d + 1));
        x = (xs[0] + xs[xs.length - 1]) / 2;
      } else {
        x = x0 + step * k++;
      }
      pos.set(n, [x, levels[d]]);
      return x;
    })(tree, 0);

    const best = new Set();
    for (let n = tree; n; n = n.best === null ? null : n.children[n.best]) best.add(n);

    const edges = [], nodes = [];
    (function draw(n, d, path) {
      const [x, y] = pos.get(n);
      for (const c of n.children) {
        const [cx, cy] = pos.get(c);
        if (c.pruned) {
          edges.push(`<line x1="${x}" y1="${y}" x2="${cx}" y2="${cy}" stroke="#b3a283" stroke-dasharray="5 4"/>`);
          if (!n.pruned) {
            const mx = (x + cx) / 2, my = (y + cy) / 2;
            edges.push(`<path d="M${mx - 5} ${my - 5}L${mx + 5} ${my + 5}M${mx + 5} ${my - 5}L${mx - 5} ${my + 5}" stroke="#8e2a1c" stroke-width="2.5"/>`);
          }
        } else if (best.has(c) && best.has(n)) {
          edges.push(`<line x1="${x}" y1="${y}" x2="${cx}" y2="${cy}" stroke="#3d6b3a" stroke-width="4"/>`);
        } else {
          edges.push(`<line x1="${x}" y1="${y}" x2="${cx}" y2="${cy}" stroke="#7a6a52" stroke-width="1"/>`);
        }
      }
      const here = n.move === null ? path : [...path, moveLabel(n.move)];
      if (n.leaf && d > 0) {
        const fill = n.pruned ? 'none' : (best.has(n) ? '#3d6b3a' : '#2b2118');
        const tip = `${here.join(' then ')}: ${n.pruned ? 'pruned (never evaluated)' : 'value ' + fmt(n.value)}`;
        nodes.push(`<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="${fill}" stroke="${n.pruned ? '#b3a283' : 'none'}" data-tip="${tip}"/>`);
        nodes.push(`<circle cx="${x}" cy="${y}" r="10" fill="transparent" data-tip="${tip}"/>`);
      } else {
        const size = d === 0 ? 15 : 12;
        const pts = n.max
          ? `${x},${y - size} ${x - size},${y + size * 0.8} ${x + size},${y + size * 0.8}`
          : `${x},${y + size} ${x - size},${y - size * 0.8} ${x + size},${y - size * 0.8}`;
        const fill = n.pruned ? '#d8c7a2' : (n.max ? '#2f4a7a' : '#8e2a1c');
        nodes.push(`<polygon points="${pts}" fill="${fill}" ${best.has(n) ? 'stroke="#3d6b3a" stroke-width="3"' : 'stroke="#2b2118" stroke-width="1"'}/>`);
        if (n.move !== null) nodes.push(`<text x="${x}" y="${y - size - 4}" text-anchor="middle" fill="#7a6a52" font-size="13">${moveLabel(n.move)}</text>`);
        if (n.value !== null) nodes.push(`<text x="${x}" y="${y + size + 16}" text-anchor="middle" fill="#2b2118" font-size="15" font-weight="700">${fmt(n.value)}</text>`);
      }
      n.children.forEach(c => draw(c, d + 1, here));
    })(tree, 0, []);
    svg.innerHTML = edges.join('') + nodes.join('');
  }

  function renderAll() {
    renderBanner();
    renderBadge();
    renderOracle();
    renderOracleBtn();
    renderFate();
    renderChronicle();
    renderActions();
    renderDecision();
    renderTree();
  }

  function showEndModal(won) {
    const w = game.state.winner;
    const humanMoves = game.log.filter(e => e.byHuman).length;
    $('endIcon').innerHTML = SHIELD[w];
    $('endTitle').textContent = won === null ? `The ${SIDE[w]} win` : won ? 'Victory!' : 'Defeat';
    $('endText').textContent = w === KNIGHTS
      ? (won === false ? 'The knights closed their circle of steel. You are trapped.' : 'The dragon is caught in a circle of steel. The realm is safe!')
      : (won === false ? 'The dragon slipped past your wall and the castle burns.' : 'The dragon soars over the castle walls. The realm trembles!');
    $('endStats').innerHTML = won === null
      ? `<div><b>${game.log.length}</b><span>moves</span></div><div><b>${pct(game.chances[0] ?? 0.5)}</b><span>knights' chance at start</span></div><div><b>${level().depth}</b><span>search depth</span></div>`
      : `<div><b>${humanMoves}</b><span>moves played</span></div><div><b>${game.stats.best}</b><span>best moves</span></div><div><b>${game.stats.blunders}</b><span>blunders</span></div>`;
    $('nextLevelBtn').hidden = !(won && game.level < LEVELS.length - 1);
    $('endModal').hidden = false;
  }

  // ------------------------------------------------------------------ title screen
  function showScreen(name) {
    screen = name;
    $('menu').hidden = name !== 'menu';
    $('game').hidden = name !== 'game';
    if (name === 'menu') renderMenu();
    window.scrollTo(0, 0);
  }

  function goToMenu() {
    saveGame();
    game.token++;
    resetWorker();
    game.thinking = false;
    $('endModal').hidden = true;
    showScreen('menu');
  }

  function renderMenu() {
    document.querySelectorAll('.side-card').forEach(c => { c.querySelector('.side-icon').innerHTML = SHIELD[c.dataset.side]; });
    document.querySelectorAll('.side-card').forEach(c => c.classList.toggle('selected', Number(c.dataset.side) === settings.side));
    $('levels').innerHTML = LEVELS.map((l, i) => {
      const crest = [KNIGHTS, DRAGON].filter(s => progress.cleared[s][i]).map(s => `${ICON[s]} beaten`).join(' · ');
      return `<button class="level-card ${i === settings.level ? 'selected' : ''}" data-level="${i}">
        <span class="level-icon">${l.icon}</span><span class="level-name">${l.name}</span>
        <span class="level-meta">thinks ${l.depth} move${l.depth > 1 ? 's' : ''} ahead · Oracle ${Number.isFinite(l.oracle) ? '×' + l.oracle : '∞'}</span>
        <span class="level-blurb">${l.blurb}</span><span class="level-crest">${crest}</span></button>`;
    }).join('');
    const saved = loadSave();
    $('continueBtn').hidden = !saved;
    if (saved) $('continueBtn').textContent = `Continue: ${SIDE[saved.side]} vs ${LEVELS[saved.level].name}`;
    $('record').textContent = progress.wins + progress.losses
      ? `Your legend so far: ${progress.wins} ${progress.wins === 1 ? 'victory' : 'victories'} · ${plural(progress.losses, 'defeat')}`
      : '';
    $('rulesLevels').innerHTML = LEVELS.map(l => `<div><b>${l.icon}. ${l.name}</b><br>depth ${l.depth}, evaluation ${l.evalName}, Oracle ${Number.isFinite(l.oracle) ? '×' + l.oracle : '∞'}<br>${l.blurb}</div>`).join('');
  }

  // ------------------------------------------------------------------ input
  function squareAt(e) {
    const r = canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) * CW / r.width, y = (e.clientY - r.top) * CH / r.height;
    if (x < BX || x >= BX + BW || y < BY || y >= BY + BW) return null;
    return Math.floor((y - BY) / CELL) * N + Math.floor((x - BX) / CELL);
  }

  canvas.addEventListener('mousemove', e => { hoverSq = squareAt(e); });
  canvas.addEventListener('mouseleave', () => { hoverSq = null; });
  canvas.addEventListener('click', e => clickSquare(squareAt(e)));

  document.querySelectorAll('.side-card').forEach(c => c.addEventListener('click', () => {
    settings.side = Number(c.dataset.side);
    saveSettings();
    sfx('select');
    renderMenu();
  }));
  $('levels').addEventListener('click', e => {
    const c = e.target.closest('.level-card');
    if (!c) return;
    settings.level = Number(c.dataset.level);
    saveSettings();
    sfx('select');
    renderMenu();
  });
  $('startBtn').addEventListener('click', () => { clearSave(); newGame('human'); });
  $('continueBtn').addEventListener('click', () => {
    const saved = loadSave();
    if (!saved) return;
    settings.side = saved.side;
    settings.level = saved.level;
    saveSettings();
    newGame('human', saved);
  });
  $('watchBtn').addEventListener('click', () => newGame('aivai'));
  const openRules = () => { renderMenu(); $('rulesModal').hidden = false; };
  $('rulesBtn').addEventListener('click', openRules);
  $('rulesBtn2').addEventListener('click', openRules);
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => { $(b.dataset.close).hidden = true; }));
  $('rulesModal').addEventListener('click', e => { if (e.target.id === 'rulesModal') $('rulesModal').hidden = true; });

  $('menuBtn').addEventListener('click', goToMenu);
  $('endMenuBtn').addEventListener('click', goToMenu);
  const restart = () => { $('endModal').hidden = true; newGame(game.mode); };
  $('restartBtn').addEventListener('click', restart);
  $('againBtn').addEventListener('click', restart);
  $('nextLevelBtn').addEventListener('click', () => {
    settings.level = Math.min(LEVELS.length - 1, game.level + 1);
    saveSettings();
    $('endModal').hidden = true;
    newGame('human');
  });
  $('undoBtn').addEventListener('click', undo);
  $('pauseBtn').addEventListener('click', () => { game.paused = !game.paused; renderActions(); renderBanner(); });
  $('askOracle').addEventListener('click', askOracle);
  $('soundBtn').addEventListener('click', () => { settings.sound = !settings.sound; saveSettings(); renderActions(); });
  $('optStrength').addEventListener('change', e => { settings.strength = e.target.checked; saveSettings(); });
  $('optWarn').addEventListener('change', e => { settings.warn = e.target.checked; game.confirm = null; saveSettings(); renderBanner(); });
  $('algoSeg').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    settings.algo = b.dataset.value;
    saveSettings();
    renderActions();
  });

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (!$('rulesModal').hidden) $('rulesModal').hidden = true;
      else if (screen === 'game') goToMenu();
      return;
    }
    if (screen !== 'game') return;
    if (k === 'o') askOracle();
    else if (k === 'u') undo();
    else if (k === 'r') restart();
    else if (k === 'p' && !isHumanGame()) { game.paused = !game.paused; renderActions(); renderBanner(); }
  });

  const tip = $('tip');
  $('tree').addEventListener('mousemove', e => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.hidden = true; return; }
    const wrap = tip.parentElement.getBoundingClientRect();
    tip.textContent = t.dataset.tip;
    tip.hidden = false;
    const left = Math.min(e.clientX - wrap.left + 12, wrap.width - tip.offsetWidth - 4);
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${e.clientY - wrap.top - 34}px`;
  });
  $('tree').addEventListener('mouseleave', () => { tip.hidden = true; });

  // ------------------------------------------------------------------ start
  fitCanvas();
  window.addEventListener('resize', fitCanvas);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitCanvas);
  worker = makeWorker();
  window.kvd = { game, clickSquare, analyses, qualityOf };
  showScreen('menu');
  requestAnimationFrame(frame);
})();
