// src/App.js
import React, { useState, useEffect, useCallback } from "react";
import "./App.css";
import Game from "./Game";
import LevelMap from "./components/LevelMap";
import { levels, worlds } from "./levelsData";
import { loadProgress, saveProgress, clearProgress, totalStars } from "./lib/storage";
import { setSoundEnabled } from "./lib/sound";
import { MAX_LIVES, add, countdown, fullLives, parseLives, settle, spend } from "./lib/lives";
import { clearAttempt, hasStartedAttempt } from "./lib/attempt";
import LivesModal from "./components/LivesModal";

const TOTAL_GLOBAL_FREE_UNDOS = 3; // Global free undos for the entire game session
export const STARTING_HINTS = 3; // Free hints for the WHOLE game. They never refill — once used, more must be bought.
export const STARTING_HAMMERS = 5; // Free hammers for the WHOLE game. They never refill — once used, more must be bought.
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
  const [hammers, setHammers] = useState(STARTING_HAMMERS); // one shared hammer wallet for all levels
  const [hints, setHints] = useState(STARTING_HINTS); // one shared hint wallet for all levels
  const [showMap, setShowMap] = useState(false);
  const [lives, setLives] = useState(fullLives); // { lives, refillAt } — starting a level over costs 1
  const [now, setNow] = useState(() => Date.now());
  const [livesModal, setLivesModal] = useState(null); // { mode: "confirm" | "shop", action?, onConfirm? }
  const [gameKey, setGameKey] = useState(0); // bump to start the current level on a fresh board

  // Load saved game
  useEffect(() => {
    const p = loadProgress();
    setProgress(p);
    setSoundEnabled(p.sound);
    setCurrentLevelIndex(UNLOCK_ALL ? p.lastLevel : Math.min(p.lastLevel, p.maxUnlocked));
    setGlobalFreeUndosRemaining(readInt("globalFreeUndosRemaining", TOTAL_GLOBAL_FREE_UNDOS));
    // Older saves kept per-level free hammers + a separate "purchasedHammers" count.
    // Move them to the single wallet once: the 5 starting hammers plus anything they had bought.
    const saved = readInt("hammers", NaN);
    setHammers(Number.isNaN(saved) ? STARTING_HAMMERS + Math.max(0, readInt("purchasedHammers", 0)) : Math.max(0, saved));
    setHints(Math.max(0, readInt("hints", STARTING_HINTS)));
    let savedLives = null;
    try {
      savedLives = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}lives`);
    } catch {
      /* storage unavailable */
    }
    setLives(settle(savedLives === null ? fullLives() : parseLives(savedLives), Date.now()));
  }, []);

  // Lives refill on a clock: tick every second while a life is on its way.
  const refilling = lives.lives < MAX_LIVES;
  useEffect(() => {
    if (!refilling) return undefined;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      setLives((s) => {
        const n = settle(s, t);
        return n.lives === s.lives && n.refillAt === s.refillAt ? s : n;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [refilling]);

  // Save game
  useEffect(() => {
    if (!progress) return;
    saveProgress({ ...progress, lastLevel: currentLevelIndex });
    try {
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}globalFreeUndosRemaining`, String(globalFreeUndosRemaining));
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}hammers`, String(hammers));
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}hints`, String(hints));
      localStorage.removeItem(`${LOCAL_STORAGE_PREFIX}purchasedHammers`);
      localStorage.setItem(`${LOCAL_STORAGE_PREFIX}lives`, JSON.stringify(lives));
    } catch {
      /* storage unavailable: play on without saving */
    }
  }, [progress, currentLevelIndex, globalFreeUndosRemaining, hammers, hints, lives]);

  /** Starting over costs a life: ask first (or show the lives shop when there are none), then run `startOver`. */
  const requestStartOver = useCallback((action, startOver) => {
    setNow(Date.now());
    setLivesModal({ mode: "confirm", action, onConfirm: startOver });
  }, []);

  const confirmStartOver = () => {
    const t = Date.now();
    const spent = spend(lives, t);
    if (!spent) return; // the modal is already showing the shop
    setNow(t);
    setLives(spent);
    const startOver = livesModal.onConfirm;
    setLivesModal(null);
    startOver();
  };

  const buyLives = (qty) => {
    // Mock store: swap for a real in-app purchase when ready.
    const t = Date.now();
    setNow(t);
    setLives((s) => add(s, qty, t));
    // bought while trying to start over: go back to the "start over?" question; otherwise just close
    setLivesModal((m) => (m && m.mode === "confirm" ? m : null));
  };

  /** Open a level on a fresh board. */
  const startLevel = (index) => {
    clearAttempt();
    setCurrentLevelIndex(index);
    setGameKey((k) => k + 1);
    setShowMap(false);
  };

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
      if (index === currentLevelIndex && hasStartedAttempt()) {
        setShowMap(false); // just go back to the board you're on
      } else if (hasStartedAttempt()) {
        requestStartOver("Leave this level", () => startLevel(index));
      } else {
        startLevel(index);
      }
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

  const handleConsumeHammer = () => {
    if (hammers > 0) {
      setHammers((prev) => prev - 1);
      return true;
    }
    return false;
  };

  const handleConsumeHint = () => {
    if (hints > 0) {
      setHints((prev) => prev - 1);
      return true;
    }
    return false;
  };

  // Mock store: swap for a real in-app purchase when ready.
  const handlePurchaseHints = (quantity) => setHints((prev) => prev + quantity);

  // Mock store: swap the body for a real in-app purchase (e.g. a Capacitor billing plugin) when ready.
  const handlePurchaseHammers = (quantity) => {
    setHammers((prev) => prev + quantity);
  };

  const resetAllGameData = () => {
    if (
      window.confirm(
        "Are you sure you want to reset all game data? This will clear your level progress, stars, undos, hints, hammers and lives (you will get your 3 hints, 5 hammers and 3 lives back)."
      )
    ) {
      clearProgress();
      setProgress({ stars: {}, maxUnlocked: 0, lastLevel: 0, sound: progress.sound });
      setCurrentLevelIndex(0);
      setGlobalFreeUndosRemaining(TOTAL_GLOBAL_FREE_UNDOS);
      setHammers(STARTING_HAMMERS);
      setHints(STARTING_HINTS);
      setLives(fullLives());
      clearAttempt();
      setGameKey((k) => k + 1);
      alert("All game data has been reset!");
    }
  };

  if (!progress) {
    return (
      <div className="app-container loading-screen">
        <p>Loading Peg Puzzle World...</p>
      </div>
    );
  }

  const level = levels[currentLevelIndex];
  const completed = Object.keys(progress.stars).length;

  return (
    <div className="app-container">
      <header>
        <h1 className="game-title">Peg Puzzle World</h1>
        <div className="header-actions">
          <button
            className={`lives-button ${lives.lives === 0 ? "empty" : ""}`}
            onClick={() => {
              setNow(Date.now());
              setLivesModal({ mode: "shop" });
            }}
            aria-label={`${lives.lives} ${lives.lives === 1 ? "life" : "lives"}${
              countdown(lives, now) ? `, next in ${countdown(lives, now)}` : ""
            }`}
            title="Lives: starting a level over uses one"
          >
            <span className="lives-heart" aria-hidden="true">♥</span>
            <span className="lives-count" aria-hidden="true">{lives.lives}</span>
            {countdown(lives, now) && (
              <span className="lives-countdown" aria-hidden="true">{countdown(lives, now)}</span>
            )}
          </button>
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
          key={`${currentLevelIndex}-${gameKey}`} // remount on a new level or a fresh start
          onRequestStartOver={requestStartOver}
          globalFreeUndosRemaining={globalFreeUndosRemaining}
          onConsumeGlobalUndo={handleConsumeGlobalUndo}
          onPurchaseGlobalUndos={handlePurchaseGlobalUndos}
          hammersAvailable={hammers}
          onConsumeHammer={handleConsumeHammer}
          onPurchaseHammers={handlePurchaseHammers}
          hintsAvailable={hints}
          onConsumeHint={handleConsumeHint}
          onPurchaseHints={handlePurchaseHints}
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
      {livesModal && (
        <LivesModal
          mode={livesModal.mode}
          action={livesModal.action}
          lives={lives.lives}
          timer={countdown(lives, now)}
          onConfirm={confirmStartOver}
          onBuy={buyLives}
          onClose={() => setLivesModal(null)}
        />
      )}
      <footer>
        <p>
          ★ {totalStars(progress)}/{levels.length * 3} &nbsp;|&nbsp; Completed {completed}/{levels.length} &nbsp;|&nbsp; Free
          Undos: {globalFreeUndosRemaining} &nbsp;|&nbsp; Hints: {hints} &nbsp;|&nbsp; Hammers: {hammers} &nbsp;|&nbsp; Lives: {lives.lives}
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
