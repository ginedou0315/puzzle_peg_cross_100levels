// src/levelsData.js
// Levels grouped in worlds (size set in tools/config.json). The data lives in levels.generated.json (built by
// tools/build-levels.mjs); this file decodes it into the shape the game uses.
//   boardSetup: 0 = not playable, 1 = empty hole, 2 = peg, 3 = rock (can't land on it or jump over it)
import data from "./levels.generated.json";

const ALPHA = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";

/** Stored solution: 4 chars per move = flat index (row*width+col) of the start cell, then of the landing cell (2 chars each). */
function decodeSolution(str, width) {
  const moves = [];
  for (let k = 0; k < str.length; k += 4) {
    const f = ALPHA.indexOf(str[k]) * 64 + ALPHA.indexOf(str[k + 1]);
    const t = ALPHA.indexOf(str[k + 2]) * 64 + ALPHA.indexOf(str[k + 3]);
    const from = [Math.floor(f / width), f % width];
    const to = [Math.floor(t / width), t % width];
    moves.push({ from, over: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to });
  }
  return moves;
}

export const worlds = data.worlds.map((w, i) => ({ ...w, index: i, blurb: `Pattern: ${w.theme}` }));

export const levels = data.levels.map((l, i) => {
  const boardSetup = l.r.map((row) => [...row].map(Number));
  const target = l.t ?? 1;
  const width = boardSetup[0].length;
  // star levels: `g` is one flat cell index, or a list of them (twin stars); a peg must finish on each
  const goalCells = l.g === undefined ? [] : [].concat(l.g).map((i) => [Math.floor(i / width), i % width]);
  const goalCell = goalCells[0] || null;
  return {
    id: i + 1,
    name: l.n,
    description:
      l.d ||
      (goalCells.length > 1
        ? `Finish with ${target} pegs, one on each ★.`
        : goalCell
        ? l.r.some((row) => row.includes("3"))
          ? "Steer around the rocks and finish on the ★."
          : "Finish with your last peg on the ★."
        : `Leave ${target} peg${target === 1 ? "" : "s"}.`),
    boardSetup,
    targetPegsRemaining: target,
    world: l.w,
    difficulty: l.q, // tier 1 (easy) .. 6 (grandmaster)
    goalCell, // [row, col] or null (the first star)
    goalCells, // every star: [[row, col], ...]
    solution: decodeSolution(l.s, boardSetup[0].length),
    originalId: l.o ?? null, // position in the original 36-level list, if this is one of the handmade levels
  };
});

// Function to count initial pegs for a given board setup
export const countInitialPegs = (boardSetup) =>
  boardSetup.reduce((n, row) => n + row.filter((cell) => cell === 2).length, 0);
