// src/lib/lives.js — lives for starting a level over.
// Starting over (Reset Level, Try again after losing, or leaving a level you've made moves on) costs 1 life.
// Lives refill one at a time every REFILL_MS up to MAX_LIVES. Bought lives can go above the max; refills only run below it.
// State is plain data: { lives, refillAt } where refillAt is the time (ms) of the next refill, or null when full.

export const MAX_LIVES = 3;
export const REFILL_MS = 30 * 60 * 1000;

export const LIVES_PACKS = [
  { qty: 1, label: "One more go" },
  { qty: 3, label: "Full refill", tag: "Popular" },
  { qty: 10, label: "Big bundle", tag: "Best value" },
];

export const fullLives = () => ({ lives: MAX_LIVES, refillAt: null });

/** Apply every refill that is due by `now`. */
export function settle(state, now) {
  let { lives, refillAt } = state;
  if (lives >= MAX_LIVES) return { lives, refillAt: null };
  if (refillAt === null) refillAt = now + REFILL_MS; // shouldn't happen, but never leave a missing timer
  while (lives < MAX_LIVES && refillAt <= now) {
    lives += 1;
    refillAt += REFILL_MS;
  }
  return { lives, refillAt: lives >= MAX_LIVES ? null : refillAt };
}

/** Spend one life. Returns the new state, or null if there is none to spend. */
export function spend(state, now) {
  const s = settle(state, now);
  if (s.lives <= 0) return null;
  const lives = s.lives - 1;
  // start the refill clock when dropping below the max (keep it running if it already is)
  const refillAt = lives >= MAX_LIVES ? null : s.refillAt ?? now + REFILL_MS;
  return { lives, refillAt };
}

export function add(state, qty, now) {
  const s = settle(state, now);
  const lives = s.lives + qty;
  return { lives, refillAt: lives >= MAX_LIVES ? null : s.refillAt };
}

/** "12:05" until the next life, or "" when full. */
export function countdown(state, now) {
  if (state.refillAt === null || state.lives >= MAX_LIVES) return "";
  const s = Math.max(0, Math.ceil((state.refillAt - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Read saved lives; anything broken falls back to full. */
export function parseLives(raw) {
  try {
    const v = JSON.parse(raw);
    if (v && Number.isFinite(v.lives) && v.lives >= 0 && (v.refillAt === null || Number.isFinite(v.refillAt))) {
      return { lives: Math.floor(v.lives), refillAt: v.refillAt };
    }
  } catch (e) {
    /* fall through */
  }
  return fullLives();
}
