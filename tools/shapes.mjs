// tools/shapes.mjs — board-shape (mask) library for the level generator.
// A mask is an array of strings; '#' = playable cell, '.' = not playable.

let MAX_CELLS = 49, MAX_DIM = 8;
const grid = (w, h, f) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (f(x, y) ? "#" : ".")).join(""));

export const cellCount = (m) => m.join("").split("#").length - 1;

export function connected(m) {
  const h = m.length, w = m[0].length;
  const cells = [];
  m.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && cells.push([x, y])));
  if (!cells.length) return false;
  const seen = new Set([cells[0].join()]);
  const q = [cells[0]];
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h && m[ny][nx] === "#" && !seen.has(nx + "," + ny)) {
        seen.add(nx + "," + ny); q.push([nx, ny]);
      }
    }
  }
  return seen.size === cells.length;
}

export const crop = (m) => {
  const rows = m.filter((r) => r.includes("#"));
  const cols = [...rows[0]].map((_, x) => rows.some((r) => r[x] === "#"));
  return rows.map((r) => [...r].filter((_, x) => cols[x]).join(""));
};

// ---- the 8 symmetries of a rectangular grid (used for de-duplication) ----
export function symmetries(rows) {
  const h = rows.length, w = rows[0].length;
  const at = (r, c) => rows[r][c];
  const out = [];
  const fns = [
    (r, c) => [r, c], (r, c) => [r, w - 1 - c], (r, c) => [h - 1 - r, c], (r, c) => [h - 1 - r, w - 1 - c],
  ];
  for (const f of fns) out.push(Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => { const [rr, cc] = f(r, c); return at(rr, cc); }).join("")));
  for (const f of fns) out.push(Array.from({ length: w }, (_, c) => Array.from({ length: h }, (_, r) => { const [rr, cc] = f(r, c); return at(rr, cc); }).join("")));
  return out;
}
export const canonical = (rows) => symmetries(rows).map((s) => s.join("|")).sort()[0];

// ---- named families: each returns a list of masks (various sizes) ----
const families = {
  line: () => { const o = []; for (let k = 3; k <= 9; k++) o.push(grid(k, 1, () => true)); return o; },
  rect: () => { const o = []; for (let w = 2; w <= 10; w++) for (let h = 2; h <= 10; h++) if (w >= h && w * h <= MAX_CELLS) o.push(grid(w, h, () => true)); return o; },
  L: () => { const o = []; for (let w = 3; w <= 8; w++) for (let h = 3; h <= 8; h++) for (let t = 1; t <= 3; t++) o.push(grid(w, h, (x, y) => x < t || y >= h - t)); return o; },
  plus: () => { const o = []; for (let a = 1; a <= 5; a++) { const s = 2 * a + 1; o.push(grid(s, s, (x, y) => x === a || y === a)); } return o; },
  T: () => { const o = []; for (let w = 3; w <= 9; w += 2) for (let h = 3; h <= 8; h++) for (let t = 1; t <= 3; t++) o.push(grid(w, h, (x, y) => y < t || Math.abs(x - (w - 1) / 2) < t / 2 + 0.01)); return o; },
  U: () => { const o = []; for (let w = 3; w <= 8; w++) for (let h = 3; h <= 7; h++) for (let t = 1; t <= 2; t++) o.push(grid(w, h, (x, y) => x < t || x >= w - t || y >= h - t)); return o; },
  diamond: () => { const o = []; for (let r = 1; r <= 5; r++) o.push(grid(2 * r + 1, 2 * r + 1, (x, y) => Math.abs(x - r) + Math.abs(y - r) <= r)); return o; },
  ring: () => { const o = []; for (let w = 3; w <= 10; w++) for (let h = 3; h <= 10; h++) for (let t = 1; t <= 3; t++) o.push(grid(w, h, (x, y) => x < t || y < t || x >= w - t || y >= h - t)); return o; },
  H: () => { const o = []; for (let w = 3; w <= 8; w++) for (let h = 3; h <= 8; h++) for (let t = 1; t <= 2; t++) o.push(grid(w, h, (x, y) => x < t || x >= w - t || Math.abs(y - (h - 1) / 2) < t / 2 + 0.01)); return o; },
  stairs: () => { const o = []; for (let k = 3; k <= 11; k++) o.push(grid(k, k, (x, y) => x <= y)); return o; },
  fatplus: () => { const o = []; for (let a = 1; a <= 4; a++) { const s = 2 * a + 3; o.push(grid(s, s, (x, y) => (x >= a && x <= a + 2) || (y >= a && y <= a + 2))); } return o; },
  diag: () => { const o = []; for (let k = 4; k <= 9; k++) for (let t = 2; t <= 3; t++) o.push(grid(k, k, (x, y) => Math.abs(x - y) < t)); return o; },
};

/** Symmetries that map the mask onto itself: mirror L/R, mirror U/D, 180° turn, and (square masks) both diagonals. */
export function symsOf(mask) {
  const h = mask.length, w = mask[0].length;
  const all = {
    lr: (r, c) => [r, w - 1 - c],
    ud: (r, c) => [h - 1 - r, c],
    rot: (r, c) => [h - 1 - r, w - 1 - c],
  };
  if (h === w) { all.diag = (r, c) => [c, r]; all.adiag = (r, c) => [w - 1 - c, h - 1 - r]; }
  return Object.values(all).filter((f) => mask.every((row, r) => [...row].every((ch, c) => { if (ch !== "#") return true; const [a, b] = f(r, c); return mask[a]?.[b] === "#"; })));
}

export const FAMILY_ORDER = ["line", "rect", "L", "plus", "T", "U", "diamond", "ring", "H", "stairs", "fatplus", "diag"];
export const FAMILY_LABEL = {
  line: "Line", rect: "Block", L: "Elbow", plus: "Plus", T: "Tee", U: "Horseshoe", diamond: "Diamond", ring: "Ring",
  H: "Bridge", stairs: "Stairs", fatplus: "Cross", diag: "Ribbon", swiss: "Swiss", blob: "Butterfly", blob4: "Mandala",
};

let cache = null, cacheKey = null;
/** All fixed-shape masks, de-duplicated, grouped by family. */
export function catalog(maxCells = 49, maxDim = 8) {
  if (cache && cacheKey === maxCells + "x" + maxDim) return cache;
  cacheKey = maxCells + "x" + maxDim; MAX_CELLS = maxCells; MAX_DIM = maxDim;
  cache = {};
  const seen = new Set();
  for (const [name, make] of Object.entries(families)) {
    cache[name] = [];
    for (const raw of make()) {
      const m = crop(raw);
      const n = cellCount(m);
      if (n < 3 || n > MAX_CELLS || m.length > MAX_DIM || m[0].length > MAX_DIM || !connected(m)) continue;
      const key = canonical(m);
      if (seen.has(key)) continue;
      seen.add(key);
      cache[name].push(m);
    }
  }
  return cache;
}

/** Random symmetric "blob"/"mandala"/"swiss" shapes (generated on demand). */
export function randomMask(kind, cellsTarget, rng) {
  const W = 7, H = 7;
  const target = Math.min(MAX_CELLS, Math.max(4, cellsTarget));
  const set = new Set();
  const add = (x, y) => {
    set.add(x + "," + y);
    set.add(W - 1 - x + "," + y);                                    // mirror left/right (all kinds)
    if (kind === "blob4") { set.add(x + "," + (H - 1 - y)); set.add(W - 1 - x + "," + (H - 1 - y)); } // + up/down
  };
  if (kind === "swiss") {
    const w = 5 + Math.floor(rng() * 3), h = 5 + Math.floor(rng() * 3);
    const m = Array.from({ length: h }, () => Array(w).fill("#"));
    let tries = 0;
    while (cellCount(m.map((r) => r.join(""))) > target && tries++ < 200) {
      const x = 1 + Math.floor(rng() * (w - 2)), y = 1 + Math.floor(rng() * (h - 2));
      const prev = [m[y][x], m[y][w - 1 - x]];
      m[y][x] = "."; m[y][w - 1 - x] = ".";
      if (!connected(m.map((r) => r.join("")))) { m[y][x] = prev[0]; m[y][w - 1 - x] = prev[1]; }
    }
    return crop(m.map((r) => r.join("")));
  }
  add(3, 3);
  let guard = 0;
  while (set.size < target && guard++ < 2000) {
    const arr = [...set];
    const [x, y] = arr[Math.floor(rng() * arr.length)].split(",").map(Number);
    const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rng() * 4)];
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
      add(nx, ny);
      if (set.size > target + 3) { /* symmetric add overshoot is fine */ }
    }
  }
  const m = grid(W, H, (x, y) => set.has(x + "," + y));
  const c = crop(m);
  return connected(c) ? c : null;
}
