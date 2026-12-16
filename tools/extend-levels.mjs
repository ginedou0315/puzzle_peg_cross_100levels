// tools/extend-levels.mjs — append the level packs in tools/expansions.json after the base game.
//   node tools/extend-levels.mjs
// The base levels (built by build-levels.mjs) are kept exactly as they are, so saved progress and stars never move.
// Packs are rebuilt from the candidate pools every run, deterministically, so re-running gives the same levels.
//
// Difficulty must always go up:
//   1. peg count never drops (each world lists its peg counts in expansions.json), and
//   2. among levels with the same peg count, the later one has a TIGHTER endgame: from the position with
//      ENDGAME_PEGS pegs left on the stored winning line, a smaller share of the reachable positions can still be won.
//   The script refuses to write the file if either rule would break.
//
// Rules:
//   "star":       the last peg must finish on a marked hole (stored as `g`, the flat cell index). The star is the cell
//                 the stored solution ends on, so every star level is guaranteed solvable.
//   "twin-stars-rocks": end with 2 pegs, one on each of two stars (`t: 2`, `g` is a list), plus rocks. The stored
//                 solution is the 1-peg solution minus its last jump; the stars are where its last 2 pegs stand.
//   "star-rocks": star rule + rocks ("3" in the rows): blocked holes no peg can land on or jump over. Rocks only go on
//                 holes the stored solution never uses (so it stays valid), chosen one by one to cut the most winning
//                 lines from the endgame. Each world sets how many rocks its levels get (`rocks`).
import { readFileSync, readdirSync, writeFileSync } from "fs";
import { analyze, randomPlayoutStats } from "../src/lib/pegSolver.mjs";
import { canonical } from "./shapes.mjs";

const ENDGAME_PEGS = 14;
const ALPHA = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";
const FILE = "src/levels.generated.json";

const { packs } = JSON.parse(readFileSync("tools/expansions.json", "utf8"));
const data = JSON.parse(readFileSync(FILE, "utf8"));
const base = data.levels.filter((l) => !l.x);
const baseWorlds = data.worlds.filter((w) => !w.x);

function decode(str, w) {
  const out = [];
  for (let k = 0; k < str.length; k += 4) {
    const f = ALPHA.indexOf(str[k]) * 64 + ALPHA.indexOf(str[k + 1]);
    const t = ALPHA.indexOf(str[k + 2]) * 64 + ALPHA.indexOf(str[k + 3]);
    out.push({ from: [Math.floor(f / w), f % w], to: [Math.floor(t / w), t % w] });
  }
  return out;
}
const toBoard = (rows) => rows.map((r) => [...r].map(Number));
const pegsOf = (rows) => rows.join("").split("").filter((c) => c === "2").length;

/** Replay a stored solution; returns the board when `stopAt` pegs are left, and the final peg's cell. */
function replay(rows, sol, stopAt) {
  const b = toBoard(rows);
  let pegs = pegsOf(rows), snap = null;
  for (const { from, to } of decode(sol, rows[0].length)) {
    if (pegs === stopAt) snap = b.map((r) => [...r]);
    b[from[0]][from[1]] = 1;
    b[(from[0] + to[0]) / 2][(from[1] + to[1]) / 2] = 1;
    b[to[0]][to[1]] = 2;
    pegs--;
  }
  const ends = [];
  b.forEach((row, r) => row.forEach((v, c) => v === 2 && ends.push([r, c])));
  return { snap, end: ends[ends.length - 1] || null, ends, left: pegs };
}

/** Share (0..1) of positions reachable from the endgame that can still be won. Lower = harder. null if too big. */
function tightness(rows, sol, goal, target = 1) {
  const { snap } = replay(rows, sol, ENDGAME_PEGS);
  if (!snap) return null;
  const a = analyze(snap, { target, goal, full: true, maxStates: 400000 });
  if (a.capped || !a.solved) return null;
  return a.winStates / a.states;
}

/** Holes that are empty at the start and never landed on by the stored solution: safe places for a rock. */
function rockableCells(rows, sol) {
  const w = rows[0].length;
  const touched = new Set();
  for (const { to } of decode(sol, w)) touched.add(to[0] * w + to[1]);
  const out = [];
  rows.forEach((row, r) => [...row].forEach((ch, c) => ch === "1" && !touched.has(r * w + c) && out.push([r, c])));
  return out;
}
const withRock = (rows, [r, c]) => rows.map((row, i) => (i === r ? row.slice(0, c) + "3" + row.slice(c + 1) : row));

/** How often random play jams: average pegs left when random moves run out (higher = harder). Same seed every
 *  call, so two boards are compared on identical dice rolls. */
function jam(rows) {
  let a = 0x9e3779b9;
  const rng = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return randomPlayoutStats(toBoard(rows), rng, 300).meanLeft;
}

/** Greedily add `n` rocks, each on the hole that jams random play the most. Rocks change the middle of the game
 *  (the endgame measure barely sees them), so this is the measure that picks them. null if a rock wouldn't help. */
function addRocks(cand, n) {
  let rows = cand.rows;
  let score = jam(rows);
  let free = rockableCells(rows, cand.sol);
  for (let k = 0; k < n; k++) {
    let best = null;
    for (const cell of free) {
      const j = jam(withRock(rows, cell));
      if (j > score + 0.05 && (!best || j > best.j)) best = { cell, j };
    }
    if (!best) return null;
    rows = withRock(rows, best.cell);
    score = best.j;
    free = free.filter((c) => c !== best.cell);
  }
  const tight = tightness(rows, cand.sol, cand.ends, cand.target);
  return tight === null ? null : { ...cand, rows, tight, jamBefore: jam(cand.rows), jamAfter: score };
}
const ROCK_CANDIDATES = 30;
const SCORE_CANDIDATES = 200; // boards scored per peg count and world (pools list boards in a fixed order)

// --- candidate pools (big symmetric boards), minus anything already used ---
const used = new Set(base.map((l) => canonical(l.r)));
const pool = [];
for (const f of readdirSync("tools/out").filter((f) => f.startsWith("pool-big")).sort()) {
  for (const p of JSON.parse(readFileSync("tools/out/" + f, "utf8"))) {
    const k = canonical(p.rows);
    if (used.has(k) || !p.v) continue;
    used.add(k);
    pool.push(p);
  }
}

const levels = [...base];
const worlds = [...baseWorlds];
let prev = null; // { pegs, tight } of the level before

for (const pack of packs) {
  if (!["star", "star-rocks", "twin-stars-rocks"].includes(pack.rule)) throw new Error(`pack ${pack.id}: unknown rule "${pack.rule}"`);
  const twin = pack.rule === "twin-stars-rocks";
  const rocky = pack.rule !== "star";
  let first = true;
  for (const wd of pack.worlds) {
    const w = worlds.length;
    const from = levels.length + 1;
    // score every candidate of this world's shape at the peg counts it needs
    const need = new Set(wd.pegs);
    const perPegs = {};
    let scored = pool
      .filter((p) => !p.taken && p.name.split(" ")[0] === wd.shape && need.has(p.pegs))
      .filter((p) => (perPegs[p.pegs] = (perPegs[p.pegs] || 0) + 1) <= SCORE_CANDIDATES) // keep run time sane on big pools
      .map((p) => {
        const sol = twin ? p.sol.slice(0, -4) : p.sol; // twin stars: stop one jump early, with 2 pegs left
        const target = twin ? 2 : 1;
        const { ends } = replay(p.rows, sol, -1);
        const tight = tightness(p.rows, sol, ends, target);
        return tight === null ? null : { p, sol, ends, target, tight, rows: p.rows };
      })
      .filter(Boolean);
    if (rocky) {
      // rock the tightest boards of each peg count (rocking is the slow part)
      scored = [...need].flatMap((n) =>
        scored.filter((c) => c.p.pegs === n).sort((a, b) => a.tight - b.tight).slice(0, ROCK_CANDIDATES).map((c) => addRocks(c, wd.rocks))
      ).filter(Boolean);
    }
    for (const [slot, pegs] of wd.pegs.entries()) {
      const laterSame = wd.pegs.slice(slot + 1).filter((n) => n === pegs).length; // keep this many harder boards in reserve
      // same peg count as the level before -> its endgame must be tighter
      const cands = scored.filter((c) => !c.p.taken && c.p.pegs === pegs).sort((a, b) => b.tight - a.tight);
      const ok = prev && prev.pegs === pegs ? cands.filter((c) => c.tight < prev.tight) : cands;
      if (!ok.length) throw new Error(`${wd.name}: no ${wd.shape} board with ${pegs} pegs that is harder than the level before`);
      // take the middle of what's left: a real step up each time, with room for the next level to be harder still
      const at = Math.min(Math.floor(ok.length / 2), ok.length - 1 - laterSame);
      if (at < 0) throw new Error(`${wd.name}: not enough ${wd.shape} boards with ${pegs} pegs to keep getting harder`);
      const pick = ok[at];
      pick.p.taken = true;
      const width = pick.rows[0].length;
      levels.push({
        n: `${twin ? "Twin" : rocky ? "Rocky" : "Star"} ${pick.p.name}`,
        ...(first && pack.intro ? { d: pack.intro } : {}),
        w,
        r: pick.rows,
        s: pick.sol,
        q: pack.tier ?? 6,
        ...(pick.target !== 1 ? { t: pick.target } : {}),
        g: pick.ends.length === 1 ? pick.ends[0][0] * width + pick.ends[0][1] : pick.ends.map(([r, c]) => r * width + c),
        x: pack.id,
        k: Number(pick.tight.toFixed(5)),
      });
      first = false;
      prev = { pegs, tight: pick.tight };
    }
    worlds.push({ name: wd.name, theme: `${twin ? "★★" : "★"} ${wd.shape}${rocky ? " + rocks" : ""}`, from, to: levels.length, x: pack.id });
  }
}

// --- the difficulty rule, checked once more over the whole expansion ---
const added = levels.slice(base.length);
added.forEach((l, i) => {
  const before = i ? added[i - 1] : null;
  const pegs = pegsOf(l.r);
  if (before && (pegsOf(before.r) > pegs || (pegsOf(before.r) === pegs && before.k <= l.k))) {
    throw new Error(`level ${base.length + i + 1} would be easier than the level before`);
  }
});

writeFileSync(FILE, JSON.stringify({ worlds, levels }));
console.log(`kept ${base.length} base levels; added ${added.length} levels in ${worlds.length - baseWorlds.length} worlds`);
for (const wd of worlds.slice(baseWorlds.length)) {
  const s = levels.slice(wd.from - 1, wd.to);
  console.log(`  ${wd.name.padEnd(8)} ${wd.from}-${wd.to}  pegs ${s.map((l) => pegsOf(l.r)).join(",")}  endgame ${s.map((l) => (l.k * 100).toFixed(1) + "%").join(" ")}`);
}
