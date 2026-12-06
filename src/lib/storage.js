// src/lib/storage.js — progress persistence (localStorage) + migration from the v1 save format.
import { levels } from "../levelsData";

const PREFIX = "pegPuzzleCross_";
const KEY = `${PREFIX}progress_v2`;

const defaults = () => ({ stars: {}, maxUnlocked: 0, lastLevel: 0, sound: true });

function safeGet(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}

/** v1 saves only had `currentLevelIndex` into the old 36-level list. Map it onto the new order. */
function migrateLegacy() {
  const raw = safeGet(`${PREFIX}currentLevelIndex`);
  if (raw === null) return null;
  const oldIdx = parseInt(raw, 10);
  if (!(oldIdx >= 0)) return null;
  const newIndexByOld = new Map();
  levels.forEach((l, i) => { if (l.originalId) newIndexByOld.set(l.originalId - 1, i); });
  const p = defaults();
  let unlocked = 0;
  for (let o = 0; o < oldIdx; o++) {
    const ni = newIndexByOld.get(o);
    if (ni !== undefined) { p.stars[levels[ni].id] = 1; unlocked = Math.max(unlocked, ni + 1); }
  }
  const cur = newIndexByOld.get(oldIdx);
  if (cur !== undefined) { p.lastLevel = cur; unlocked = Math.max(unlocked, cur); }
  p.maxUnlocked = unlocked;
  return p;
}

export function loadProgress() {
  const raw = safeGet(KEY);
  if (raw) {
    try {
      const p = { ...defaults(), ...JSON.parse(raw) };
      p.maxUnlocked = Math.min(Math.max(0, p.maxUnlocked | 0), levels.length - 1);
      p.lastLevel = Math.min(Math.max(0, p.lastLevel | 0), levels.length - 1);
      return p;
    } catch { /* fall through to defaults */ }
  }
  return migrateLegacy() || defaults();
}

export function saveProgress(p) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode / quota: ignore */ }
}

export function clearProgress() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(`${PREFIX}currentLevelIndex`); // stop the legacy value re-migrating
  } catch { /* ignore */ }
}

export const totalStars = (p) => Object.values(p.stars).reduce((a, b) => a + b, 0);
