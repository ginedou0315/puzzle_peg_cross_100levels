// tools/glyphs.mjs — the "pictures" that levels are drawn with.
// A picture is an array of strings: '#' = peg, '.' = empty.
import { symmetries, canonical } from "./shapes.mjs";

// ---- 5x7 pixel font: letters and digits ----
const F = (s) => s.split("/");
export const FONT = {
  A: F(".###./#...#/#...#/#####/#...#/#...#/#...#"), B: F("####./#...#/#...#/####./#...#/#...#/####."),
  C: F(".###./#...#/#..../#..../#..../#...#/.###."), D: F("####./#...#/#...#/#...#/#...#/#...#/####."),
  E: F("#####/#..../#..../####./#..../#..../#####"), F: F("#####/#..../#..../####./#..../#..../#...."),
  G: F(".###./#...#/#..../#.###/#...#/#...#/.####"), H: F("#...#/#...#/#...#/#####/#...#/#...#/#...#"),
  I: F("#####/..#../..#../..#../..#../..#../#####"), J: F("..###/...#./...#./...#./...#./#..#./.##.."),
  K: F("#...#/#..#./#.#../##.../#.#../#..#./#...#"), L: F("#..../#..../#..../#..../#..../#..../#####"),
  M: F("#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#"), N: F("#...#/##..#/#.#.#/#..##/#...#/#...#/#...#"),
  O: F(".###./#...#/#...#/#...#/#...#/#...#/.###."), P: F("####./#...#/#...#/####./#..../#..../#...."),
  Q: F(".###./#...#/#...#/#...#/#.#.#/#..#./.##.#"), R: F("####./#...#/#...#/####./#.#../#..#./#...#"),
  S: F(".####/#..../#..../.###./....#/....#/####."), T: F("#####/..#../..#../..#../..#../..#../..#.."),
  U: F("#...#/#...#/#...#/#...#/#...#/#...#/.###."), V: F("#...#/#...#/#...#/#...#/#...#/.#.#./..#.."),
  W: F("#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#"), X: F("#...#/#...#/.#.#./..#../.#.#./#...#/#...#"),
  Y: F("#...#/#...#/.#.#./..#../..#../..#../..#.."), Z: F("#####/....#/...#./..#../.#.../#..../#####"),
  0: F(".###./#...#/#..##/#.#.#/##..#/#...#/.###."), 1: F("..#../.##../..#../..#../..#../..#../.###."),
  2: F(".###./#...#/....#/...#./..#../.#.../#####"), 3: F("#####/...#./..#../...#./....#/#...#/.###."),
  4: F("...#./..##./.#.#./#..#./#####/...#./...#."), 5: F("#####/#..../####./....#/....#/#...#/.###."),
  6: F("..##./.#.../#..../####./#...#/#...#/.###."), 7: F("#####/....#/...#./..#../.#.../.#.../.#..."),
  8: F(".###./#...#/#...#/.###./#...#/#...#/.###."), 9: F(".###./#...#/#...#/.####/....#/...#./.##.."),
};

// ---- polyominoes: every free shape of 2..8 cells (these become the tutorial boards) ----
const norm = (cells) => {
  const mr = Math.min(...cells.map((c) => c[0])), mc = Math.min(...cells.map((c) => c[1]));
  const H = Math.max(...cells.map((c) => c[0])) - mr + 1, W = Math.max(...cells.map((c) => c[1])) - mc + 1;
  const g = Array.from({ length: H }, () => Array(W).fill("."));
  cells.forEach(([r, c]) => (g[r - mr][c - mc] = "#"));
  return g.map((r) => r.join(""));
};
export function polyominoes(maxSize = 8) {
  const out = {};
  let level = new Map([[canonical(["#"]), ["#"]]]);
  for (let size = 2; size <= maxSize; size++) {
    const next = new Map();
    for (const rows of level.values()) {
      const cells = [];
      rows.forEach((row, r) => [...row].forEach((ch, c) => ch === "#" && cells.push([r + 1, c + 1])));
      const have = new Set(cells.map(String));
      for (const [r, c] of cells) for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = [r + dr, c + dc];
        if (have.has(String(k))) continue;
        const shape = norm([...cells, k]);
        const key = canonical(shape);
        if (!next.has(key)) next.set(key, shape);
      }
    }
    out[size] = [...next.values()];
    level = next;
  }
  return out;
}

export const POLY_NAMES = {
  2: ["Domino"], 3: ["Tromino I", "Tromino L"],
  4: ["Tetromino I", "Tetromino O", "Tetromino T", "Tetromino S", "Tetromino L"],
};

// ---- fill patterns applied to a mask (a filled shape) ----
export const PATTERNS = {
  Solid: () => true,
  "Checker": (r, c) => (r + c) % 2 === 0,
  "Checker II": (r, c) => (r + c) % 2 === 1,
  "Stripes": (r) => r % 2 === 0,
  "Pillars": (r, c) => c % 2 === 0,
  "Lattice": (r, c) => r % 2 === 0 || c % 2 === 0,
  "Outline": (r, c, edge) => edge,
  "Core": (r, c, edge) => !edge,
  "Wide Checker": (r, c) => ((r >> 1) + (c >> 1)) % 2 === 0,
  "Zigzag": (r, c) => (r + c) % 3 === 0,
  "Bands": (r, c) => (r + c) % 3 !== 0,
  "Crosshatch": (r, c) => r % 3 === 1 || c % 3 === 1,
  "Double Rows": (r) => r % 3 !== 2,
  "Double Columns": (r, c) => c % 3 !== 2,
};

/** Apply a pattern to a mask -> peg picture (same size as mask). */
export function fillMask(mask, pattern) {
  const h = mask.length, w = mask[0].length;
  const isCell = (r, c) => mask[r]?.[c] === "#";
  return mask.map((row, r) => [...row].map((ch, c) => {
    if (ch !== "#") return ".";
    const edge = ![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dr, dc]) => isCell(r + dr, c + dc));
    return pattern(r, c, edge) ? "#" : ".";
  }).join(""));
}
export { symmetries };
