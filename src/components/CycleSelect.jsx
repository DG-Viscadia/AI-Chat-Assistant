// Reusable CycleSelect component (popup dropdown) matching SubmissionTracking style
import React, { useState, useRef, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";

function useAnchorRect(open, ref){
  const [rect, setRect] = useState(null);
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const update = () => setRect(ref.current.getBoundingClientRect());
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, ref]);
  return rect;
}
function placePopup(anchorRect, optionCount){
  if (!anchorRect) return { top: 0, left: 0, width: 0, maxH: 0 };
  const vw = window.innerWidth, vh = window.innerHeight;
  const margin = 8, gap = 6;
  const width = Math.min(anchorRect.width, vw - margin * 2);
  const estH = optionCount * 40 + 8;
  const maxCap = 320;
  const below = vh - margin - (anchorRect.bottom + gap);
  const above = anchorRect.top - margin;
  if (below >= Math.min(estH, maxCap)) {
    return { top: anchorRect.bottom + gap, left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH: Math.min(below, maxCap) };
  }
  if (above > below) {
    const maxH = Math.min(above, maxCap);
    const desired = Math.min(estH, maxH);
    return { top: Math.max(margin, anchorRect.top - gap - desired), left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH };
  }
  return { top: anchorRect.bottom + gap, left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin), width, maxH: Math.max(120, Math.min(below, maxCap)) };
}

export default function CycleSelect({ value, options, onChange, placeholder = "Select Cycle", disabled = false, ariaLabel, invalid = false }){
  const btnRef = useRef(null);
  const [open, setOpen] = useState(false);
  const rect = useAnchorRect(open, btnRef);
  const pos = placePopup(rect, options.length);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Close if disabled while open
  useEffect(() => { if (disabled && open) setOpen(false); }, [disabled, open]);

  const headLabel = value || placeholder;

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        className={`um-advselect__head ${!value ? "is-placeholder" : ""} ${invalid ? "is-invalid" : ""}${disabled ? " is-disabled" : ""}`}
        onClick={() => { if (!disabled) setOpen(v=>!v); }}
        aria-label={ariaLabel || placeholder}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={invalid ? "true" : "false"}
        disabled={disabled}
      >
        <span>{headLabel}</span>
        <ChevronDown size={16} />
      </button>

      {open && rect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setOpen(false)} />
          <div className="popup-menu" role="listbox" style={{ top: pos.top, left: pos.left, width: pos.width, maxHeight: pos.maxH }}>
            {options.map(opt => (
              <button
                key={opt}
                className="popup-option"
                aria-selected={opt === value}
                onClick={() => { onChange(opt === value ? "" : opt); setOpen(false); }}
                role="option"
              >
                {opt}
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
