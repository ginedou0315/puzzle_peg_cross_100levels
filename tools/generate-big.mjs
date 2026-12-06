// tools/generate-big.mjs — large, symmetric boards (up to 9x9) for the later worlds.
// Built by playing BACKWARDS from one peg, applying every un-jump together with its mirror/rotated copies,
// so the board stays symmetric AND a winning line is guaranteed (the stored solution is the replayed construction).
//   node tools/generate-big.mjs [--seed 1] [--count 4000] [--minpegs 20] [--maxpegs 50] [--tag big1]
import { mkdirSync, writeFileSync } from "fs";
import { randomPlayoutStats } from "../src/lib/pegSolver.mjs";
import { catalog, canonical, cellCount, connected, crop, FAMILY_LABEL } from "./shapes.mjs";
import { encodeSolution, verifySolution } from "./common.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith("--") ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const SEED = Number(args.seed ?? 1), COUNT = Number(args.count ?? 4000), MINP = Number(args.minpegs ?? 20), MAXP = Number(args.maxpegs ?? 50), TAG = args.tag ?? "big1";
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rng = mulberry32(SEED);

/** All 8 grid symmetries as named functions of (r,c) for a h x w mask. */
function symTable(h, w) {
  const t = { lr: (r, c) => [r, w - 1 - c], ud: (r, c) => [h - 1 - r, c], rot: (r, c) => [h - 1 - r, w - 1 - c] };
  if (h === w) { t.diag = (r, c) => [c, r]; t.adiag = (r, c) => [w - 1 - c, h - 1 - r]; }
  return t;
}
const symLabel = (names) => (names.some((n) => n === "diag" || n === "adiag") ? "Kaleido" : names.includes("lr") && names.includes("ud") ? "Quad" : names.includes("rot") && names.length === 1 ? "Spin" : "Mirror");

function build(mask, n, rng, syms) {
  const h = mask.length, w = mask[0].length;
  const ok = (r, c) => r >= 0 && c >= 0 && r < h && c < w && mask[r][c] === "#";
  const cells = [];
  mask.forEach((row, r) => [...row].forEach((ch, c) => ch === "#" && cells.push([r, c])));
  // Start from a SYMMETRIC PAIR of adjacent pegs (the symmetry swaps them), plus one extra cell A so a last jump
  // merges the pair into a single peg:  A . .  ->  . o o  ->  forward move: far peg jumps over near peg into A.
  const sameSet = (f, p, q) => { const x = f(p[0], p[1]), y = f(q[0], q[1]); return (x[0] === p[0] && x[1] === p[1] && y[0] === q[0] && y[1] === q[1]) || (x[0] === q[0] && x[1] === q[1] && y[0] === p[0] && y[1] === p[1]); };
  const starts = [];
  for (const [r, c] of cells) for (const [dr, dc] of [[0, 1], [1, 0]]) {
    const q = [r + dr, c + dc];
    if (!ok(q[0], q[1]) || !syms.every((f) => sameSet(f, [r, c], q))) continue;
    if (ok(r - dr, c - dc)) starts.push({ p: [r, c], q, A: [r - dr, c - dc], from: q, over: [r, c] });   // q jumps over p into A
    if (ok(q[0] + dr, q[1] + dc)) starts.push({ p: [r, c], q, A: [q[0] + dr, q[1] + dc], from: [r, c], over: q }); // p jumps over q into A
  }
  if (!starts.length) return null;
  const st = starts[Math.floor(rng() * starts.length)];
  const peg = Array.from({ length: h }, () => Array(w).fill(false));
  peg[st.p[0]][st.p[1]] = true; peg[st.q[0]][st.q[1]] = true;
  let count = 2, guard = 0;
  const rev = [];
  const orbit = (move) => {
    const seen = new Map([[move.join(), move]]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const m of [...seen.values()]) for (const f of syms) {
        const [a, b] = f(m[0], m[1]); const [a2, b2] = f(m[0] + m[2], m[1] + m[3]);
        const x = [a, b, a2 - a, b2 - b];
        if (!seen.has(x.join())) { seen.set(x.join(), x); grew = true; }
      }
    }
    return [...seen.values()];
  };
  while (count < n) {
    if (++guard > 600) return null;
    let sr = 0, sc = 0;
    for (const [r, c] of cells) if (peg[r][c]) { sr += r; sc += c; }
    sr /= count; sc /= count;
    const opts = [], wts = [];
    for (const [r, c] of cells) {
      if (!peg[r][c]) continue;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (ok(r + dr, c + dc) && ok(r + 2 * dr, c + 2 * dc) && !peg[r + dr][c + dc] && !peg[r + 2 * dr][c + 2 * dc]) {
          opts.push([r, c, dr, dc]);
          wts.push(Math.exp(-0.9 * Math.hypot(r + dr - sr, c + dc - sc))); // keep the cluster compact -> dense, hard boards
        }
      }
    }
    if (!opts.length) return null;
    let x = rng() * wts.reduce((a, b) => a + b, 0), i = 0;
    while (x > wts[i] && i < opts.length - 1) { x -= wts[i]; i++; }
    let moves = orbit(opts[i]);
    if (n - count === 1) moves = [opts[i]]; // odd peg counts: the last peg is a single, un-mirrored jump
    if (count + moves.length > n) continue;
    const used = new Set();
    let fine = true;
    for (const [a, b, da, db] of moves) {
      if (!(ok(a, b) && ok(a + da, b + db) && ok(a + 2 * da, b + 2 * db) && peg[a][b] && !peg[a + da][b + db] && !peg[a + 2 * da][b + 2 * db])) { fine = false; break; }
      for (const k of [[a, b], [a + da, b + db], [a + 2 * da, b + 2 * db]].map(String)) { if (used.has(k)) fine = false; used.add(k); }
    }
    if (!fine) continue;
    for (const [a, b, da, db] of moves) {
      peg[a][b] = false; peg[a + da][b + db] = true; peg[a + 2 * da][b + 2 * db] = true;
      rev.push({ from: [a + 2 * da, b + 2 * db], over: [a + da, b + db], to: [a, b] });
      count++;
    }
  }
  const finalMove = { from: st.from, over: st.over, to: st.A }; // merges the last pair into one peg
  return { board: mask.map((row, r) => [...row].map((ch, c) => (ch !== "#" ? 0 : peg[r][c] ? 2 : 1))), solution: [...rev.reverse(), finalMove] };
}

const CAT = catalog(81, 9);
const masks = Object.entries(CAT).flatMap(([fam, ms]) => (fam === "line" ? [] : ms.filter((m) => cellCount(m) >= 24).map((m) => ({ fam, m, label: FAMILY_LABEL[fam] }))));

// Decorated boards: a rectangle with a pattern cut out of its outline (like the corner notches in your Tree level).
const DECOS = {
  octagon: { label: "Octagon", cut: (r, c, h, w, k) => Math.min(r, h - 1 - r) + Math.min(c, w - 1 - c) < k, ks: [2, 3, 4] },
  castle: { label: "Castle", cut: (r, c, h, w) => ((r === 0 || r === h - 1) && c % 2 === 1) || ((c === 0 || c === w - 1) && r % 2 === 1), ks: [0] },
  fortress: { label: "Fortress", cut: (r, c, h, w, k) => Math.abs(r - (h - 1) / 2) <= k / 2 && Math.abs(c - (w - 1) / 2) <= k / 2, ks: [1, 2, 3] },
  crossboard: { label: "Crossboard", cut: (r, c, h, w, k) => Math.min(r, h - 1 - r) < k && Math.min(c, w - 1 - c) < k, ks: [2, 3] },
  windows: { label: "Windows", cut: (r, c, h, w) => r % 3 === 1 && c % 3 === 1 && r > 0 && c > 0 && r < h - 1 && c < w - 1, ks: [0] },
};
for (const [deco, d] of Object.entries(DECOS)) for (let h = 5; h <= 9; h++) for (let w = 5; w <= 9; w++) for (const k of d.ks) {
  const raw = Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => (d.cut(r, c, h, w, k) ? "." : "#")).join(""));
  if (!raw.some((r) => r.includes("#"))) continue;
  const m = crop(raw);
  if (cellCount(m) >= 26 && cellCount(m) <= 81 && connected(m)) masks.push({ fam: deco, m, label: d.label });
}
const seen = new Set(), pool = [];
let tried = 0, built = 0;
const t0 = Date.now();
for (let t = 0; t < COUNT; t++) {
  const { fam, m, label } = masks[Math.floor(rng() * masks.length)];
  const cells = cellCount(m);
  const n = MINP + Math.floor(rng() * (MAXP - MINP + 1));
  if (n > cells * 0.72 || n < cells * 0.3) continue;
  const table = symTable(m.length, m[0].length);
  const names = Object.keys(table).filter((k) => m.every((row, r) => [...row].every((ch, c) => { if (ch !== "#") return true; const [a, b] = table[k](r, c); return m[a]?.[b] === "#"; })));
  if (!names.length) continue;
  const chosen = names.filter(() => rng() < 0.55);
  if (!chosen.length) chosen.push(names[Math.floor(rng() * names.length)]);
  tried++;
  const res = build(m, n, rng, chosen.map((k) => table[k]));
  if (!res) continue;
  const rows = res.board.map((r) => r.join(""));
  const key = canonical(rows);
  if (seen.has(key)) continue;
  seen.add(key);
  if (!verifySolution(res.board, res.solution)) throw new Error("construction proof failed");
  built++;
  const pegs = res.board.flat().filter((v) => v === 2).length;
  const po = randomPlayoutStats(res.board, rng, 40);
  pool.push({ fam: "big-" + fam, name: `${label} ${symLabel(chosen)}`, pegs, rows, sol: encodeSolution(res.solution, res.board[0].length), v: 2,
    hard: Number(Math.min(1, (po.meanLeft - 1) / Math.max(1, pegs - 1)).toFixed(4)), win: po.winRate, cells });
}
mkdirSync("tools/out", { recursive: true });
writeFileSync(`tools/out/pool-${TAG}.json`, JSON.stringify(pool));
const hist = {};
pool.forEach((p) => { const k = Math.floor(p.pegs / 5) * 5; hist[k] = (hist[k] || 0) + 1; });
console.log(`${TAG}: ${masks.length} masks, tried ${tried}, built ${built} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log("pegs (bucket of 5):", Object.entries(hist).map(([k, v]) => `${k}+:${v}`).join(" "));
console.log("density range:", Math.min(...pool.map((p) => p.pegs / p.cells)).toFixed(2), "-", Math.max(...pool.map((p) => p.pegs / p.cells)).toFixed(2));
