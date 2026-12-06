// src/App.js
import React, { useState, useEffect, useCallback } from "react";
import "./App.css";
import Game from "./Game";
import LevelMap from "./components/LevelMap";
import { levels, worlds } from "./levelsData";
import { loadProgress, saveProgress, clearProgress, totalStars } from "./lib/storage";
import { setSoundEnabled } from "./lib/sound";

const TOTAL_GLOBAL_FREE_UNDOS = 3; // Global free undos for the entire game session
const INITIAL_PURCHASED_HAMMERS = 0; // Purchased/bonus hammers start at 0
const LOCAL_STORAGE_PREFIX = "pegPuzzleCross_";

// Testing aid: open the game with ?unlockAll to make every level selectable.
const UNLOCK_ALL = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("unlockAll");

function readInt(key, fallback) {
  try {
    const v = localStorage.getItem(LOCAL_STORAGE_PREFIX + key);
    const n = v === null ? NaN : parseInt(v, 10);
    return Number.isNaN(n) ? fallback : n;
  } catch {
    return fallback;
  }
}

function App() {
  const [progress, setProgress] = useState(null); // { stars, maxUnlocked, lastLevel, sound }
  const [currentLevelIndex, setCurrentLevelIndex] = useState(0);
  const [globalFreeUndosRemaining, setGlobalFreeUndosRemaining] = useState(TOTAL_GLOBAL_FREE_UNDOS);
  const [purchasedHammers, setPurchasedHammers] = useState(INITIAL_PURCHASED_HAMMERS);
  const [showMap, setShowMap] = useState(false);

  // Load saved game
  useEffect(() => {
    const p = loadProgress();
    setProgress(p);
    setSoundEnabled(p.sound);
    setCurrentLevelIndex(UNLOCK_ALL ? p.lastLevel : Math.min(p.lastLevel, p.maxUnlocked));
    setGlobalFreeUndosRemaining(readInt("globalFreeUndosRemaining", TOTAL_GLOBAL_FREE_UNDOS));
    setPurchasedHammers(readInt("purchasedHammers", INITIAL_PURCHASED_HAMMERS));
  }, []);

  // Save game
  useEffect(() => {
    if (!progress) return;
    saveProgress({ ...progress, lastLevel: currentLevelIndex });
    try {
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}globalFreeUndosRemaining`, String(globalFreeUndosRemaining));
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}purchasedHammers`, String(purchasedHammers));
    } catch {
      /* storage unavailable: play on without saving */
    }
  }, [progress, currentLevelIndex, globalFreeUndosRemaining, purchasedHammers]);

  const handleLevelComplete = useCallback((levelIndex, stars) => {
    setProgress((p) => {
      const id = levels[levelIndex].id;
      return {
        ...p,
        stars: { ...p.stars, [id]: Math.max(p.stars[id] || 0, stars) },
        maxUnlocked: Math.max(p.maxUnlocked, Math.min(levels.length - 1, levelIndex + 1)),
      };
    });
  }, []);

  const handleSelectLevel = (index) => {
    if (index >= 0 && index < levels.length && (UNLOCK_ALL || index <= progress.maxUnlocked)) {
      setCurrentLevelIndex(index);
      setShowMap(false);
    }
  };

  const toggleSound = () => {
    setProgress((p) => {
      setSoundEnabled(!p.sound);
      return { ...p, sound: !p.sound };
    });
  };

  const handleConsumeGlobalUndo = () => {
    if (globalFreeUndosRemaining > 0) {
      setGlobalFreeUndosRemaining((prev) => prev - 1);
      return true;
    }
    return false;
  };

  const handlePurchaseGlobalUndos = (quantity = 3) => {
    setGlobalFreeUndosRemaining((prev) => prev + quantity);
    alert(`Mock purchase: ${quantity} undo(s) added!`);
  };

  const handleConsumePurchasedHammer = () => {
    if (purchasedHammers > 0) {
      setPurchasedHammers((prev) => prev - 1);
      return true;
    }
    return false;
  };

  const handlePurchaseHammers = (quantity = 3) => {
    setPurchasedHammers((prev) => prev + quantity);
    alert(`Mock purchase: ${quantity} hammer(s) added to your inventory!`);
  };

  const resetAllGameData = () => {
    if (
      window.confirm(
        "Are you sure you want to reset all game data? This will clear your level progress, stars, undos, and purchased hammers."
      )
    ) {
      clearProgress();
      setProgress({ stars: {}, maxUnlocked: 0, lastLevel: 0, sound: progress.sound });
      setCurrentLevelIndex(0);
      setGlobalFreeUndosRemaining(TOTAL_GLOBAL_FREE_UNDOS);
      setPurchasedHammers(INITIAL_PURCHASED_HAMMERS);
      alert("All game data has been reset!");
    }
  };

  if (!progress) {
    return (
      <div className="app-container loading-screen">
        <p>Loading Peg Puzzle Challenge...</p>
      </div>
    );
  }

  const level = levels[currentLevelIndex];
  const completed = Object.keys(progress.stars).length;

  return (
    <div className="app-container">
      <header>
        <h1 className="game-title">Peg Puzzle Cross - Levels Challenge</h1>
        <div className="header-actions">
          <button className="map-button" onClick={() => setShowMap(true)}>
            🗺 Levels
          </button>
          <button
            className="sound-button"
            onClick={toggleSound}
            aria-pressed={progress.sound}
            aria-label={progress.sound ? "Mute sound" : "Unmute sound"}
            title={progress.sound ? "Mute sound" : "Unmute sound"}
          >
            {progress.sound ? "🔊" : "🔇"}
          </button>
        </div>
      </header>
      <main>
        <Game
          currentLevelIndex={currentLevelIndex}
          setCurrentLevelIndex={setCurrentLevelIndex}
          key={currentLevelIndex} // Only remount Game when level changes
          globalFreeUndosRemaining={globalFreeUndosRemaining}
          onConsumeGlobalUndo={handleConsumeGlobalUndo}
          onPurchaseGlobalUndos={handlePurchaseGlobalUndos}
          purchasedHammersAvailable={purchasedHammers}
          onConsumePurchasedHammer={handleConsumePurchasedHammer}
          onPurchaseHammers={handlePurchaseHammers}
          onLevelComplete={handleLevelComplete}
          onOpenMap={() => setShowMap(true)}
          bestStars={level ? progress.stars[level.id] || 0 : 0}
        />
      </main>
      {showMap && (
        <LevelMap
          levels={levels}
          worlds={worlds}
          progress={progress}
          currentLevelIndex={currentLevelIndex}
          unlockAll={UNLOCK_ALL}
          onSelectLevel={handleSelectLevel}
          onClose={() => setShowMap(false)}
        />
      )}
      <footer>
        <p>
          ★ {totalStars(progress)}/{levels.length * 3} &nbsp;|&nbsp; Completed {completed}/{levels.length} &nbsp;|&nbsp; Free
          Undos: {globalFreeUndosRemaining} &nbsp;|&nbsp; Purchased Hammers: {purchasedHammers}
        </p>
        <p>
          <button className="link-button" onClick={resetAllGameData} title="Reset all game progress">
            Reset All Game Data
          </button>
        </p>
      </footer>
    </div>
  );
}

export default App;
