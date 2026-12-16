# Peg Puzzle World

A peg-solitaire puzzle game (React + Capacitor). Jump a peg orthogonally over an adjacent peg into an empty hole to
remove it; clear the board down to a single peg. **Every level is verified solvable.**

## The level curve (current build: 160 levels, 32 worlds of 5)
- **Level 1 has 3 pegs.** The peg count then rises steadily to **34 pegs at level 100** and never goes down.
- **Every world has its own pattern** (shown on the level map): Elbow → Broken shapes → Bands → Tee → Double Columns →
  Butterfly → Double Rows → Bridge → Wide Checker → Elbow → Lattice → Mandala → Mirror → Fortress → Spin → Windows →
  Octagon → Crossboard → Ring → Mirror boards.
- Small peg counts sit on small boards; later levels grow to 9×9 boards.
- No two levels share the same peg picture (empty padding ignored).
- Preview of every level: run `python3 tools/render-preview.py .` (writes `levels-1-50.png`, `levels-51-100.png`).

## Expansion packs (levels 101+)
Packs are listed in `tools/expansions.json` and appended after the base game by `npm run levels:extend`.
Levels 1–100 never change, so saved progress and stars stay put.
- **Levels 101–120 (worlds 21–24: Aurora, Reef, Tundra, Bazaar) — ★ Star rule:** the last peg must finish on the
  marked hole. 35 → 40 pegs, Grandmaster tier.
- **Levels 121–140 (worlds 25–28: Observatory, Archipelago, Ember, Mirage) — Rocks + ★:** rocks are blocked holes
  (`3` in the rows) that no peg can land on or jump over. 2 → 4 rocks per level, 41 → 46 pegs. Rocks only go on holes
  the stored solution never uses, each on the hole that makes random play jam the most.
- **Levels 141–160 (worlds 29–32: Comet, Lighthouse, Thunderbird, Eclipse) — ★★ Twin stars + rocks:** finish with
  2 pegs, one on each star (`t: 2`, `g` is a list). 47 → 51 pegs, 4 rocks, Legend tier. A level is won the moment the
  target number of pegs is left and every star holds one (for 1-peg levels this is the classic rule).
- Board pools for 41+ pegs: `pool-big5.json` (41–46) and `pool-big6.json` (47–51). Boards up to 9×9 top out around
  51 pegs, so later packs need new rules or bigger boards. `levels:extend` takes about 15 minutes.
- **Difficulty always goes up.** The peg count never drops, and among levels with the same peg count each one has a
  tighter endgame (a smaller share of positions near the end can still be won). `extend-levels.mjs` refuses to write
  levels that break this, and `verify-levels.mjs` checks it again before every build.
- To add the next pack: append it to `tools/expansions.json`, run `npm run levels:extend && npm run levels:verify`.

### Scaling up to 1000 levels
Edit `tools/config.json`:
```json
{ "levels": 1000, "perWorld": 50, "startPegs": 3, "endPegs": 50, "includeHandmade": false }
```
then `npm run levels:build && npm run levels:verify`. (For 1000 levels, generate extra big boards first:
`node tools/generate-big.mjs --seed 5 --count 120000 --minpegs 30 --maxpegs 56 --tag big5`.)
Set `"includeHandmade": true` to slot your 36 original levels back in by peg count.

## Features
- Level map with world tabs, locks and star ratings (levels unlock in order).
- **Stars:** 3 = solved with no help, 2 = up to two helps, 1 = more. *Helps* = undo, hammer, hint.
- **Hint button:** next move of a winning line; if you strayed it finds a way on or tells you how many undos return to the
  winning line. **Dead-end warning** on boards of ≤ 16 pegs.
- Undo, restart, hammer power-up, progress saved in the browser, sound (mute toggle), win animation, responsive board,
  keyboard + screen-reader support, reduced-motion support, offline play.
- Colourful, playful theme (CSS variables in the `v3 THEME` block at the end of `src/App.css`).

## Run it
```bash
npm install
npm start            # http://localhost:3000   (add ?unlockAll to the URL to jump to any level)
npm test
npm run build        # also re-verifies all levels first
```

## Deploy to GitHub Pages
`.github/workflows/deploy.yml` builds and publishes on every push to `master`.
One-time: **Settings → Pages → Build and deployment → Source: GitHub Actions.**

## Android / iOS (Capacitor)
```bash
npm run build && npx cap sync && npx cap open android   # or ios
```

## How levels are made
The rules are standard peg solitaire. Difficulty comes from more pegs on bigger boards.
- `tools/generate-levels.mjs` builds *pictures made of pegs* (polyominoes, shapes filled with Checker, Stripes, Lattice,
  Zigzag… patterns, symmetric butterflies/mandalas); a solver keeps only boards that can really be won.
- `tools/generate-big.mjs` builds large symmetric boards (Octagon, Fortress, Crossboard, Windows, Ring…) by playing
  **backwards** from a solved position, so a winning line is guaranteed.
- `tools/build-levels.mjs` assembles the game from those pools using `tools/config.json`: one straight peg ramp,
  one auto-chosen pattern per world, rising difficulty, small boards for small peg counts.
- `tools/verify-levels.mjs` replays every stored solution and rejects duplicates (including rotated/mirrored copies);
  it runs before every build.

`npm run levels` regenerates all pools (≈ 10 minutes), then builds and verifies.

## Project layout
```
src/levels.generated.json   the levels (built by tools/)          src/levelsData.js   decodes them for the game
src/lib/pegSolver.mjs       solver used by hints + generators      src/components/LevelMap.js   world / level picker
tools/config.json           level count, start/end pegs            tools/out/   candidate pools
```
