// src/Game.js
import React, { useState, useEffect, useCallback, useRef } from "react";
import { levels as allLevels, worlds } from "./levelsData";
import Board from "./components/Board";
import GameInfo from "./components/GameInfo";
import GameControls from "./components/GameControls";
import { getHint, stepsBackToSolution } from "./lib/hints";
import { analyze } from "./lib/pegSolver.mjs";
import { play } from "./lib/sound";
import { clearAttempt, loadAttempt, saveAttempt } from "./lib/attempt";
import ShopModal from "./components/ShopModal";

// Hammer packs offered once the 5 free hammers (shared by the whole game, never refilled) run out.
// Hint packs offered once the 3 free hints (shared by the whole game, never refilled) run out.
export const HINT_PACKS = [
  { qty: 3, label: "Nudge" },
  { qty: 5, label: "Bright idea", tag: "Popular" },
  { qty: 10, label: "Genius", tag: "Best value" },
];

export const HAMMER_PACKS = [
  { qty: 3, label: "Handful" },
  { qty: 5, label: "Toolbox", tag: "Popular" },
  { qty: 10, label: "Crate", tag: "Best value" },
];
const DEAD_END_CHECK_MAX_PEGS = 16; // only run the "can this still be won?" check on boards the solver finishes instantly

/** 3 stars = no help, 2 = up to two helps, 1 = more. (Every solution takes exactly pegs-1 jumps, so move count can't rate a run.) */
export const starsFor = (assists) => (assists === 0 ? 3 : assists <= 2 ? 2 : 1);

function Game({
  currentLevelIndex,
  setCurrentLevelIndex,
  globalFreeUndosRemaining,
  onConsumeGlobalUndo,
  onPurchaseGlobalUndos,
  hammersAvailable, // the player's hammer wallet, shared by every level (from App.js)
  onConsumeHammer,
  onPurchaseHammers,
  hintsAvailable = 3, // the player's hint wallet, shared by every level (from App.js)
  onConsumeHint = () => true,
  onPurchaseHints = () => {},
  onLevelComplete, // (levelIndex, stars) => void
  onOpenMap,
  bestStars,
  onRequestStartOver = (action, startOver) => startOver(), // App asks for a life first
}) {
  const [currentLevelData, setCurrentLevelData] = useState(null);
  const [board, setBoard] = useState([]);
  const [selectedPeg, setSelectedPeg] = useState(null);
  const [pegsRemaining, setPegsRemaining] = useState(0);
  const [movesCount, setMovesCount] = useState(0);
  const [isGameWon, setIsGameWon] = useState(false);
  const [isGameLost, setIsGameLost] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [history, setHistory] = useState([]);
  const [showPurchaseUndoModal, setShowPurchaseUndoModal] = useState(false);
  const [isHammerModeActive, setIsHammerModeActive] = useState(false);
  const [showPurchaseHammerModal, setShowPurchaseHammerModal] = useState(false);
  const [showHintShop, setShowHintShop] = useState(false);
  const [hintMove, setHintMove] = useState(null);
  const [assists, setAssists] = useState(0); // undos + hammers + hints used on this attempt
  const [earnedStars, setEarnedStars] = useState(0);
  const [deadEnd, setDeadEnd] = useState(false);
  const reportedWin = useRef(false);

  const initializeLevel = useCallback((levelIdx) => {
    const level = allLevels[levelIdx];
    if (!level) {
      setFeedbackMessage("Error: Level data not found!");
      setCurrentLevelData(null);
      setBoard([]);
      return;
    }
    setCurrentLevelData(level);
    const initialBoard = level.boardSetup.map((row) => [...row]);
    setBoard(initialBoard);
    setPegsRemaining(initialBoard.flat().filter((cell) => cell === 2).length);
    setMovesCount(0);
    setSelectedPeg(null);
    setIsGameWon(false);
    setIsGameLost(false);
    setFeedbackMessage(level.description);
    setHistory([]);
    setShowPurchaseUndoModal(false);
    setIsHammerModeActive(false);
    setShowPurchaseHammerModal(false);
    setHintMove(null);
    setAssists(0);
    setEarnedStars(0);
    setDeadEnd(false);
    reportedWin.current = false;
    // Back to the board you left (after closing the game, or opening the map and coming back).
    const saved = loadAttempt(level.id);
    if (saved) {
      setBoard(saved.board.map((r) => [...r]));
      setPegsRemaining(saved.pegsRemaining);
      setMovesCount(saved.movesCount);
      setHistory(saved.history || []);
      setAssists(saved.assists || 0);
      setIsGameLost(!!saved.lost);
      setFeedbackMessage(saved.lost ? saved.message || "No more moves." : "Welcome back! Your board is just as you left it.");
    }
  }, []);

  // Save the board as you play, so a reload is never a free restart. A won (or untouched) level has nothing to keep.
  const started = movesCount > 0 || history.length > 0;
  useEffect(() => {
    if (!currentLevelData) return;
    if (isGameWon || !started) {
      clearAttempt();
      return;
    }
    saveAttempt({
      levelId: currentLevelData.id,
      board,
      pegsRemaining,
      movesCount,
      history,
      assists,
      lost: isGameLost,
      message: isGameLost ? feedbackMessage : undefined,
    });
  }, [currentLevelData, board, pegsRemaining, movesCount, history, assists, isGameLost, isGameWon, started, feedbackMessage]);

  useEffect(() => {
    if (currentLevelIndex < allLevels.length) {
      initializeLevel(currentLevelIndex);
    } else {
      setFeedbackMessage("Congratulations! You've completed all levels!");
      setIsGameWon(true);
      setCurrentLevelData(null);
      setBoard([]);
      setHistory([]);
      setIsHammerModeActive(false);
    }
  }, [currentLevelIndex, initializeLevel]);

  const canAnyPegMove = useCallback(() => {
    if (!board || board.length === 0) return false;
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[r].length; c++) {
        if (board[r][c] !== 2) continue;
        for (const [dr, dc] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
          if (board[r + dr]?.[c + dc] === 1 && board[r + dr / 2]?.[c + dc / 2] === 2) return true;
        }
      }
    }
    return false;
  }, [board]);

  // Win / loss detection
  useEffect(() => {
    if (!currentLevelData || board.length === 0 || isGameWon || isGameLost) return;
    const target = currentLevelData.targetPegsRemaining;
    const stars = currentLevelData.goalCells;
    if (pegsRemaining === target) {
      // Target reached: won if every star holds a peg. Any further jump would drop below the target, so otherwise it's over.
      if (stars.every(([r, c]) => board[r][c] === 2)) {
        setIsGameWon(true);
        setFeedbackMessage(`Level ${currentLevelData.id} Complete!`);
      } else {
        setIsGameLost(true);
        setFeedbackMessage(
          stars.length > 1 ? "So close! Each ★ needs a peg at the end." : "So close! The last peg has to finish on the ★."
        );
      }
    } else if (pegsRemaining < target) {
      setIsGameLost(true);
      setFeedbackMessage("Too few pegs left.");
    } else if (!canAnyPegMove()) {
      setIsGameLost(true);
      setFeedbackMessage("No more moves.");
    }
  }, [pegsRemaining, currentLevelData, board, canAnyPegMove, isGameWon, isGameLost]);

  // On win: rate the run, save it, celebrate (once)
  useEffect(() => {
    if (isGameWon && currentLevelData && !reportedWin.current) {
      reportedWin.current = true;
      const stars = starsFor(assists);
      setEarnedStars(stars);
      onLevelComplete?.(currentLevelIndex, stars);
      play("win");
    }
  }, [isGameWon, currentLevelData, assists, currentLevelIndex, onLevelComplete]);

  useEffect(() => {
    if (isGameLost) play("lose");
  }, [isGameLost]);

  // Gentle warning when the position can no longer be won (only where the solver answers instantly)
  useEffect(() => {
    setDeadEnd(false);
    if (!currentLevelData || isGameWon || isGameLost || history.length === 0) return undefined;
    if (pegsRemaining > DEAD_END_CHECK_MAX_PEGS) return undefined;
    const timer = setTimeout(() => {
      try {
        const res = analyze(board, {
          target: currentLevelData.targetPegsRemaining,
          goal: currentLevelData.goalCells.length ? currentLevelData.goalCells : null,
          maxStates: 60000,
          full: false,
        });
        if (!res.solved && !res.capped) setDeadEnd(true);
      } catch { /* ignore */ }
    }, 60);
    return () => clearTimeout(timer);
  }, [board, history.length, pegsRemaining, currentLevelData, isGameWon, isGameLost]);

  const handleCellClick = (row, col) => {
    if (isGameWon || isGameLost || !board[row] || board[row][col] === 0) return;
    if (board[row][col] === 3) {
      setFeedbackMessage("That's a rock: pegs can't land on it or jump over it.");
      setSelectedPeg(null);
      play("error");
      return;
    }

    if (isHammerModeActive) {
      if (board[row][col] !== 2) {
        setFeedbackMessage("Select a peg to hammer.");
        return;
      }
      if (!onConsumeHammer()) {
        setFeedbackMessage("No hammers left!");
        setIsHammerModeActive(false);
        setShowPurchaseHammerModal(true);
        return;
      }
      // A used hammer is gone for good: undoing the move restores the peg but not the hammer.
      setHistory((prev) => [...prev, { board: board.map((r) => [...r]), pegsRemaining, movesCount }]);
      const newBoard = board.map((r) => [...r]);
      newBoard[row][col] = 1;
      setBoard(newBoard);
      setPegsRemaining((prev) => prev - 1);
      setIsHammerModeActive(false);
      setAssists((a) => a + 1);
      const left = hammersAvailable - 1;
      setFeedbackMessage(
        left > 0 ? `Smash! ${left} hammer${left === 1 ? "" : "s"} left for the rest of the game.` : "Smash! That was your last hammer."
      );
      setSelectedPeg(null);
      play("hammer");
      return;
    }

    // Regular jump logic
    const cellValue = board[row][col];
    if (cellValue === 2) {
      setSelectedPeg({ row, col });
      setFeedbackMessage("Peg selected. Click an empty hole.");
      play("select");
    } else if (cellValue === 1 && selectedPeg) {
      const { row: fromRow, col: fromCol } = selectedPeg;
      const dRow = row - fromRow;
      const dCol = col - fromCol;
      if ((Math.abs(dRow) === 2 && dCol === 0) || (Math.abs(dCol) === 2 && dRow === 0)) {
        const jumpedRow = fromRow + dRow / 2;
        const jumpedCol = fromCol + dCol / 2;
        if (board[jumpedRow]?.[jumpedCol] === 2) {
          setHistory((prev) => [
            ...prev,
            { board: board.map((r) => [...r]), pegsRemaining, movesCount },
          ]);
          const newBoard = board.map((r) => [...r]);
          newBoard[fromRow][fromCol] = 1;
          newBoard[jumpedRow][jumpedCol] = 1;
          newBoard[row][col] = 2;
          setBoard(newBoard);
          setPegsRemaining((prev) => prev - 1);
          setMovesCount((prev) => prev + 1);
          setSelectedPeg(null);
          setFeedbackMessage("Nice jump!");
          play("jump");
        } else {
          setFeedbackMessage("Invalid jump path.");
          setSelectedPeg(null);
          play("error");
        }
      } else {
        setFeedbackMessage("Invalid jump distance.");
        setSelectedPeg(null);
        play("error");
      }
    } else {
      setSelectedPeg(null);
      if (cellValue === 1) setFeedbackMessage("Select a peg first.");
    }
  };

  const toggleHammerMode = () => {
    if (isGameWon || isGameLost) return;
    if (!isHammerModeActive && hammersAvailable === 0) {
      setShowPurchaseHammerModal(true);
      return;
    }
    const next = !isHammerModeActive;
    setIsHammerModeActive(next);
    setSelectedPeg(null);
    setFeedbackMessage(
      next
        ? `Hammer ready: tap a peg to smash it. (${hammersAvailable} left)`
        : "Hammer mode off."
    );
  };

  // A paid hint stays highlighted until the board actually changes (a jump, hammer or undo), not on a stray tap.
  useEffect(() => {
    setHintMove(null);
  }, [board]);

  const handleHint = () => {
    if (isGameWon || isGameLost || !currentLevelData) return;
    setIsHammerModeActive(false);
    setSelectedPeg(null);
    if (hintMove) {
      // the suggestion is still on the board: show it again, free
      setFeedbackMessage("Hint: jump the highlighted peg into the highlighted hole.");
      return;
    }
    if (hintsAvailable <= 0) {
      setShowHintShop(true);
      return;
    }
    setFeedbackMessage("Thinking…");
    // let the "Thinking…" paint before the (rarely slow) solver runs
    setTimeout(() => {
      const res = getHint(currentLevelData, board);
      if (res.status === "ok") {
        // a hint is only spent when it actually shows a move
        if (!onConsumeHint()) {
          setShowHintShop(true);
          return;
        }
        const left = hintsAvailable - 1;
        setHintMove(res.move);
        setAssists((a) => a + 1);
        setFeedbackMessage(
          `Hint: jump the highlighted peg into the highlighted hole. ${
            left > 0 ? `(${left} hint${left === 1 ? "" : "s"} left)` : "That was your last hint."
          }`
        );
        play("hint");
      } else {
        // off the planned line: say how far back the winning line is (it always exists, so this never fails on a fresh level)
        const back = stepsBackToSolution(currentLevelData, history.map((h) => h.board));
        if (back) {
          setFeedbackMessage(`You've left the winning line. Undo ${back} move${back > 1 ? "s" : ""} to get back on track.`);
        } else if (res.status === "dead-end") {
          setFeedbackMessage("This position can't be solved any more. Try Undo or Reset Level.");
        } else {
          setFeedbackMessage("I couldn't find a move from here. Try Undo or Reset Level.");
        }
        play("error");
      }
    }, 30);
  };

  const handleResetLevel = () => {
    if (!started || isGameWon) return initializeLevel(currentLevelIndex); // nothing to lose: free
    onRequestStartOver(isGameLost ? "Try again" : "Start this level over", () => {
      clearAttempt();
      initializeLevel(currentLevelIndex);
    });
  };

  const handleNextLevel = () => {
    if (currentLevelIndex < allLevels.length - 1) {
      setCurrentLevelIndex((prev) => prev + 1);
    } else {
      setFeedbackMessage("Congratulations! You've completed all levels!");
    }
  };

  const handleUndoMove = () => {
    if (isHammerModeActive) setIsHammerModeActive(false);
    if (history.length === 0) {
      setFeedbackMessage("No moves to undo.");
      return;
    }
    if (globalFreeUndosRemaining > 0) {
      if (onConsumeGlobalUndo()) {
        const lastState = history[history.length - 1];
        setBoard(lastState.board.map((r) => [...r]));
        setPegsRemaining(lastState.pegsRemaining);
        setMovesCount(lastState.movesCount);
        setHistory((prev) => prev.slice(0, -1));
        setSelectedPeg(null);
        setHintMove(null);
        setIsGameWon(false);
        setIsGameLost(false);
        setAssists((a) => a + 1);
        setFeedbackMessage("Last move undone.");
      }
    } else {
      setShowPurchaseUndoModal(true);
      setFeedbackMessage("Out of global free undos!");
    }
  };

  if (!currentLevelData && currentLevelIndex >= allLevels.length) {
    return (
      <div className="all-levels-complete">
        <h1>Amazing!</h1>
        <p>{feedbackMessage || "All levels complete!"}</p>
        <button onClick={() => setCurrentLevelIndex(0)}>Play Again</button>
      </div>
    );
  }
  if (!currentLevelData) {
    return <p className="feedback-message info">Loading level...</p>;
  }

  const feedbackClass = isGameWon ? "success" : isGameLost ? "error" : deadEnd ? "warning" : "info";
  const undoButtonText =
    globalFreeUndosRemaining > 0 ? `Undo (${globalFreeUndosRemaining})` : history.length > 0 ? "Get Undos" : "Undo";
  const shownMessage = deadEnd
    ? "No solution is possible from this position — try Undo or Reset Level."
    : feedbackMessage;

  return (
    <div className={`game-area ${isHammerModeActive ? "hammer-mode-active" : ""}`}>
      <GameInfo
        levelName={`Level ${currentLevelData.id}: ${currentLevelData.name}`}
        levelDescription={currentLevelData.description}
        worldName={`World ${currentLevelData.world + 1} · ${worlds[currentLevelData.world].name}`}
        tier={currentLevelData.difficulty}
        pegsRemaining={pegsRemaining}
        movesCount={movesCount}
      />
      <div className="powerup-controls">
        <div className="hammer-group">
          <button
            onClick={toggleHammerMode}
            className={`hammer-button ${isHammerModeActive ? "active" : ""} ${hammersAvailable === 0 ? "empty" : ""}`}
            disabled={isGameWon || isGameLost}
            aria-pressed={isHammerModeActive}
            aria-label={
              hammersAvailable > 0 ? `Hammer, ${hammersAvailable} left` : "Out of hammers, open the hammer shop"
            }
            title={hammersAvailable > 0 ? "Smash one peg" : "Get more hammers"}
          >
            <span aria-hidden="true">🔨</span>
            {hammersAvailable > 0 ? "Hammer" : "Get Hammers"}
            <span className="hammer-count" aria-hidden="true">{hammersAvailable}</span>
          </button>
          <button
            className="hammer-shop-button"
            onClick={() => setShowPurchaseHammerModal(true)}
            aria-label="Open hammer shop"
            title="Hammer shop"
          >
            +
          </button>
        </div>
        <button className="map-button" onClick={onOpenMap} title="Choose a level">
          🗺 Levels
        </button>
      </div>
      <Board
        boardState={board}
        selectedPeg={selectedPeg}
        onCellClick={handleCellClick}
        isHammerModeActive={isHammerModeActive}
        hintMove={hintMove}
        goalCells={currentLevelData.goalCells}
      />
      {isGameWon && (
        <div className="win-banner" role="status" aria-live="polite">
          <div className="win-stars" aria-label={`${earnedStars} of 3 stars`}>
            {[1, 2, 3].map((i) => (
              <span key={i} className={i <= earnedStars ? "on" : "off"} style={{ animationDelay: `${i * 0.15}s` }}>
                ★
              </span>
            ))}
          </div>
          {earnedStars < 3 && <small>Solve it without undos, hammers or hints for 3 stars.</small>}
          {bestStars > earnedStars && <small>Your best: {bestStars} ★</small>}
        </div>
      )}
      <GameControls
        onReset={handleResetLevel}
        resetLabel={isGameLost ? "Try Again" : "Reset Level"}
        resetCostsLife={started && !isGameWon}
        onUndo={handleUndoMove}
        canUndo={history.length > 0 && !isGameWon && !isGameLost}
        undoButtonText={undoButtonText}
        onHint={handleHint}
        hintsAvailable={hintsAvailable}
        canHint={!isGameWon && !isGameLost}
        onNextLevel={handleNextLevel}
        canGoNext={isGameWon}
        isGameWon={isGameWon}
        allLevelsCompleted={currentLevelIndex >= allLevels.length - 1 && isGameWon}
      />
      {shownMessage && (
        <p className={`feedback-message ${feedbackClass}`} aria-live="polite">
          {shownMessage}
        </p>
      )}
      {showPurchaseUndoModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Need Undos?</h3>
            <p>Out of global free undos.</p>
            <div className="modal-actions">
              <button
                onClick={() => {
                  onPurchaseGlobalUndos();
                  setShowPurchaseUndoModal(false);
                }}
                className="button-primary"
              >
                "Buy" Undos
              </button>
              <button onClick={() => setShowPurchaseUndoModal(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {showHintShop && (
        <ShopModal
          icon="💡"
          unit="hint"
          have={hintsAvailable}
          packs={HINT_PACKS}
          outText="You've used all your hints. They don't refill between levels, so grab a pack to see the next winning move."
          haveText="You have {have}. They're shared across every level and never refill on their own."
          onBuy={(qty) => {
            onPurchaseHints(qty);
            setShowHintShop(false);
            setFeedbackMessage(`+${qty} hints added! You now have ${hintsAvailable + qty}.`);
            play("win");
          }}
          onClose={() => setShowHintShop(false)}
        />
      )}
      {showPurchaseHammerModal && (
        <div className="modal-overlay" onClick={() => setShowPurchaseHammerModal(false)}>
          <div
            className="modal-content hammer-shop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hammer-shop-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="hammer-shop-icon" aria-hidden="true">🔨</div>
            <h3 id="hammer-shop-title">{hammersAvailable === 0 ? "Out of hammers!" : "Hammer shop"}</h3>
            <p>
              {hammersAvailable === 0
                ? "You've used all your hammers. They don't refill between levels, so grab a pack to keep smashing."
                : `You have ${hammersAvailable} hammer${hammersAvailable === 1 ? "" : "s"}. They're shared across every level and never refill on their own.`}
            </p>
            <div className="hammer-packs">
              {HAMMER_PACKS.map((pack) => (
                <button
                  key={pack.qty}
                  className="hammer-pack"
                  onClick={() => {
                    onPurchaseHammers(pack.qty);
                    setShowPurchaseHammerModal(false);
                    setFeedbackMessage(`+${pack.qty} hammers added! You now have ${hammersAvailable + pack.qty}.`);
                    play("win");
                  }}
                  aria-label={`Get ${pack.qty} hammers`}
                >
                  {pack.tag && <span className="hammer-pack-tag">{pack.tag}</span>}
                  <span className="hammer-pack-qty">×{pack.qty}</span>
                  <span className="hammer-pack-label">{pack.label}</span>
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button onClick={() => setShowPurchaseHammerModal(false)}>Not now</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Game;
