// src/lib/hints.js — hint = next move of the level's stored solution if the player is still on it,
// otherwise ask the solver to find a winning move from the current position.
import { findHint } from "./pegSolver.mjs";

const sameBoard = (a, b) => a.every((row, r) => row.every((v, c) => v === b[r][c]));

function applyMove(board, { from, over, to }) {
  const b = board.map((r) => [...r]);
  b[from[0]][from[1]] = 1;
  b[over[0]][over[1]] = 1;
  b[to[0]][to[1]] = 2;
  return b;
}

/** Returns { status: "ok" | "dead-end" | "unknown" | "solved", move } */
export function getHint(level, board) {
  let b = level.boardSetup;
  for (let k = 0; k <= level.solution.length; k++) {
    if (sameBoard(b, board)) {
      return k < level.solution.length ? { status: "ok", move: level.solution[k] } : { status: "solved", move: null };
    }
    if (k < level.solution.length) b = applyMove(b, level.solution[k]);
  }
  const playable = board.flat().filter(Boolean).length;
  return findHint(board, {
    target: level.targetPegsRemaining,
    goal: level.goalCells.length ? level.goalCells : null,
    maxStates: playable > 53 ? 120000 : 400000,
  });
}

const keyOf = (b) => b.map((r) => r.join("")).join("|");

/**
 * If the player has wandered off the level's stored winning line, how many undos get them back onto it?
 * `previousBoards` = the boards before each of their moves, oldest first. Returns 0 when no earlier position is on the line.
 */
export function stepsBackToSolution(level, previousBoards) {
  const line = new Set();
  let b = level.boardSetup;
  line.add(keyOf(b));
  for (const m of level.solution) { b = applyMove(b, m); line.add(keyOf(b)); }
  for (let k = 1; k <= previousBoards.length; k++) {
    if (line.has(keyOf(previousBoards[previousBoards.length - k]))) return k;
  }
  return 0;
}
