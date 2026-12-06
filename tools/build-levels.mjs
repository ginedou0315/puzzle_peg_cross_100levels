// tools/build-levels.mjs — assemble the levels from the candidate pools (see tools/config.json).
//   node tools/build-levels.mjs
// Rules: level 1 starts at `startPegs`; the peg count rises steadily and never drops; every world has its own
// pattern theme (chosen automatically from what exists at that peg range); difficulty rises within the game.
import { readFileSync, readdirSync, writeFileSync } from "fs";
import { analyze, randomPlayoutStats } from "../src/lib/pegSolver.mjs";
import { canonical } from "./shapes.mjs";
import { levels as ORIGINALS } from "./original-levels.mjs";
import { CONFIG, PER_WORLD, TOTAL, WORLDS, WORLD_NAMES, pegsFor, encodeSolution, decodeLegacySolution } from "./common.mjs";

function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// --- optional: your 36 handmade levels (kept with names/descriptions, slotted by peg count) ---
const originals = !CONFIG.includeHandmade ? [] : ORIGINALS.filter((l) => l.boardSetup.flat().filter((v) => v === 2).length >= CONFIG.startPegs).map((l) => {
  const board = l.boardSetup;
  const a = analyze(board, { target: l.targetPegsRemaining, maxStates: 3_000_000, full: false });
  if (!a.solved) throw new Error(`handmade level "${l.name}" has no solution`);
  const pegs = board.flat().filter((v) => v === 2).length;
  return { kind: "orig", idx: ORIGINALS.indexOf(l), name: l.name, description: l.description, board, target: l.targetPegsRemaining, pegs, sol: a.path };
});

// --- pools (de-duplicated across files) ---
const seen = new Set(originals.map((o) => canonical(o.board.map((r) => r.join("")))));
const pool = [];
for (const f of readdirSync("tools/out").filter((f) => f.startsWith("pool-"))) {
  for (const p of JSON.parse(readFileSync("tools/out/" + f, "utf8"))) {
    const k = canonical(p.rows);
    if (seen.has(k)) continue;
    seen.add(k);
    if (!p.v) p.sol = encodeSolution(decodeLegacySolution(p.sol, p.rows[0].length), p.rows[0].length); // old 2-char format -> current
    pool.push(p);
  }
}
const byPegs = {};
pool.forEach((p) => (byPegs[p.pegs] ||= []).push(p));
Object.values(byPegs).forEach((a) => a.sort((x, y) => x.hard - y.hard));

// --- a picture's "style keys": its shape (first word) and its pattern (the rest), e.g. "Elbow" + "Checker" ---
const prettyName = (n) => n.replace(/^(Broken )?\d+-Block #(\d+)$/, (_, b, k) => `${b || ""}Cluster ${k}`);
const keysOf = (name) => {
  const w = prettyName(name).split(" ");
  const out = [`shape:${w[0]}`];
  if (w.length > 1 && !/^\d+$/.test(w[1]) && !/^[A-Z]$/.test(w[1])) out.push(`pattern:${w.slice(1).join(" ")}`);
  return out;
};
const matches = (name, key) => keysOf(name).includes(key);

// --- pick one theme per world: it must exist at EVERY peg count in that world; prefer variety and visible patterns ---
const BORING = new Set(["shape:Block", "pattern:Solid", "shape:Cluster"]); // plain rectangles / blobs make dull worlds
const themeOf = [];
const recentKeys = [];
for (let w = 0; w < WORLDS; w++) {
  const ns = [];
  for (let i = w * PER_WORLD; i < Math.min(TOTAL, (w + 1) * PER_WORLD); i++) ns.push(pegsFor(i));
  const need = {};
  ns.forEach((n) => (need[n] = (need[n] || 0) + 1));
  const stats = {}; // key -> { covered slots, boards }
  for (const [n, slots] of Object.entries(need)) {
    const here = {};
    for (const p of byPegs[n] || []) for (const k of keysOf(p.name)) here[k] = (here[k] || 0) + 1;
    for (const [k, c] of Object.entries(here)) {
      const st = (stats[k] ||= { covered: 0, boards: 0 });
      st.covered += Math.min(slots, c); st.boards += c;
    }
  }
  const lastType = recentKeys.length ? recentKeys[recentKeys.length - 1].split(":")[0] : "";
  const ranked = Object.entries(stats)
    .filter(([k, v]) => v.covered >= ns.length && v.boards >= 12 && !BORING.has(k) && !recentKeys.slice(-8).includes(k))
    .sort((a, b) => (b[1].boards * (b[0].split(":")[0] === lastType ? 0.5 : 1)) - (a[1].boards * (a[0].split(":")[0] === lastType ? 0.5 : 1)));
  const fallback = Object.entries(stats).filter(([k, v]) => v.covered >= ns.length && v.boards >= 12 && !BORING.has(k)).sort((a, b) => b[1].boards - a[1].boards);
  const key = ranked.length ? ranked[0][0] : fallback.length ? fallback[0][0] : "";
  themeOf.push(key);
  if (key) recentKeys.push(key);
}
const themeLabel = (k) => (k ? k.split(":")[1] : "Mixed");

// --- reserve slots for handmade levels (nearest peg count) ---
const slotN = Array.from({ length: TOTAL }, (_, i) => pegsFor(i));
const taken = new Map();
for (const o of [...originals].sort((a, b) => a.pegs - b.pegs)) {
  const free = slotN.map((n, i) => ({ n, i })).filter((s) => !taken.has(s.i));
  const best = Math.min(...free.map((s) => Math.abs(s.n - o.pegs)));
  const cand = free.filter((s) => Math.abs(s.n - o.pegs) === best);
  taken.set(cand[Math.floor(cand.length / 2)].i, o);
}

// Small peg counts belong on small boards (a 3-peg puzzle on a 6x9 grid just looks empty).
const cellsOf = (p) => p.rows.join("").replace(/0/g, "").length;
const capFor = (n) => Math.round(n * 2.6 + 6); // 3 pegs -> 14 cells, 8 -> 27, 12 -> 37, 20+ -> effectively any

// The peg picture alone (empty padding / board outline ignored), so two levels never look like the same drawing.
const picKey = (p) => {
  const g = p.rows.map((r) => [...r].map((ch) => (ch === "2" ? "#" : ".")).join(""));
  const rows = g.filter((r) => r.includes("#"));
  const keep = [...rows[0]].map((_, c) => rows.some((r) => r[c] === "#"));
  return canonical(rows.map((r) => [...r].filter((_, c) => keep[c]).join("")));
};
const usedPics = new Set();

// --- fill every slot: right peg count, rising difficulty, world theme, no back-to-back repeats ---
const chosenAt = new Map();
let recent = "";
for (let i = 0; i < TOTAL; i++) {
  if (taken.has(i)) continue;
  const key = themeOf[Math.floor(i / PER_WORLD)];
  let n = slotN[i], arr = byPegs[n];
  for (let d = 1; (!arr || !arr.length) && d < 12; d++) { n = slotN[i] + (d % 2 ? (d + 1) / 2 : -d / 2); arr = byPegs[n]; }
  if (!arr || !arr.length) throw new Error(`no boards with ${slotN[i]} pegs`);
  const q = 0.08 + 0.84 * (i / Math.max(1, TOTAL - 1)); // overall difficulty climbs with the level
  const target = Math.round(q * (arr.length - 1));
  let pick = -1;
  for (let off = 0; off <= arr.length && pick < 0; off++) for (const idx of off ? [target + off, target - off] : [target]) {
    const c = arr[idx];
    if (c && key && matches(c.name, key) && c.name !== recent && cellsOf(c) <= capFor(slotN[i]) && !usedPics.has(picKey(c))) { pick = idx; break; }
  }
  for (let off = 0; off <= arr.length && pick < 0; off++) for (const idx of off ? [target + off, target - off] : [target]) {
    const c = arr[idx];
    if (c && c.name !== recent && cellsOf(c) <= capFor(slotN[i]) && !usedPics.has(picKey(c))) { pick = idx; break; }
  }
  for (let off = 0; off <= arr.length && pick < 0; off++) for (const idx of off ? [target + off, target - off] : [target]) {
    const c = arr[idx]; if (c && c.name !== recent) { pick = idx; break; }
  }
  if (pick < 0) pick = target;
  const [c] = arr.splice(pick, 1);
  usedPics.add(picKey(c));
  recent = c.name;
  chosenAt.set(i, { kind: "gen", ...c });
}

// --- final order: slot order, never fewer pegs than the level before ---
const all = Array.from({ length: TOTAL }, (_, i) => ({ slot: i, ...(taken.get(i) || chosenAt.get(i)) }));
all.sort((a, b) => a.pegs - b.pegs || a.slot - b.slot);

const out = all.map((l, i) => {
  const q = 1 + Math.floor((5 * i) / TOTAL);
  const w = Math.floor(i / PER_WORLD);
  if (l.kind === "orig") return { n: l.name, d: l.description, w, r: l.board.map((r) => r.join("")), s: encodeSolution(l.sol, l.board[0].length), t: l.target, q, o: l.idx + 1 };
  return { n: prettyName(l.name), w, r: l.rows, s: l.sol, q };
});
const worlds = Array.from({ length: WORLDS }, (_, w) => ({ name: WORLD_NAMES[w], theme: themeLabel(themeOf[w]), from: w * PER_WORLD + 1, to: Math.min(TOTAL, (w + 1) * PER_WORLD) }));
writeFileSync("src/levels.generated.json", JSON.stringify({ worlds, levels: out }));

// --- report ---
console.log(`wrote src/levels.generated.json: ${out.length} levels, pegs ${all[0].pegs} -> ${all[all.length - 1].pegs}`);
for (let w = 0; w < WORLDS; w++) {
  const s = all.slice(w * PER_WORLD, (w + 1) * PER_WORLD);
  const key = themeOf[w];
  const on = s.filter((l) => key && matches(l.name || "", key)).length;
  console.log(`world ${String(w + 1).padStart(2)} ${WORLD_NAMES[w].padEnd(12)} levels ${w * PER_WORLD + 1}-${w * PER_WORLD + s.length}  pegs ${s.map((l) => l.pegs).join(",")}  theme "${themeLabel(key)}" ${on}/${s.length}`);
}
