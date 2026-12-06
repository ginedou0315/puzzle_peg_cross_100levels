// src/Game.js
import React, { useState, useEffect, useCallback, useRef } from "react";
import { levels as allLevels, worlds } from "./levelsData";
import Board from "./components/Board";
import GameInfo from "./components/GameInfo";
import GameControls from "./components/GameControls";
import { getHint, stepsBackToSolution } from "./lib/hints";
import { analyze } from "./lib/pegSolver.mjs";
import { play } from "./lib/sound";

const LEVEL_ATTEMPT_FREE_HAMMERS = 3; // Free hammers per level attempt
const DEAD_END_CHECK_MAX_PEGS = 16; // only run the "can this still be won?" check on boards the solver finishes instantly

/** 3 stars = no help, 2 = up to two helps, 1 = more. (Every solution takes exactly pegs-1 jumps, so move count can't rate a run.) */
export const starsFor = (assists) => (assists === 0 ? 3 : assists <= 2 ? 2 : 1);

function Game({
  currentLevelIndex,
  setCurrentLevelIndex,
  globalFreeUndosRemaining,
  onConsumeGlobalUndo,
  onPurchaseGlobalUndos,
  purchasedHammersAvailable, // purchased/bonus hammers (from App.js)
  onConsumePurchasedHammer,
  onPurchaseHammers,
  onLevelComplete, // (levelIndex, stars) => void
  onOpenMap,
  bestStars,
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
  const [levelFreeHammersRemaining, setLevelFreeHammersRemaining] = useState(LEVEL_ATTEMPT_FREE_HAMMERS);
  const [isHammerModeActive, setIsHammerModeActive] = useState(false);
  const [showPurchaseHammerModal, setShowPurchaseHammerModal] = useState(false);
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
    setLevelFreeHammersRemaining(LEVEL_ATTEMPT_FREE_HAMMERS);
    setHintMove(null);
    setAssists(0);
    setEarnedStars(0);
    setDeadEnd(false);
    reportedWin.current = false;
  }, []);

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
    if (pegsRemaining === target) {
      if (!canAnyPegMove()) {
        setIsGameWon(true);
        setFeedbackMessage(`Level ${currentLevelData.id} Complete!`);
      }
    } else if (pegsRemaining < target) {
      if (!canAnyPegMove()) {
        setIsGameLost(true);
        setFeedbackMessage("Too few pegs left.");
      }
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
        const res = analyze(board, { target: currentLevelData.targetPegsRemaining, maxStates: 60000, full: false });
        if (!res.solved && !res.capped) setDeadEnd(true);
      } catch { /* ignore */ }
    }, 60);
    return () => clearTimeout(timer);
  }, [board, history.length, pegsRemaining, currentLevelData, isGameWon, isGameLost]);

  const handleCellClick = (row, col) => {
    if (isGameWon || isGameLost || !board[row] || board[row][col] === 0) return;
    setHintMove(null);

    if (isHammerModeActive) {
      if (board[row][col] !== 2) {
        setFeedbackMessage("Select a peg to hammer.");
        return;
      }
      let hammerSource = "";
      if (levelFreeHammersRemaining > 0) {
        setLevelFreeHammersRemaining((prev) => prev - 1);
        hammerSource = "level free";
      } else if (purchasedHammersAvailable > 0) {
        if (!onConsumePurchasedHammer()) return;
        hammerSource = "purchased";
      } else {
        setFeedbackMessage("No hammers left. Try buying some!");
        setIsHammerModeActive(false);
        setShowPurchaseHammerModal(true);
        return;
      }
      setHistory((prev) => [
        ...prev,
        {
          board: board.map((r) => [...r]),
          pegsRemaining,
          movesCount,
          levelFreeHammers: levelFreeHammersRemaining, // value before this hammer was used
        },
      ]);
      const newBoard = board.map((r) => [...r]);
      newBoard[row][col] = 1;
      setBoard(newBoard);
      setPegsRemaining((prev) => prev - 1);
      setIsHammerModeActive(false);
      setAssists((a) => a + 1);
      setFeedbackMessage(`Peg hammered using a ${hammerSource} hammer!`);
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
            { board: board.map((r) => [...r]), pegsRemaining, movesCount, levelFreeHammers: levelFreeHammersRemaining },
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
    const total = levelFreeHammersRemaining + purchasedHammersAvailable;
    if (!isHammerModeActive && total === 0) {
      setShowPurchaseHammerModal(true);
      setFeedbackMessage("No hammers left! Get more?");
      return;
    }
    const next = !isHammerModeActive;
    setIsHammerModeActive(next);
    setSelectedPeg(null);
    setHintMove(null);
    setFeedbackMessage(
      next
        ? `Hammer mode on! Click a peg. (Free: ${levelFreeHammersRemaining}, Purchased: ${purchasedHammersAvailable})`
        : "Hammer mode off."
    );
  };

  const handleHint = () => {
    if (isGameWon || isGameLost || !currentLevelData) return;
    setIsHammerModeActive(false);
    setSelectedPeg(null);
    setFeedbackMessage("Thinking…");
    // let the "Thinking…" paint before the (rarely slow) solver runs
    setTimeout(() => {
      const res = getHint(currentLevelData, board);
      if (res.status === "ok") {
        setHintMove(res.move);
        setAssists((a) => a + 1);
        setFeedbackMessage("Hint: jump the highlighted peg into the highlighted hole.");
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

  const handleResetLevel = () => initializeLevel(currentLevelIndex);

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
        if (lastState.levelFreeHammers !== undefined) setLevelFreeHammersRemaining(lastState.levelFreeHammers);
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
  const totalAvailableHammers = levelFreeHammersRemaining + purchasedHammersAvailable;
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
        <button
          onClick={toggleHammerMode}
          className={`hammer-button ${isHammerModeActive ? "active" : ""}`}
          disabled={isGameWon || isGameLost || (totalAvailableHammers === 0 && !isHammerModeActive)}
          title={totalAvailableHammers > 0 ? "Activate Hammer Mode" : "Get More Hammers"}
        >
          {`Hammer (${totalAvailableHammers})`}
        </button>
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
        onUndo={handleUndoMove}
        canUndo={history.length > 0 && !isGameWon && !isGameLost}
        undoButtonText={undoButtonText}
        onHint={handleHint}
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
      {showPurchaseHammerModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Need Hammers?</h3>
            <p>Out of hammers!</p>
            <div className="modal-actions">
              <button
                onClick={() => {
                  onPurchaseHammers(3);
                  setShowPurchaseHammerModal(false);
                }}
                className="button-primary"
              >
                "Buy" 3 Hammers
              </button>
              <button onClick={() => setShowPurchaseHammerModal(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Game;
