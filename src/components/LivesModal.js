// src/components/LivesModal.js — "start over?" confirmation and the out-of-lives shop.
import React from "react";
import { LIVES_PACKS, MAX_LIVES } from "../lib/lives";

/**
 * Props:
 *  - mode: "confirm" (starting over will use a life) | "shop" (buy lives; also shown when out of lives)
 *  - lives, timer: current lives and "mm:ss" until the next one ("" when full)
 *  - action: what starting over means here, e.g. "Start this level over" / "Leave this level"
 *  - onConfirm(), onBuy(qty), onClose()
 */
function LivesModal({ mode, lives, timer, action, onConfirm, onBuy, onClose }) {
  const out = lives <= 0;
  const showShop = mode === "shop" || out;
  const title = showShop ? (out ? "Out of lives" : "Lives") : `${action}?`;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content lives-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lives-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="lives-hearts" aria-label={`${lives} ${lives === 1 ? "life" : "lives"}`}>
          {Array.from({ length: Math.max(MAX_LIVES, lives) }, (_, i) => (
            <span key={i} className={i < lives ? "heart on" : "heart off"} aria-hidden="true">
              ♥
            </span>
          ))}
        </div>
        <h3 id="lives-modal-title">{title}</h3>

        {!showShop && (
          <>
            <p>
              Starting over uses <strong>1 life</strong>. You'll have {lives - 1} left
              {timer ? `, and the next one refills in ${timer}` : ""}.
            </p>
            <div className="modal-actions">
              <button className="button-primary" onClick={onConfirm}>
                Use 1 ♥ and start over
              </button>
              <button onClick={onClose}>Keep playing</button>
            </div>
          </>
        )}

        {showShop && (
          <>
            <p>
              {out ? (
                <>
                  You need a life to start over. Keep playing this board, wait for a free life
                  {timer && (
                    <>
                      {" "}
                      in <strong className="lives-timer">{timer}</strong>
                    </>
                  )}
                  , or grab some now.
                </>
              ) : (
                <>
                  A life refills every 30 minutes, up to {MAX_LIVES}.
                  {timer && (
                    <>
                      {" "}
                      Next one in <strong className="lives-timer">{timer}</strong>.
                    </>
                  )}
                </>
              )}
            </p>
            <div className="hammer-packs">
              {LIVES_PACKS.map((pack) => (
                <button
                  key={pack.qty}
                  className="hammer-pack lives-pack"
                  onClick={() => onBuy(pack.qty)}
                  aria-label={`Get ${pack.qty} ${pack.qty === 1 ? "life" : "lives"}`}
                >
                  {pack.tag && <span className="hammer-pack-tag">{pack.tag}</span>}
                  <span className="hammer-pack-qty">♥{pack.qty}</span>
                  <span className="hammer-pack-label">{pack.label}</span>
                </button>
              ))}
            </div>
            <div className="modal-actions">
              <button onClick={onClose}>{out ? "Keep playing" : "Close"}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default LivesModal;
