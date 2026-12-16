// tools/verify-levels.mjs — independent audit of src/levels.generated.json
//   node tools/verify-levels.mjs
// Replays every stored solution from scratch and checks ids, shapes, uniqueness, star goals and the difficulty rule.
import { readFileSync } from "fs";
import { canonical } from "./shapes.mjs";
const ALPHA = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";
const { worlds, levels } = JSON.parse(readFileSync("src/levels.generated.json", "utf8"));
let bad = 0; const seen = new Map(); let minP = 99, maxP = 0;
levels.forEach((l, i) => {
  const fail = (m) => { bad++; console.log(`level ${i + 1} (${l.n}): ${m}`); };
  const b = l.r.map((row) => [...row].map(Number));
  const w = b[0].length;
  if (b.some((r) => r.length !== w)) return fail("ragged rows");
  const pegs = b.flat().filter((v) => v === 2).length;
  minP = Math.min(minP, pegs); maxP = Math.max(maxP, pegs);
  const target = l.t ?? 1;
  for (let k = 0; k < l.s.length; k += 4) {
    const f = ALPHA.indexOf(l.s[k]) * 64 + ALPHA.indexOf(l.s[k + 1]), t = ALPHA.indexOf(l.s[k + 2]) * 64 + ALPHA.indexOf(l.s[k + 3]);
    const [fr, fc, tr, tc] = [Math.floor(f / w), f % w, Math.floor(t / w), t % w];
    const [or, oc] = [(fr + tr) / 2, (fc + tc) / 2];
    const straight = (fr === tr && Math.abs(fc - tc) === 2) || (fc === tc && Math.abs(fr - tr) === 2);
    if (!straight || b[fr]?.[fc] !== 2 || b[or]?.[oc] !== 2 || b[tr]?.[tc] !== 1) return fail(`illegal move ${k / 4 + 1}`);
    b[fr][fc] = 1; b[or][oc] = 1; b[tr][tc] = 2;
  }
  const left = b.flat().filter((v) => v === 2).length;
  if (left !== target) fail(`ends with ${left} pegs, target ${target}`);
  for (const gi of l.g === undefined ? [] : [].concat(l.g)) {
    if (b[Math.floor(gi / w)]?.[gi % w] !== 2) fail("star level: the solution does not finish with a peg on every star");
  }
  // added packs must never get easier: more pegs, or the same pegs with a tighter endgame (k)
  const before = levels[i - 1];
  if (l.x && before?.x) {
    const pb = before.r.join("").split("").filter((c) => c === "2").length;
    if (pb > pegs || (pb === pegs && !(l.k < before.k))) fail("easier than the level before");
  }
  const key = canonical(l.r);
  if (seen.has(key)) fail(`duplicate of level ${seen.get(key)}`); else seen.set(key, i + 1);
});
console.log(`${levels.length} levels, ${worlds.length} worlds, pegs ${minP}-${maxP}: ${bad ? bad + " PROBLEMS" : "ALL SOLVABLE, ALL UNIQUE"}`);
process.exit(bad ? 1 : 0);
