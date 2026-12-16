// src/components/GameControls.js
import React from "react";

function GameControls({
  onReset,
  resetLabel = "Reset Level",
  resetCostsLife = false, // starting over will use a life: show the cost on the button
  onUndo,
  canUndo,
  undoButtonText,
  onHint,
  hintsAvailable = 3,
  canHint,
  onNextLevel,
  canGoNext,
  isGameWon,
  allLevelsCompleted,
}) {
  return (
    <div className="game-controls">
      <button
        onClick={onReset}
        className={resetCostsLife ? "costs-life" : undefined}
        aria-label={resetCostsLife ? `${resetLabel} (uses 1 life)` : resetLabel}
      >
        {resetLabel}
        {resetCostsLife && (
          <span className="life-cost" aria-hidden="true">
            ♥1
          </span>
        )}
      </button>
      <button onClick={onUndo} disabled={!canUndo}>
        {undoButtonText}
      </button>
      <button
        onClick={onHint}
        disabled={!canHint}
        className={hintsAvailable === 0 ? "hint-empty" : undefined}
        title={hintsAvailable > 0 ? "Show the next move of a winning line" : "Get more hints"}
        aria-label={hintsAvailable > 0 ? `Hint, ${hintsAvailable} left` : "Out of hints, open the hint shop"}
      >
        💡 {hintsAvailable > 0 ? "Hint" : "Get Hints"}
        <span className="hint-count" aria-hidden="true">
          {hintsAvailable}
        </span>
      </button>
      {isGameWon && !allLevelsCompleted && (
        <button className="button-primary" onClick={onNextLevel} disabled={!canGoNext}>
          Next Level ▶
        </button>
      )}
    </div>
  );
}

export default GameControls;
