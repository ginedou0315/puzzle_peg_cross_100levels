// src/components/ShopModal.js — a small "get more" shop (mock purchases) used for hints.
import React from "react";

/**
 * Props:
 *  - icon, unit ("hint" | ...), have (how many the player has), packs [{ qty, label, tag? }]
 *  - outText / haveText: the explanation shown when out / when the player still has some
 *  - onBuy(qty), onClose()
 */
function ShopModal({ icon, unit, have, packs, outText, haveText, onBuy, onClose }) {
  const plural = (n) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content hammer-shop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shop-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="hammer-shop-icon" aria-hidden="true">
          {icon}
        </div>
        <h3 id="shop-title">{have === 0 ? `Out of ${unit}s!` : `${unit[0].toUpperCase()}${unit.slice(1)} shop`}</h3>
        <p>{have === 0 ? outText : haveText.replace("{have}", plural(have))}</p>
        <div className="hammer-packs">
          {packs.map((pack) => (
            <button key={pack.qty} className="hammer-pack" onClick={() => onBuy(pack.qty)} aria-label={`Get ${plural(pack.qty)}`}>
              {pack.tag && <span className="hammer-pack-tag">{pack.tag}</span>}
              <span className="hammer-pack-qty">×{pack.qty}</span>
              <span className="hammer-pack-label">{pack.label}</span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button onClick={onClose}>Not now</button>
        </div>
      </div>
    </div>
  );
}

export default ShopModal;
