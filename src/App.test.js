import { render, screen, fireEvent } from "@testing-library/react";
import App from "./App";
import { levels, worlds } from "./levelsData";
import { analyze, findHint } from "./lib/pegSolver.mjs";
import { getHint, stepsBackToSolution } from "./lib/hints";
import { loadProgress } from "./lib/storage";
import { add, countdown, fullLives, parseLives, settle, spend } from "./lib/lives";

beforeEach(() => localStorage.clear());

describe("level data", () => {
  test("level 1 has 3 pegs; ids are sequential; worlds cover every level", () => {
    expect(levels.length).toBeGreaterThanOrEqual(100);
    expect(levels[0].boardSetup.flat().filter((v) => v === 2).length).toBe(3);
    expect(worlds[worlds.length - 1].to).toBe(levels.length);
    levels.forEach((l, i) => expect(l.id).toBe(i + 1));
  });

  test("every stored solution is legal and reaches the target", () => {
    for (const l of levels) {
      const b = l.boardSetup.map((r) => [...r]);
      for (const { from, over, to } of l.solution) {
        expect([b[from[0]][from[1]], b[over[0]][over[1]], b[to[0]][to[1]]]).toEqual([2, 2, 1]);
        b[from[0]][from[1]] = 1; b[over[0]][over[1]] = 1; b[to[0]][to[1]] = 2;
      }
      expect(b.flat().filter((v) => v === 2).length).toBe(l.targetPegsRemaining);
    }
  });
});

describe("solver + hints", () => {
  test("solves a small cross", () => {
    expect(analyze(levels[10].boardSetup).solved).toBe(true); // a mid-size board
  });
  test("detects an unsolvable position", () => {
    expect(findHint([[2, 1, 1, 2, 1, 1, 2]]).status).toBe("dead-end");
  });
  test("hint on a fresh level is the first stored move", () => {
    const l = levels[50];
    expect(getHint(l, l.boardSetup).move).toEqual(l.solution[0]);
  });
});

describe("hints on big boards", () => {
  test("peg counts never decrease and keep growing", () => {
    const pegs = levels.map((l) => l.boardSetup.flat().filter((v) => v === 2).length);
    pegs.forEach((n, i) => i && expect(n).toBeGreaterThanOrEqual(pegs[i - 1]));
    expect(pegs[0]).toBe(3);
    expect(Math.max(...pegs)).toBeGreaterThanOrEqual(30);
    expect(pegs[pegs.length - 1]).toBeGreaterThan(pegs[Math.floor(pegs.length / 2)]);
  });
  test("tells the player how many undos return to the winning line", () => {
    const l = levels[levels.length - 5];
    const b1 = l.boardSetup.map((r) => [...r]);
    const m = l.solution[0];
    const b2 = b1.map((r) => [...r]);
    b2[m.from[0]][m.from[1]] = 1; b2[m.over[0]][m.over[1]] = 1; b2[m.to[0]][m.to[1]] = 2;
    expect(stepsBackToSolution(l, [b1])).toBe(1);
    expect(stepsBackToSolution(l, [])).toBe(0);
  });
});

describe("progress", () => {
  test("an old v1 save does not crash the new level set", () => {
    localStorage.setItem("pegPuzzleCross_currentLevelIndex", "5");
    const p = loadProgress();
    expect(p.lastLevel).toBeGreaterThanOrEqual(0);
    expect(p.lastLevel).toBeLessThan(levels.length);
  });
});

describe("app", () => {
  test("starts on level 1 and opens the level map", () => {
    render(<App />);
    expect(screen.getByText(/Level 1:/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /Levels/ })[0]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(/Level 2, .*locked/)).toBeDisabled();
  });

  test("solving level 1 with its stored solution awards 3 stars and unlocks level 2", () => {
    render(<App />);
    const board = levels[0].boardSetup;
    const playable = [];
    board.forEach((row, r) => row.forEach((v, c) => v !== 0 && playable.push(`${r},${c}`)));
    const grid = () => screen.getAllByRole("button").filter((b) => /^(Peg|Empty hole|Selected)/.test(b.getAttribute("aria-label") || ""));
    const cellAt = ([r, c]) => grid()[playable.indexOf(`${r},${c}`)];
    for (const { from, to } of levels[0].solution) {
      fireEvent.click(cellAt(from));
      fireEvent.click(cellAt(to));
    }
    expect(screen.getByText(/Level 1 Complete!/)).toBeInTheDocument();
    expect(screen.getByLabelText("3 of 3 stars")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("pegPuzzleCross_progress_v2")).stars[1]).toBe(3);
  });
});

describe("hammers: 5 for the whole game, never refilled", () => {
  const hammerBtn = () => screen.getByRole("button", { name: /^(Hammer, \d+ left|Out of hammers)/ });
  const smashFirstPeg = () => {
    fireEvent.click(hammerBtn());
    fireEvent.click(screen.getAllByRole("button").find((b) => /^Peg/.test(b.getAttribute("aria-label") || "")));
  };
  const saved = () => localStorage.getItem("pegPuzzleCross_hammers");

  test("starts with 5, a used hammer stays used after Reset Level", () => {
    render(<App />);
    expect(hammerBtn()).toHaveAccessibleName("Hammer, 5 left");
    smashFirstPeg();
    expect(hammerBtn()).toHaveAccessibleName("Hammer, 4 left");
    expect(saved()).toBe("4");
    fireEvent.click(screen.getByRole("button", { name: /^(Reset Level|Try Again)/ }));
    fireEvent.click(screen.getByRole("button", { name: /Use 1 ♥ and start over/ }));
    expect(hammerBtn()).toHaveAccessibleName("Hammer, 4 left");
  });

  test("undo does not give the hammer back", () => {
    render(<App />);
    smashFirstPeg();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(hammerBtn()).toHaveAccessibleName("Hammer, 4 left");
  });

  test("the count survives a reload", () => {
    localStorage.setItem("pegPuzzleCross_hammers", "2");
    render(<App />);
    expect(hammerBtn()).toHaveAccessibleName("Hammer, 2 left");
  });

  test("at 0 the hammer opens the shop, and buying a pack adds to the wallet", () => {
    localStorage.setItem("pegPuzzleCross_hammers", "0");
    render(<App />);
    fireEvent.click(hammerBtn());
    expect(screen.getByRole("dialog", { name: "Out of hammers!" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Get 5 hammers" }));
    expect(hammerBtn()).toHaveAccessibleName("Hammer, 5 left");
    expect(saved()).toBe("5");
  });

  test("an old save keeps its bought hammers on top of the 5", () => {
    localStorage.setItem("pegPuzzleCross_purchasedHammers", "3");
    render(<App />);
    expect(hammerBtn()).toHaveAccessibleName("Hammer, 8 left");
  });
});

describe("star levels (101+): the last peg must finish on the ★", () => {
  const stars = levels.filter((l) => l.goalCell);

  test("levels 101-120 are star levels and each stored solution ends on its star", () => {
    expect(stars.length).toBeGreaterThanOrEqual(20);
    expect(stars[0].id).toBe(101);
    expect(stars[0].description).toMatch(/New rule/);
    for (const l of stars) {
      const b = l.boardSetup.map((r) => [...r]);
      for (const { from, over, to } of l.solution) {
        b[from[0]][from[1]] = 1; b[over[0]][over[1]] = 1; b[to[0]][to[1]] = 2;
      }
      expect(b[l.goalCell[0]][l.goalCell[1]]).toBe(2);
    }
  });

  test("the solver honours the star", () => {
    expect(analyze([[2, 2, 1]], { goal: [0, 2] }).solved).toBe(true);
    expect(analyze([[2, 2, 1]], { goal: [0, 0] }).solved).toBe(false);
    expect(findHint([[1, 2, 2, 1]], { goal: [0, 0] }).move.to).toEqual([0, 0]);
  });

  test("level 101 shows the star and solving it onto the star wins", () => {
    localStorage.setItem("pegPuzzleCross_progress_v2", JSON.stringify({ stars: {}, maxUnlocked: 100, lastLevel: 100, sound: false }));
    render(<App />);
    const l = levels[100];
    expect(screen.getByText(/Level 101:/)).toBeInTheDocument();
    expect(screen.getByText("Grandmaster")).toBeInTheDocument();
    expect(screen.getByLabelText(/star: a peg must finish here/)).toBeInTheDocument();
    const playable = [];
    l.boardSetup.forEach((row, r) => row.forEach((v, c) => v !== 0 && playable.push(`${r},${c}`)));
    const grid = () => screen.getAllByRole("button").filter((b) => /^(Peg|Empty hole|Selected)/.test(b.getAttribute("aria-label") || ""));
    const cellAt = ([r, c]) => grid()[playable.indexOf(`${r},${c}`)];
    for (const { from, to } of l.solution) {
      fireEvent.click(cellAt(from));
      fireEvent.click(cellAt(to));
    }
    expect(screen.getByText(/Level 101 Complete!/)).toBeInTheDocument();
  });
});

describe("rock levels (121+): no landing on or jumping over rocks", () => {
  const rocky = levels.filter((l) => l.boardSetup.some((row) => row.includes(3)));

  test("levels 121-140 have rocks and a star, and the stored solution never touches a rock", () => {
    expect(rocky.length).toBeGreaterThanOrEqual(20);
    expect(rocky[0].id).toBe(121);
    expect(rocky[0].description).toMatch(/rocks/);
    for (const l of rocky) {
      expect(l.goalCell).not.toBeNull();
      for (const { from, over, to } of l.solution) {
        for (const [r, c] of [from, over, to]) expect(l.boardSetup[r][c]).not.toBe(3);
      }
    }
  });

  test("the solver treats a rock as blocked", () => {
    expect(analyze([[2, 2, 3]]).solved).toBe(false); // can't land on a rock
    expect(analyze([[2, 3, 2, 1]]).solved).toBe(false); // can't jump over a rock
    expect(analyze([[3, 2, 2, 1]]).solved).toBe(true); // rocks elsewhere don't matter
  });

  test("level 121 shows rocks, tapping one explains it, and the stored solution wins", () => {
    localStorage.setItem("pegPuzzleCross_progress_v2", JSON.stringify({ stars: {}, maxUnlocked: 120, lastLevel: 120, sound: false }));
    render(<App />);
    const l = levels[120];
    expect(screen.getByText(/Level 121:/)).toBeInTheDocument();
    const rocks = screen.getAllByRole("img", { name: "Rock" });
    expect(rocks.length).toBe(l.boardSetup.flat().filter((v) => v === 3).length);
    fireEvent.click(rocks[0]);
    expect(screen.getByText(/That's a rock/)).toBeInTheDocument();
    const playable = [];
    l.boardSetup.forEach((row, r) => row.forEach((v, c) => (v === 1 || v === 2) && playable.push(`${r},${c}`)));
    const grid = () => screen.getAllByRole("button").filter((b) => /^(Peg|Empty hole|Selected)/.test(b.getAttribute("aria-label") || ""));
    const cellAt = ([r, c]) => grid()[playable.indexOf(`${r},${c}`)];
    for (const { from, to } of l.solution) {
      fireEvent.click(cellAt(from));
      fireEvent.click(cellAt(to));
    }
    expect(screen.getByText(/Level 121 Complete!/)).toBeInTheDocument();
  });
});

describe("lives: starting a level over costs 1, they refill every 30 minutes", () => {
  const T0 = 1_800_000_000_000;
  const MIN = 60 * 1000;

  test("spend, refill and buy", () => {
    let s = fullLives();
    s = spend(s, T0);
    expect(s).toEqual({ lives: 2, refillAt: T0 + 30 * MIN });
    s = spend(s, T0 + 5 * MIN); // the clock keeps running from the first life
    expect(s).toEqual({ lives: 1, refillAt: T0 + 30 * MIN });
    expect(countdown(s, T0 + 5 * MIN)).toBe("25:00");
    expect(settle(s, T0 + 31 * MIN)).toEqual({ lives: 2, refillAt: T0 + 60 * MIN });
    expect(settle(s, T0 + 5 * 60 * MIN)).toEqual({ lives: 3, refillAt: null }); // never above 3 by waiting
    s = spend(s, T0); // 1 -> 0
    expect(s.lives).toBe(0);
    expect(spend(s, T0)).toBeNull();
    expect(add(s, 10, T0).lives).toBe(10); // bought lives can go above 3
    expect(parseLives("garbage")).toEqual(fullLives());
  });

  const pegs = () => screen.getAllByRole("button").filter((b) => /^Peg/.test(b.getAttribute("aria-label") || ""));
  const livesBtn = () => screen.getByRole("button", { name: /^\d+ li(fe|ves)/ });
  const playFirstMoveOfLevel1 = () => {
    // level 1 solution step 1, using the board's own buttons
    const l = levels[0];
    const playable = [];
    l.boardSetup.forEach((row, r) => row.forEach((v, c) => (v === 1 || v === 2) && playable.push(`${r},${c}`)));
    const grid = screen.getAllByRole("button").filter((b) => /^(Peg|Empty hole|Selected)/.test(b.getAttribute("aria-label") || ""));
    const at = ([r, c]) => grid[playable.indexOf(`${r},${c}`)];
    fireEvent.click(at(l.solution[0].from));
    fireEvent.click(screen.getAllByRole("button").filter((b) => /^(Peg|Empty hole|Selected)/.test(b.getAttribute("aria-label") || ""))[playable.indexOf(`${l.solution[0].to[0]},${l.solution[0].to[1]}`)]);
  };

  test("Reset on a fresh board is free; after a move it asks and uses a life", () => {
    render(<App />);
    expect(livesBtn()).toHaveAccessibleName("3 lives");
    fireEvent.click(screen.getByRole("button", { name: "Reset Level" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    playFirstMoveOfLevel1();
    fireEvent.click(screen.getByRole("button", { name: /\(uses 1 life\)/ }));
    expect(screen.getByRole("dialog", { name: /Start this level over\?/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep playing" }));
    expect(livesBtn()).toHaveAccessibleName("3 lives");
    fireEvent.click(screen.getByRole("button", { name: /\(uses 1 life\)/ }));
    fireEvent.click(screen.getByRole("button", { name: /Use 1 ♥ and start over/ }));
    expect(livesBtn().getAttribute("aria-label")).toMatch(/^2 lives, next in 30:00/);
    expect(pegs().length).toBe(levels[0].boardSetup.flat().filter((v) => v === 2).length); // fresh board
  });

  test("with no lives left, starting over opens the shop instead", () => {
    localStorage.setItem("pegPuzzleCross_lives", JSON.stringify({ lives: 0, refillAt: Date.now() + 10 * MIN }));
    render(<App />);
    playFirstMoveOfLevel1();
    fireEvent.click(screen.getByRole("button", { name: /\(uses 1 life\)/ }));
    expect(screen.getByRole("dialog", { name: "Out of lives" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Get 3 lives" }));
    // bought: back to the start-over question
    expect(screen.getByRole("dialog", { name: /Start this level over\?/ })).toBeInTheDocument();
  });

  test("closing the game mid-level is not a free restart: the board comes back", () => {
    const { unmount } = render(<App />);
    playFirstMoveOfLevel1();
    const before = pegs().length;
    unmount();
    render(<App />);
    expect(pegs().length).toBe(before);
    expect(screen.getByText(/Welcome back/)).toBeInTheDocument();
  });

  test("leaving a started level from the map uses a life", () => {
    localStorage.setItem("pegPuzzleCross_progress_v2", JSON.stringify({ stars: { 1: 3 }, maxUnlocked: 1, lastLevel: 0, sound: false }));
    render(<App />);
    playFirstMoveOfLevel1();
    fireEvent.click(screen.getAllByRole("button", { name: /Levels/ })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Level 2\b/ }));
    expect(screen.getByRole("dialog", { name: /Leave this level\?/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Use 1 ♥ and start over/ }));
    expect(screen.getByText(/Level 2:/)).toBeInTheDocument();
    expect(livesBtn().getAttribute("aria-label")).toMatch(/^2 lives/);
  });
});

describe("twin stars (141+): finish with 2 pegs, one on each ★", () => {
  const twins = levels.filter((l) => l.goalCells.length === 2);

  test("levels 141-160 are twin-star levels with rocks, and each stored solution ends on both stars", () => {
    expect(twins.length).toBeGreaterThanOrEqual(20);
    expect(twins[0].id).toBe(141);
    expect(twins[0].description).toMatch(/twin stars/);
    for (const l of twins) {
      expect(l.targetPegsRemaining).toBe(2);
      expect(l.boardSetup.some((row) => row.includes(3))).toBe(true);
      const b = l.boardSetup.map((r) => [...r]);
      for (const { from, over, to } of l.solution) {
        b[from[0]][from[1]] = 1; b[over[0]][over[1]] = 1; b[to[0]][to[1]] = 2;
      }
      expect(b.flat().filter((v) => v === 2).length).toBe(2);
      for (const [r, c] of l.goalCells) expect(b[r][c]).toBe(2);
    }
  });

  test("the solver needs a peg on every star, and wins as soon as both are filled", () => {
    // two pegs already on both stars, with a jump still possible: that's a win, not "keep going"
    expect(analyze([[2, 2, 1]], { target: 2, goal: [[0, 0], [0, 1]] }).solved).toBe(true);
    expect(analyze([[2, 2, 1, 2]], { target: 2, goal: [[0, 2], [0, 3]] }).solved).toBe(true);
    expect(analyze([[2, 2, 1, 2]], { target: 2, goal: [[0, 0], [0, 3]] }).solved).toBe(false);
  });

  test("level 141 shows two stars, and the stored solution wins", () => {
    localStorage.setItem("pegPuzzleCross_progress_v2", JSON.stringify({ stars: {}, maxUnlocked: 140, lastLevel: 140, sound: false }));
    render(<App />);
    const l = levels[140];
    expect(screen.getByText(/Level 141:/)).toBeInTheDocument();
    expect(screen.getByText("Legend")).toBeInTheDocument();
    expect(screen.getAllByLabelText(/star: a peg must finish here/).length).toBe(2);
    const playable = [];
    l.boardSetup.forEach((row, r) => row.forEach((v, c) => (v === 1 || v === 2) && playable.push(`${r},${c}`)));
    const grid = () => screen.getAllByRole("button").filter((b) => /^(Peg|Empty hole|Selected)/.test(b.getAttribute("aria-label") || ""));
    const cellAt = ([r, c]) => grid()[playable.indexOf(`${r},${c}`)];
    for (const { from, to } of l.solution) {
      fireEvent.click(cellAt(from));
      fireEvent.click(cellAt(to));
    }
    expect(screen.getByText(/Level 141 Complete!/)).toBeInTheDocument();
  });
});

describe("hints: 3 for the whole game, then the hint shop", () => {
  const hintBtn = () => screen.getByRole("button", { name: /^(Hint, \d+ left|Out of hints)/ });
  const cells = () => screen.getAllByRole("button").filter((b) => /^(Peg|Empty hole|Selected)/.test(b.getAttribute("aria-label") || ""));

  test("a hint that shows a move uses one; tapping again or tapping a peg doesn't", async () => {
    render(<App />);
    expect(hintBtn()).toHaveAccessibleName("Hint, 3 left");
    fireEvent.click(hintBtn());
    await screen.findByText(/2 hints left/);
    expect(hintBtn()).toHaveAccessibleName("Hint, 2 left");
    expect(localStorage.getItem("pegPuzzleCross_hints")).toBe("2");
    fireEvent.click(cells()[0]); // a stray tap keeps the paid highlight
    fireEvent.click(hintBtn()); // same suggestion again: free
    expect(hintBtn()).toHaveAccessibleName("Hint, 2 left");
  });

  test("no move to show (off the winning line) costs nothing", async () => {
    // find the first level with an opening jump that can't be won from but still leaves moves
    let found = null;
    for (const [i, l] of levels.slice(0, 40).entries()) {
      const b = l.boardSetup;
      b.forEach((row, r) => row.forEach((v, c) => {
        for (const [dr, dc] of [[0, 2], [0, -2], [2, 0], [-2, 0]]) {
          if (found || v !== 2 || b[r + dr]?.[c + dc] !== 1 || b[r + dr / 2]?.[c + dc / 2] !== 2) continue;
          const n = b.map((x) => [...x]);
          n[r][c] = 1; n[r + dr / 2][c + dc / 2] = 1; n[r + dr][c + dc] = 2;
          const a = analyze(n);
          if (!a.solved && a.states > 1) found = { i, from: [r, c], to: [r + dr, c + dc] };
        }
      }));
      if (found) break;
    }
    expect(found).not.toBeNull();
    localStorage.setItem("pegPuzzleCross_progress_v2", JSON.stringify({ stars: {}, maxUnlocked: found.i, lastLevel: found.i, sound: false }));
    render(<App />);
    const l = levels[found.i];
    const playable = [];
    l.boardSetup.forEach((row, r) => row.forEach((v, c) => (v === 1 || v === 2) && playable.push(`${r},${c}`)));
    fireEvent.click(cells()[playable.indexOf(found.from.join(","))]);
    fireEvent.click(cells()[playable.indexOf(found.to.join(","))]);
    fireEvent.click(hintBtn());
    await screen.findByText(/winning line|can't be solved|couldn't find|No solution is possible/);
    expect(hintBtn()).toHaveAccessibleName("Hint, 3 left");
  });

  test("at 0 the button opens the hint shop, and buying adds to the count", () => {
    localStorage.setItem("pegPuzzleCross_hints", "0");
    render(<App />);
    fireEvent.click(hintBtn());
    expect(screen.getByRole("dialog", { name: "Out of hints!" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Get 5 hints" }));
    expect(hintBtn()).toHaveAccessibleName("Hint, 5 left");
    expect(localStorage.getItem("pegPuzzleCross_hints")).toBe("5");
  });
});
