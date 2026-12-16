// src/lib/attempt.js — the board you're in the middle of, saved as you play.
// Closing and reopening the game puts you back on the same board, so a reload is never a free restart.
const KEY = "pegPuzzleCross_attempt";

export function saveAttempt(attempt) {
  try {
    localStorage.setItem(KEY, JSON.stringify(attempt));
  } catch {
    /* storage unavailable */
  }
}

/** The saved attempt for this level, or null. */
export function loadAttempt(levelId) {
  try {
    const a = JSON.parse(localStorage.getItem(KEY));
    return a && a.levelId === levelId && Array.isArray(a.board) ? a : null;
  } catch {
    return null;
  }
}

/** Is there an unfinished attempt (moves made, not won) saved for any level? */
export function hasStartedAttempt() {
  try {
    return !!JSON.parse(localStorage.getItem(KEY));
  } catch {
    return false;
  }
}

export function clearAttempt() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}
