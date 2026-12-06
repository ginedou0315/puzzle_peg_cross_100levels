// src/lib/sound.js — tiny WebAudio sound effects (no audio files to download).
let ctx = null;
let enabled = true;

export const setSoundEnabled = (v) => { enabled = v; };

function tone(freq, start, dur, type = "sine", gain = 0.08) {
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

const SOUNDS = {
  select: () => tone(520, 0, 0.07, "triangle"),
  jump: () => { tone(330, 0, 0.09, "square", 0.05); tone(495, 0.07, 0.12, "triangle"); },
  hammer: () => { tone(120, 0, 0.18, "sawtooth", 0.1); tone(80, 0.05, 0.2, "square", 0.06); },
  hint: () => { tone(880, 0, 0.08); tone(1175, 0.09, 0.12); },
  error: () => tone(160, 0, 0.18, "sawtooth", 0.05),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.25, "triangle", 0.09)),
  lose: () => [330, 262, 196].forEach((f, i) => tone(f, i * 0.14, 0.25, "sawtooth", 0.05)),
};

export function play(name) {
  if (!enabled || typeof window === "undefined") return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
    SOUNDS[name]?.();
    if (name === "jump" && navigator.vibrate) navigator.vibrate(12);
  } catch { /* audio is optional */ }
}
