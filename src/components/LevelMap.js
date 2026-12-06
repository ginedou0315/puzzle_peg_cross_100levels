// src/components/LevelMap.js — world-by-world level picker with stars and locks.
import React, { useState, useEffect, useRef } from "react";

const Stars = ({ n }) => (
  <span className="map-stars" aria-hidden="true">
    {[1, 2, 3].map((i) => (
      <span key={i} className={i <= n ? "on" : "off"}>★</span>
    ))}
  </span>
);

function LevelMap({ levels, worlds, progress, currentLevelIndex, unlockAll, onSelectLevel, onClose }) {
  const [world, setWorld] = useState(levels[currentLevelIndex]?.world ?? 0);
  const closeRef = useRef(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const w = worlds[world];
  const inWorld = levels.slice(w.from - 1, w.to);
  const worldStars = inWorld.reduce((n, l) => n + (progress.stars[l.id] || 0), 0);
  const isUnlocked = (index) => unlockAll || index <= progress.maxUnlocked;
  const worldOpen = isUnlocked(w.from - 1);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content level-map"
        role="dialog"
        aria-modal="true"
        aria-label="Level select"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="map-header">
          <h3>
            World {world + 1}: {w.name}
          </h3>
          <button ref={closeRef} className="map-close" onClick={onClose} aria-label="Close level select">
            ✕
          </button>
        </div>
        <p className="map-blurb">
          {w.blurb} · Levels {w.from}–{w.to} · ★ {worldStars}/{inWorld.length * 3}
        </p>

        <div className="world-tabs" role="tablist" aria-label="Worlds">
          {worlds.map((x) => (
            <button
              key={x.index}
              role="tab"
              aria-selected={x.index === world}
              className={`world-tab ${x.index === world ? "active" : ""} ${isUnlocked(x.from - 1) ? "" : "locked"}`}
              onClick={() => setWorld(x.index)}
              style={{ "--hue": x.index * 18 }}
              title={`${x.name}${isUnlocked(x.from - 1) ? "" : " (locked)"}`}
            >
              {x.index + 1}
            </button>
          ))}
        </div>

        <div className="map-grid" style={{ "--hue": world * 18 }}>
          {inWorld.map((l) => {
            const index = l.id - 1;
            const open = isUnlocked(index);
            const stars = progress.stars[l.id] || 0;
            return (
              <button
                key={l.id}
                className={`map-level ${open ? "" : "locked"} ${index === currentLevelIndex ? "current" : ""} ${stars ? "done" : ""}`}
                disabled={!open}
                onClick={() => onSelectLevel(index)}
                aria-label={`Level ${l.id}, ${l.name}${open ? `, ${stars} of 3 stars` : ", locked"}`}
              >
                <span className="map-num">{open ? l.id : "🔒"}</span>
                {open && <Stars n={stars} />}
              </button>
            );
          })}
        </div>
        {!worldOpen && <p className="map-blurb">Finish the previous world to unlock this one.</p>}
      </div>
    </div>
  );
}

export default LevelMap;
