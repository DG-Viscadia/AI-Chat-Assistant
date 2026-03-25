import React from "react";
import ReactDOM from "react-dom";

/**
 * YearSelect: small dropdown used under the chart title.
 * Props:
 * - value: number (selected year)
 * - options: number[] (list of years)
 * - onChange: (year:number) => void
 * - className?: string
 */
export default function YearSelect({ value, options = [], onChange, className = "" }) {
  const [open, setOpen] = React.useState(false);
  const wrapRef = React.useRef(null);
  const [menuPos, setMenuPos] = React.useState(null);

  React.useEffect(() => {
    const onDoc = (e) => {
      if (!wrapRef.current) return;
      const inTrigger = wrapRef.current.contains(e.target);
      const inMenu = !!(e.target && (e.target.closest && e.target.closest('.csdd__menu')));
      if (!inTrigger && !inMenu) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  // Recalculate menu position while open, clamped to the containing card
  const recalcPosition = React.useCallback(() => {
    if (!open || !wrapRef.current) return;
    const btn = wrapRef.current.querySelector(".csdd__head") || wrapRef.current;
    const btnRect = btn.getBoundingClientRect();
    const card = wrapRef.current.closest(".card-surface");
    const cardRect = (card && card.getBoundingClientRect()) || {
      top: 0,
      left: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
    };
    const GAP = 6;
    const minW = Math.max(180, Math.round(btnRect.width));
    const spaceBelow = Math.max(0, cardRect.bottom - (btnRect.bottom + GAP));
    const spaceAbove = Math.max(0, (btnRect.top - GAP) - cardRect.top);
    const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
    const avail = openUp ? spaceAbove : spaceBelow;
    const maxH = Math.max(140, Math.min(360, Math.floor(avail - 6)));

    let top = openUp ? btnRect.top - GAP - maxH : btnRect.bottom + GAP;
    // Clamp top so the menu stays within the card
    top = Math.max(cardRect.top + GAP, Math.min(top, cardRect.bottom - GAP - 40));
    let left = Math.max(cardRect.left + GAP, Math.min(btnRect.left, cardRect.right - GAP - minW));

    setMenuPos({ top, left, minWidth: minW, maxHeight: maxH });
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(recalcPosition);
    const onWin = () => recalcPosition();
    window.addEventListener("resize", onWin);
    window.addEventListener("scroll", onWin, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onWin);
      window.removeEventListener("scroll", onWin, true);
    };
  }, [open, recalcPosition]);

  return (
    <div className={`chart__year ${className}`.trim()} ref={wrapRef}>
      <button
        type="button"
        className={`csdd__head ${open ? "is-open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="Select Year"
     >
        <span className="csdd__value">{value}</span>
        {/* chevron from styles; relying on CSS class .csdd__chev */}
        <svg className="csdd__chev" aria-hidden="true" viewBox="0 0 24 24" width="18" height="18">
          <path fill="currentColor" d="M7 10l5 5 5-5z" />
        </svg>
      </button>

      {open &&
        ReactDOM.createPortal(
          <>
            <button className="csdd__backdrop" onClick={() => setOpen(false)} />
            <div
              className="csdd__menu"
              role="listbox"
              aria-label="Years"
              style={{
                position: "fixed",
                top: menuPos?.top ?? 0,
                left: menuPos?.left ?? 0,
                minWidth: menuPos?.minWidth ?? 180,
                maxHeight: menuPos?.maxHeight ?? 280,
              }}
            >
              {options.map((y) => (
                <button
                  key={y}
                  role="option"
                  aria-selected={y === value}
                  className="csdd__option"
                  onClick={() => {
                    onChange?.(y);
                    setOpen(false);
                  }}
                >
                  {y}
                </button>
              ))}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
