// tools/generate-levels.mjs
// Builds the POOL of candidate levels: pictures made of pegs (polyominoes, letters, digits, patterned shapes),
// each placed on boards with different amounts of empty space. Only boards the solver can WIN are kept.
//   node tools/generate-levels.mjs --only poly|glyph|fill [--seed 2026] [--states 30000]
// Output: tools/out/pool-<only>.json
import { mkdirSync, writeFileSync } from "fs";
import { analyze, randomPlayoutStats } from "../src/lib/pegSolver.mjs";
import { catalog, canonical, cellCount, randomMask, FAMILY_LABEL } from "./shapes.mjs";
import { FONT, polyominoes, POLY_NAMES, PATTERNS, fillMask } from "./glyphs.mjs";
import { encodeSolution, verifySolution } from "./common.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith("--") ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const SEED = Number(args.seed ?? 2026), MAX_STATES = Number(args.states ?? 30000), ONLY = args.only ?? "poly", TAG = args.tag ?? ONLY, FAMS = args.fams ? args.fams.split(",") : null, VARIANTS = Number(args.variants ?? 14);
const MAX_CELLS = 53;

function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rng = mulberry32(SEED);
const pick = (arr, n) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };

/** Rectangular board: the picture placed with `pad` empty holes around it. */
function rectBoard(pic, [pt, pb, pl, pr]) {
  const H = pic.length + pt + pb, W = pic[0].length + pl + pr;
  if (H * W > MAX_CELLS || H > 9 || W > 9) return null;
  return Array.from({ length: H }, (_, r) => Array.from({ length: W }, (_, c) => {
    const rr = r - pt, cc = c - pl;
    return pic[rr]?.[cc] === "#" ? 2 : 1;
  }));
}
/** Board that IS the shape (outside cells not playable); `pic` pegs sit inside `mask`. */
function shapeBoard(mask, pic) {
  return mask.map((row, r) => [...row].map((ch, c) => (ch !== "#" ? 0 : pic[r][c] === "#" ? 2 : 1)));
}
const PADS = (() => { const o = []; for (const a of [0, 1, 2]) for (const b of [0, 1, 2]) for (const c of [0, 1, 2]) for (const d of [0, 1, 2]) o.push([a, b, c, d]); return o; })();

/** Remove k random pegs from a picture ("broken" version: leaves gaps so jumps become possible). */
function erode(pic, k) {
  const cells = [];
  pic.forEach((row, r) => [...row].forEach((ch, c) => ch === "#" && cells.push([r, c])));
  const drop = new Set(pick(cells, k).map(String));
  return pic.map((row, r) => [...row].map((ch, c) => (drop.has(String([r, c])) ? "." : ch)).join(""));
}
const trim = (pic) => {
  const rows = pic.filter((r) => r.includes("#"));
  if (!rows.length) return null;
  const keep = [...rows[0]].map((_, c) => rows.some((r) => r[c] === "#"));
  return rows.map((r) => [...r].filter((_, c) => keep[c]).join(""));
};

const seen = new Set();
const pool = [];
let tried = 0, solvedCount = 0;

function consider(board, fam, name) {
  const rows = board.map((r) => r.join(""));
  const key = canonical(rows);
  if (seen.has(key)) return;
  seen.add(key);
  const pegs = board.flat().filter((v) => v === 2).length;
  if (pegs < 2 || board.flat().filter((v) => v).length > MAX_CELLS) return;
  tried++;
  const a = analyze(board, { target: 1, maxStates: MAX_STATES, full: false });
  if (!a.solved || !verifySolution(board, a.path)) return;
  solvedCount++;
  const po = randomPlayoutStats(board, rng, 120);
  pool.push({
    fam, name, pegs, rows,
    sol: encodeSolution(a.path, board[0].length),
    hard: Number(Math.min(1, (po.meanLeft - 1) / Math.max(1, pegs - 1)).toFixed(4)),
    win: po.winRate,
  });
}

const t0 = Date.now();
if (ONLY === "poly") {
  const P = polyominoes(8);
  for (const [size, shapes] of Object.entries(P)) {
    shapes.forEach((pic, k) => {
      const name = POLY_NAMES[size]?.[k] ?? (size === 5 ? `Pentomino ${"FILNPTUVWXYZ"[k] ?? k + 1}` : `${size}-Block #${k + 1}`);
      for (const pad of pick(PADS, size <= 5 ? 24 : 10)) { const b = rectBoard(pic, pad); if (b) consider(b, "poly" + size, name); }
      // broken versions: one or two pegs missing (gives the 3-peg boards, which a solid shape of 3 can't be)
      if (size >= 4) for (const k of size >= 6 ? [1, 2] : [1]) for (let t = 0; t < 6; t++) {
        const bp = trim(erode(pic, k)); if (!bp) continue;
        const b = rectBoard(bp, pick(PADS, 1)[0]); if (b) consider(b, "broken" + (size - k), "Broken " + name);
      }
    });
  }
} else if (ONLY === "glyph") {
  for (const [ch, pic] of Object.entries(FONT)) {
    const name = /\d/.test(ch) ? `Number ${ch}` : `Letter ${ch}`;
    for (let t = 0; t < 400; t++) {
      const k = [0, 0, 1, 1, 2, 2, 3, 4][Math.floor(rng() * 8)]; // pegs removed -> still reads as the glyph
      const gp = k ? erode(pic, k) : pic;
      const b = rectBoard(gp, PADS[Math.floor(rng() * PADS.length)]); if (b) consider(b, "glyph", name);
    }
  }
} else if (ONLY === "fill") {
  const CAT = catalog();
  for (const [fam, masks] of Object.entries(CAT)) {
    if (fam === "line" || (FAMS && !FAMS.includes(fam))) continue;
    for (const mask of masks) {
      for (const [pname, pf] of Object.entries(PATTERNS)) {
        const pic = fillMask(mask, pf);
        const pegs = pic.join("").split("#").length - 1;
        if (pegs < 3) continue;
        const name = `${FAMILY_LABEL[fam]} ${pname}`;
        // (a) the board is the shape itself (like your Tree level)  (b) shape inside a rectangle with spare holes
        consider(shapeBoard(mask, pic), "fill-" + fam, name);
        for (const pad of pick(PADS, 3)) { const b = rectBoard(pic, pad); if (b) consider(b, "fill-" + fam, name); }
        for (let t = 0; t < VARIANTS; t++) { // a few pegs removed from the pattern
          const ep = erode(pic, 1 + Math.floor(rng() * 3));
          consider(shapeBoard(mask, ep), "fill-" + fam, name);
          const b = rectBoard(ep, pick(PADS, 1)[0]); if (b) consider(b, "fill-" + fam, name);
        }
      }
    }
  }
}
else if (ONLY === "blob") {
  // symmetric random pictures ("butterflies" and "mandalas") filled with the patterns
  const kinds = [["blob", "Butterfly"], ["blob4", "Mandala"], ["swiss", "Swiss"]];
  const pats = Object.entries(PATTERNS);
  for (let t = 0; t < Number(args.count ?? 6000); t++) {
    const [kind, label] = kinds[Math.floor(rng() * kinds.length)];
    const mask = randomMask(kind, 10 + Math.floor(rng() * 36), rng);
    if (!mask) continue;
    const [pname, pf] = pats[Math.floor(rng() * pats.length)];
    let pic = fillMask(mask, pf);
    const k = Math.floor(rng() * 3);
    if (k) pic = erode(pic, k);
    if (pic.join("").split("#").length - 1 < 3) continue;
    const name = `${label} ${pname}`;
    consider(shapeBoard(mask, pic), "blob", name);
    const b = rectBoard(pic, PADS[Math.floor(rng() * PADS.length)]); if (b) consider(b, "blob", name);
  }
}
mkdirSync("tools/out", { recursive: true });
writeFileSync(`tools/out/pool-${TAG}.json`, JSON.stringify(pool));
const hist = {};
pool.forEach((p) => (hist[p.pegs] = (hist[p.pegs] || 0) + 1));
console.log(`${ONLY}: tried ${tried}, kept ${solvedCount} solvable in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log("pegs:count ->", Object.entries(hist).map(([k, v]) => `${k}:${v}`).join(" "));
