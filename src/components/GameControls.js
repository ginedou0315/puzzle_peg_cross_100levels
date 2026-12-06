// src/components/GameControls.js
import React from "react";

function GameControls({
  onReset,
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
      <button onClick={onReset}>Reset Level</button>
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
