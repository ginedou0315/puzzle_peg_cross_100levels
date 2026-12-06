// tools/common.mjs — constants and helpers shared by the level tools.
import { readFileSync } from "fs";
// Edit tools/config.json to change the size of the game: e.g. {"levels":1000,"perWorld":50,"endPegs":50}
export const CONFIG = JSON.parse(readFileSync(new URL("./config.json", import.meta.url), "utf8"));
export const TOTAL = CONFIG.levels, PER_WORLD = CONFIG.perWorld, WORLDS = Math.ceil(TOTAL / PER_WORLD);
export const WORLD_NAMES = [
  "Meadow", "Orchard", "Brook", "Grove", "Harbor", "Dunes", "Canyon", "Glacier", "Lantern Town", "Monastery",
  "Clockwork", "Lagoon", "Savanna", "Volcano", "Starlight", "Labyrinth", "Citadel", "Storm Peak", "Void", "Summit",
  "Aurora", "Reef", "Tundra", "Bazaar", "Observatory", "Archipelago", "Ember", "Mirage", "Zenith", "Horizon",
];
export const START_PEGS = CONFIG.startPegs;
/** Pegs at level index i (0-based): one straight ramp from startPegs up to endPegs; it never goes down. */
export const pegsFor = (i) => START_PEGS + Math.round(((CONFIG.endPegs - START_PEGS) * i) / Math.max(1, TOTAL - 1));

const ALPHA = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";
const idx2 = (i) => ALPHA[i >> 6] + ALPHA[i & 63]; // flat cell index (< 4096) as 2 chars
/** Solution, 4 chars per move: flat cell index (row*width+col) of the start cell, then of the landing cell. */
export const encodeSolution = (sol, w) => sol.map((m) => idx2(m.from[0] * w + m.from[1]) + idx2(m.to[0] * w + m.to[1])).join("");
/** Old 2-chars-per-move format used by the first candidate pools. */
export function decodeLegacySolution(str, w) {
  const out = [];
  for (let k = 0; k < str.length; k += 2) {
    const f = ALPHA.indexOf(str[k]), t = ALPHA.indexOf(str[k + 1]);
    const from = [Math.floor(f / w), f % w], to = [Math.floor(t / w), t % w];
    out.push({ from, over: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to });
  }
  return out;
}

/** Replay a solution on a board (0/1/2 arrays); true if it is legal and ends on `target` pegs. */
export function verifySolution(board, solution, target = 1) {
  const b = board.map((r) => [...r]);
  for (const { from, over, to } of solution) {
    if (b[from[0]]?.[from[1]] !== 2 || b[over[0]]?.[over[1]] !== 2 || b[to[0]]?.[to[1]] !== 1) return false;
    if (Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) !== 2) return false;
    b[from[0]][from[1]] = 1; b[over[0]][over[1]] = 1; b[to[0]][to[1]] = 2;
  }
  return b.flat().filter((v) => v === 2).length === target;
}
