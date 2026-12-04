/*
 * Knights vs Dragon engine: rules, evaluation functions, Minimax and Alpha-Beta Pruning.
 * ENGINE() runs both on the page and inside a Web Worker (built from ENGINE.toString()),
 * so it must stay self-contained: no references to anything outside this function.
 *
 * Board: 8x8, square index i = row * 8 + col, row 0 is the castle (top), row 7 the dragon's cave.
 * Only "path" squares ((row + col) odd) are used; the others are trees.
 * Scores are from the knights' point of view: knights = MAX, dragon = MIN.
 */
function ENGINE() {
  'use strict';
  const N = 8;
  const KNIGHTS = 1, DRAGON = 2;
  const WIN_SCORE = 100000;
  const FILES = 'abcdefgh';

  const rowOf = i => Math.floor(i / N);
  const colOf = i => i % N;
  const isPath = i => (rowOf(i) + colOf(i)) % 2 === 1;
  const square = i => FILES[colOf(i)] + (N - rowOf(i));

  const KNIGHT_STEPS = [], DRAGON_STEPS = [];
  for (let i = 0; i < N * N; i++) {
    const r = rowOf(i), c = colOf(i);
    const inside = ([rr, cc]) => rr >= 0 && rr < N && cc >= 0 && cc < N;
    KNIGHT_STEPS.push([[r + 1, c - 1], [r + 1, c + 1]].filter(inside).map(([rr, cc]) => rr * N + cc));
    DRAGON_STEPS.push([[r - 1, c - 1], [r - 1, c + 1], [r + 1, c - 1], [r + 1, c + 1]].filter(inside).map(([rr, cc]) => rr * N + cc));
  }

  // ------------------------------------------------------------------ rules
  function rawMoves(knights, dragon, toMove) {
    const occupied = t => t === dragon || knights.includes(t);
    const moves = [];
    if (toMove === KNIGHTS) {
      for (const k of knights) for (const t of KNIGHT_STEPS[k]) if (!occupied(t)) moves.push([k, t]);
    } else {
      for (const t of DRAGON_STEPS[dragon]) if (!occupied(t)) moves.push([dragon, t]);
    }
    return moves;
  }

  function makeState(knights, dragon, toMove, last = null) {
    let moves = rawMoves(knights, dragon, toMove);
    let winner = 0;
    if (rowOf(dragon) === 0) winner = DRAGON;                 // the dragon reached the castle
    else if (!moves.length) winner = toMove === DRAGON ? KNIGHTS : DRAGON;   // side to move is stuck
    if (winner) moves = [];
    return { knights, dragon, toMove, last, moves, winner };
  }

  const startState = () => makeState([1, 3, 5, 7], 7 * N + 4, DRAGON);

  function play(s, [from, to]) {
    if (s.toMove === KNIGHTS) {
      const knights = s.knights.map(k => (k === from ? to : k)).sort((a, b) => a - b);
      return makeState(knights, s.dragon, DRAGON, [from, to]);
    }
    return makeState(s.knights, to, KNIGHTS, [from, to]);
  }

  const isTerminal = s => s.winner !== 0;
  const moveLabel = ([from, to]) => `${square(from)}-${square(to)}`;

  // ------------------------------------------------------------------ evaluation functions
  function dragonMobility(s) {
    let n = 0;
    for (const t of DRAGON_STEPS[s.dragon]) if (!s.knights.includes(t)) n++;
    return n;
  }

  // Shortest number of dragon moves to the castle if the knights stood still (-1 = sealed off).
  function escapeDistance(s) {
    const dist = new Map([[s.dragon, 0]]);
    const queue = [s.dragon];
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = queue[qi];
      if (rowOf(cur) === 0) return dist.get(cur);
      for (const t of DRAGON_STEPS[cur]) {
        if (!dist.has(t) && !s.knights.includes(t)) {
          dist.set(t, dist.get(cur) + 1);
          queue.push(t);
        }
      }
    }
    return -1;
  }

  // E1, dragon held back: the further the dragon is from the castle, the better for the knights.
  const e1Distance = s => 10 * rowOf(s.dragon);

  // E2, + mobility: a dragon with fewer free squares is closer to being trapped.
  const e2Mobility = s => e1Distance(s) + 15 * (4 - dragonMobility(s));

  // E3, + escape route: is there still a path to the castle, and how long is it? Knights should stay in a line.
  function e3Escape(s) {
    const d = escapeDistance(s);
    const rows = s.knights.map(rowOf);
    return e2Mobility(s) + (d < 0 ? 300 : 8 * d) - 5 * (Math.max(...rows) - Math.min(...rows));
  }

  const EVALS = { E1: e1Distance, E2: e2Mobility, E3: e3Escape };

  function evaluate(s, depthLeft, ev) {
    if (s.winner === KNIGHTS) return WIN_SCORE + depthLeft;
    if (s.winner === DRAGON) return -WIN_SCORE - depthLeft;
    return ev(s);
  }

  // ------------------------------------------------------------------ search
  // Move ordering: knights move their rearmost knight first (towards the dragon's file); the dragon tries upward moves first.
  function orderMoves(s, moves) {
    if (s.toMove === KNIGHTS) {
      const dc = colOf(s.dragon);
      return moves.slice().sort((a, b) => rowOf(a[0]) - rowOf(b[0])
        || Math.abs(colOf(a[1]) - dc) - Math.abs(colOf(b[1]) - dc));
    }
    return moves.slice().sort((a, b) => rowOf(a[1]) - rowOf(b[1]));
  }

  const better = (v, best, maximizing) => (maximizing ? v > best : v < best);

  function minimax(s, depth, ev, st) {
    st.nodes++;
    if (depth === 0 || isTerminal(s)) {
      st.leaves++;
      return [evaluate(s, depth, ev), null];
    }
    const maximizing = s.toMove === KNIGHTS;
    let bestV = maximizing ? -Infinity : Infinity, bestM = null;
    // Order never changes Minimax's work, only which of several tied moves it picks.
    for (const m of orderMoves(s, s.moves)) {
      const [v] = minimax(play(s, m), depth - 1, ev, st);
      if (better(v, bestV, maximizing)) { bestV = v; bestM = m; }
    }
    return [bestV, bestM];
  }

  function alphabeta(s, depth, alpha, beta, ev, st, ordered) {
    st.nodes++;
    if (depth === 0 || isTerminal(s)) {
      st.leaves++;
      return [evaluate(s, depth, ev), null];
    }
    const maximizing = s.toMove === KNIGHTS;
    const moves = ordered ? orderMoves(s, s.moves) : s.moves;
    let bestV = maximizing ? -Infinity : Infinity, bestM = null;
    for (let i = 0; i < moves.length; i++) {
      const [v] = alphabeta(play(s, moves[i]), depth - 1, alpha, beta, ev, st, ordered);
      if (better(v, bestV, maximizing)) { bestV = v; bestM = moves[i]; }
      if (maximizing) alpha = Math.max(alpha, bestV);
      else beta = Math.min(beta, bestV);
      if (alpha >= beta) {
        if (i < moves.length - 1) st.cutoffs++;
        break;
      }
    }
    return [bestV, bestM];
  }

  function runSearch(s, algo, depth, ev) {
    const st = { nodes: 0, leaves: 0, cutoffs: 0 };
    const t0 = performance.now();
    const [value, move] = algo === 'minimax'
      ? minimax(s, depth, ev, st)
      : alphabeta(s, depth, -Infinity, Infinity, ev, st, algo === 'ordered');
    return { value, move, nodes: st.nodes, leaves: st.leaves, cutoffs: st.cutoffs, ms: performance.now() - t0 };
  }

  // Search the first levels again, keeping the explored tree (and pruned branches) for drawing.
  // Leaves of the preview are scored by searching the remaining depth, so the root value matches the real decision.
  function recordTree(s, depth, fullDepth, ev, prune, ordered) {
    const extra = fullDepth - depth;
    const scoreLeaf = (st, d) => (d > 0 || isTerminal(st) || extra === 0
      ? evaluate(st, d + extra, ev)
      : alphabeta(st, extra, -Infinity, Infinity, ev, { nodes: 0, leaves: 0, cutoffs: 0 }, true)[0]);
    function stub(st, d, move) {
      const leaf = d === 0 || isTerminal(st);
      return {
        move, max: st.toMove === KNIGHTS, value: null, pruned: true, best: null, leaf,
        children: leaf ? [] : st.moves.map(m => stub(play(st, m), d - 1, m)),
      };
    }
    function rec(st, d, alpha, beta, move) {
      const node = { move, max: st.toMove === KNIGHTS, value: null, pruned: false, best: null, children: [],
                     leaf: d === 0 || isTerminal(st) };
      if (node.leaf) {
        node.value = scoreLeaf(st, d);
        return node;
      }
      const moves = ordered ? orderMoves(st, st.moves) : st.moves;
      let best = node.max ? -Infinity : Infinity;
      for (let i = 0; i < moves.length; i++) {
        const child = rec(play(st, moves[i]), d - 1, alpha, beta, moves[i]);
        node.children.push(child);
        if (better(child.value, best, node.max)) { best = child.value; node.best = i; }
        if (node.max) alpha = Math.max(alpha, best);
        else beta = Math.min(beta, best);
        if (prune && alpha >= beta) {
          for (const m of moves.slice(i + 1)) node.children.push(stub(play(st, m), d - 1, m));
          break;
        }
      }
      node.value = best;
      return node;
    }
    return rec(s, depth, -Infinity, Infinity, null);
  }

  // Everything the AI panel shows about one decision.
  function think(s, algo, depth, evalName) {
    const ev = EVALS[evalName];
    const runs = {};
    for (const name of ['minimax', 'alphabeta', 'ordered']) runs[name] = runSearch(s, name, depth, ev);
    const chosen = runs[algo];
    const scores = s.moves.map(m => ({
      move: m,
      value: alphabeta(play(s, m), depth - 1, -Infinity, Infinity, ev, { nodes: 0, leaves: 0, cutoffs: 0 }, true)[0],
    }));
    const tree = recordTree(s, Math.min(2, depth), depth, ev, algo !== 'minimax', algo === 'ordered');
    return { move: chosen.move, value: chosen.value, algo, depth, evalName, player: s.toMove, runs, scores, tree };
  }

  // ------------------------------------------------------------------ the Oracle (predictions for the player)
  const ORACLE_DEPTH = 6;

  // Chance that the knights win, from an E3 value searched to ORACLE_DEPTH.
  // Fitted on 12,150 positions from 600 AI-vs-AI games of mixed strength (logistic regression).
  // E3 adds 300 when the wall is sealed, which splits the values into two clusters; shifting
  // sealed values down by 200 lines the clusters up before the logistic curve is applied.
  function winChance(v) {
    if (v >= WIN_SCORE / 2) return 0.99;
    if (v <= -WIN_SCORE / 2) return 0.01;
    const t = v >= 250 ? v - 200 : v;
    return Math.min(0.98, Math.max(0.02, 1 / (1 + Math.exp(-(t - 142) / 42))));
  }

  // Every move of the side to move, scored by searching ORACLE_DEPTH plies after it.
  function analyze(s) {
    const ev = EVALS.E3;
    const moves = s.moves.map(m => {
      const c = play(s, m);
      const value = alphabeta(c, ORACLE_DEPTH, -Infinity, Infinity, ev, { nodes: 0, leaves: 0, cutoffs: 0 }, true)[0];
      const plies = Math.abs(value) >= WIN_SCORE / 2 ? 1 + ORACLE_DEPTH - (Math.abs(value) - WIN_SCORE) : null;
      return {
        move: m, value, plies, knightsChance: winChance(value),
        escape: escapeDistance(c), mobility: dragonMobility(c), winner: c.winner,
      };
    });
    const sign = s.toMove === KNIGHTS ? 1 : -1;
    moves.sort((a, b) => sign * (b.value - a.value));
    return {
      player: s.toMove, moves,
      escapeBefore: escapeDistance(s), mobilityBefore: dragonMobility(s),
      knightsChance: moves.length ? moves[0].knightsChance : (s.winner === KNIGHTS ? 1 : 0),
    };
  }

  function fmt(v) {
    if (v === null || v === undefined) return '';
    if (Math.abs(v) >= WIN_SCORE / 2) return v > 0 ? '+WIN' : '-WIN';
    return v > 0 ? `+${v}` : `${v}`;
  }

  function handle(msg) {
    const s = makeState(msg.knights, msg.dragon, msg.toMove, msg.last);
    if (msg.type === 'think') return { type: 'think', id: msg.id, result: think(s, msg.algo, msg.depth, msg.evalName) };
    if (msg.type === 'hint') return { type: 'hint', id: msg.id, move: runSearch(s, 'ordered', msg.depth, EVALS[msg.evalName]).move };
    if (msg.type === 'analyze') return { type: 'analyze', id: msg.id, result: analyze(s) };
    return null;
  }

  if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = e => self.postMessage(handle(e.data));
  }

  return {
    N, KNIGHTS, DRAGON, WIN_SCORE, EVALS, rowOf, colOf, isPath, square, moveLabel,
    makeState, startState, play, isTerminal, escapeDistance, runSearch, think, analyze, winChance, fmt, handle,
  };
}

if (typeof module !== 'undefined') module.exports = ENGINE;
