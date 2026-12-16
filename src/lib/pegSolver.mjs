/* global BigInt */
// src/lib/pegSolver.mjs
// Shared peg-solitaire solver. Used by the in-game Hint button AND by the
// offline level generator (tools/generate-levels.mjs), so both always agree.
//
// Board format: 2D array. 0 = not playable, 1 = empty hole, 2 = peg, 3 = rock (blocked: no landing, no jumping over).
// A move jumps a peg orthogonally over an adjacent peg into an empty hole.
// A position is "won" as soon as exactly `target` pegs remain and every star (`goal`) holds one of them.
// `goal` is a cell [row, col], a list of cells (twin stars), or null. With target 1 this is the classic rule.

const MAX_CELLS = 53; // up to 53 playable cells use two 32-bit ints (fast); larger boards use BigInt
const LO_BITS = 24;

function bitMasks(i) {
  return i < LO_BITS ? [1 << i, 0] : [0, 1 << (i - LO_BITS)];
}

/** Turn a board into a compact searchable form. */
export function compile(board, goal = null) {
  const index = new Map(); // "r,c" -> bit index
  const cells = [];
  board.forEach((row, r) =>
    row.forEach((v, c) => {
      if (v === 1 || v === 2) { // rocks (3) are left out, so no move can land on or jump over them
        index.set(r + "," + c, cells.length);
        cells.push([r, c]);
      }
    })
  );
  const big = cells.length > MAX_CELLS; // > 53 cells: states don't fit in two 32-bit ints, use BigInt (slower)
  const moves = [];
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  cells.forEach(([r, c], a) => {
    for (const [dr, dc] of dirs) {
      const o = index.get(r + dr + "," + (c + dc));
      const b = index.get(r + 2 * dr + "," + (c + 2 * dc));
      if (o === undefined || b === undefined) continue;
      if (cells.length > MAX_CELLS) {
        moves.push({ a, o, b, need: (1n << BigInt(a)) | (1n << BigInt(o)), to: 1n << BigInt(b) });
        continue;
      }
      const [aLo, aHi] = bitMasks(a);
      const [oLo, oHi] = bitMasks(o);
      const [bLo, bHi] = bitMasks(b);
      moves.push({
        a, o, b,
        needLo: aLo | oLo, needHi: aHi | oHi, // must be pegs
        toLo: bLo, toHi: bHi,                 // must be empty
      });
    }
  });
  let lo = 0, hi = 0, pegs = 0, state = 0n;
  cells.forEach(([r, c], i) => {
    if (board[r][c] === 2) {
      pegs++;
      if (big) { state |= 1n << BigInt(i); return; }
      const [l, h] = bitMasks(i);
      lo |= l; hi |= h;
    }
  });
  // Star levels: every star cell must hold a peg at the end.
  let gLo = 0, gHi = 0, gBig = 0n;
  const goals = !goal ? [] : Array.isArray(goal[0]) ? goal : [goal];
  for (const g of goals) {
    const gi = index.get(g[0] + "," + g[1]);
    if (gi === undefined) throw new Error("goal cell is not on the board");
    if (big) gBig |= 1n << BigInt(gi);
    else {
      const [l, h] = bitMasks(gi);
      gLo |= l; gHi |= h;
    }
  }
  return { cells, moves, lo, hi, pegs, big, state, gLo, gHi, gBig };
}

const popcount = (x) => {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};
const keyOf = (lo, hi) => hi * 16777216 + lo;

function legalMoves(p, lo, hi) {
  const out = [];
  for (const m of p.moves) {
    if (
      (lo & m.needLo) === m.needLo && (hi & m.needHi) === m.needHi &&
      !(lo & m.toLo) && !(hi & m.toHi)
    ) out.push(m);
  }
  return out;
}

const applyMove = (m, lo, hi) => [(lo & ~m.needLo) | m.toLo, (hi & ~m.needHi) | m.toHi];

/**
 * Explore the whole game tree (memoised) up to maxStates positions.
 * Returns { solved, path, states, winStates, capped }.
 *  - path: list of {from:[r,c], over:[r,c], to:[r,c]} for the first solution found
 *  - winStates / states: share of reachable positions that can still be won
 *    (a low share means most paths are dead ends => a harder puzzle)
 */
const legalBig = (p, st) => p.moves.filter((m) => (st & m.need) === m.need && !(st & m.to));

function analyzeBig(p, { target, maxStates, full }) {
  const onGoal = (st) => (st & p.gBig) === p.gBig;
  const memo = new Map();
  let capped = false, firstPath = null;
  const stack = [];
  const legal = (st) => p.moves.filter((m) => (st & m.need) === m.need && !(st & m.to));
  const apply = (m, st) => (st & ~m.need) | m.to;
  function dfs(st, pegs) {
    const seen = memo.get(st);
    if (seen !== undefined) return seen;
    if (memo.size >= maxStates) { capped = true; return false; }
    const ms = legal(st);
    let win;
    if (pegs <= target) {
      win = pegs === target && onGoal(st);
      if (win && !firstPath) firstPath = stack.slice();
    } else if (ms.length === 0) {
      win = false;
    } else {
      win = false;
      for (const m of ms) {
        stack.push(m);
        const r = dfs(apply(m, st), pegs - 1);
        stack.pop();
        if (r) { win = true; if (!full) break; }
      }
    }
    memo.set(st, win);
    return win;
  }
  const solved = dfs(p.state, p.pegs);
  let winStates = 0;
  memo.forEach((v) => { if (v) winStates++; });
  return {
    solved,
    path: firstPath ? firstPath.map((m) => ({ from: p.cells[m.a], over: p.cells[m.o], to: p.cells[m.b] })) : null,
    states: memo.size, winStates, capped,
  };
}

export function analyze(board, { target = 1, maxStates = 150000, full = true, goal = null } = {}) {
  const p = compile(board, goal);
  const onGoal = (lo, hi) => (lo & p.gLo) === p.gLo && (hi & p.gHi) === p.gHi;
  if (p.big) return analyzeBig(p, { target, maxStates, full });
  const memo = new Map(); // key -> boolean (can still reach a win)
  let capped = false;
  let firstPath = null;
  const stack = [];

  function dfs(lo, hi, pegs) {
    const k = keyOf(lo, hi);
    const seen = memo.get(k);
    if (seen !== undefined) return seen;
    if (memo.size >= maxStates) { capped = true; return false; }
    const ms = legalMoves(p, lo, hi);
    let win;
    if (pegs <= target) {
      win = pegs === target && onGoal(lo, hi); // target reached: won if every star holds a peg
      if (win && !firstPath) firstPath = stack.slice();
    } else if (ms.length === 0) {
      win = false; // stuck with too many pegs
    } else {
      win = false;
      for (const m of ms) {
        stack.push(m);
        const [nl, nh] = applyMove(m, lo, hi);
        const r = dfs(nl, nh, pegs - 1);
        stack.pop();
        if (r) { win = true; if (!full) break; }
      }
    }
    memo.set(k, win);
    return win;
  }

  const solved = dfs(p.lo, p.hi, p.pegs);
  let winStates = 0;
  memo.forEach((v) => { if (v) winStates++; });
  const toRC = (i) => p.cells[i];
  return {
    solved,
    path: firstPath ? firstPath.map((m) => ({ from: toRC(m.a), over: toRC(m.o), to: toRC(m.b) })) : null,
    states: memo.size,
    winStates,
    capped,
  };
}

/** Fast "is it solvable / give me the next move" for hints (stops at first win). */
export function findHint(board, { target = 1, maxStates = 400000, goal = null } = {}) {
  const res = analyze(board, { target, maxStates, full: false, goal });
  if (res.solved) return { status: "ok", move: res.path[0] };
  return { status: res.capped ? "unknown" : "dead-end", move: null };
}

/** Does any legal move exist? */
export function hasMoves(board) {
  const p = compile(board);
  if (p.big) return p.moves.some((m) => (p.state & m.need) === m.need && !(p.state & m.to));
  return legalMoves(p, p.lo, p.hi).length > 0;
}

/**
 * Difficulty probe: play `trials` random games and return the average number of
 * pegs left at the end (1 = random play usually wins = easy; high = hard).
 */
export function randomPlayoutStats(board, rng, trials = 200) {
  const p = compile(board);
  if (p.big) {
    let total = 0, wins = 0;
    for (let t = 0; t < trials; t++) {
      let st = p.state, pegs = p.pegs;
      for (;;) {
        const ms = legalBig(p, st);
        if (!ms.length) break;
        const m = ms[Math.floor(rng() * ms.length)];
        st = (st & ~m.need) | m.to; pegs--;
      }
      total += pegs; if (pegs === 1) wins++;
    }
    return { meanLeft: total / trials, winRate: wins / trials };
  }
  let total = 0, wins = 0;
  for (let t = 0; t < trials; t++) {
    let lo = p.lo, hi = p.hi, pegs = p.pegs;
    for (;;) {
      const ms = legalMoves(p, lo, hi);
      if (!ms.length) break;
      [lo, hi] = applyMove(ms[Math.floor(rng() * ms.length)], lo, hi);
      pegs--;
    }
    total += pegs;
    if (pegs === 1) wins++;
  }
  return { meanLeft: total / trials, winRate: wins / trials };
}

export { popcount };
