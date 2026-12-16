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
      <button onClick={onHint} disabled={!canHint} title="Show the next move of a winning line">
        💡 Hint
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
