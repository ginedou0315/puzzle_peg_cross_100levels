// src/components/GameInfo.js
import React from "react";

const TIERS = ["", "Easy", "Medium", "Hard", "Expert", "Master", "Grandmaster", "Legend"];

function GameInfo({ levelName, levelDescription, worldName, tier, pegsRemaining, movesCount }) {
  return (
    <div className="game-info">
      {worldName && (
        <p className="world-label">
          {worldName} <span className={`tier-badge tier-${tier}`}>{TIERS[tier] || ""}</span>
        </p>
      )}
      <h2>{levelName}</h2>
      {levelDescription && (
        <p>
          <em>{levelDescription}</em>
        </p>
      )}
      <p>
        Pegs Remaining: <strong>{pegsRemaining}</strong> &nbsp;|&nbsp; Moves: <strong>{movesCount}</strong>
      </p>
    </div>
  );
}

export default GameInfo;
