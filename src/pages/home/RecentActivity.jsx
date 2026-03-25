import React from "react";

// Recent Activity — list-style UI with a right-aligned date
export default function RecentActivity({
  heading = "Recent Activity",
  items = [], // data is driven by Home.jsx; no internal defaults
  watermark = false,
  watermarkText = "",
}) {
  const containerRef = React.useRef(null);
  const [wmFs, setWmFs] = React.useState(48);
  const fmt = (d) => {
    if (!d) return "";
    try {
      const dt = new Date(d);
      return dt
        .toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" })
        .replace(",", "");
    } catch {
      return String(d);
    }
  };

  React.useEffect(() => {
    const measure = () => {
      const el = containerRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      // Scale font size relative to card width, with caps
      // Aim for ~60% of card width consumed diagonally
      const base = Math.max(24, Math.min(64, Math.floor(r.width * 0.08)));
      setWmFs(base);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (containerRef.current) ro.observe(containerRef.current);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  const wmStyle = {
    position: "absolute",
    top: "50%",
    left: "50%",
    transform: "translate(-50%, -50%) rotate(-45deg)",
    fontSize: `${wmFs}px`,
    fontWeight: 700,
    color: "rgba(0,0,0,0.08)",
    pointerEvents: "none",
    userSelect: "none",
    whiteSpace: "nowrap",
    zIndex: 1,
    letterSpacing: "2px",
    textAlign: "center",
  };

  return (
    <div ref={containerRef} className="recent card-surface" style={{ position: "relative", overflow: "hidden" }}>
      {watermark && (
        <div aria-hidden="true" style={wmStyle}>
          {watermarkText}
        </div>
      )}
      <div className="recent__heading">{heading}</div>
      <div className="recent__list" role="list" aria-label="Recent activity">
        {Array.isArray(items) && items.length > 0 ? (
          items.slice(0, 20).map((item, i) => (
            <div className="recent__row" role="listitem" key={item.id ?? i}>
              <div className="recent__text">{item.text}</div>
              <time className="recent__date" aria-label="Activity date">{fmt(item.date)}</time>
            </div>
          ))
        ) : (
          // Render empty state using the SAME row formatting as items
          <div className="recent__row" role="listitem" key="empty">
            <div className="recent__text">No Activity Yet</div>
            <time className="recent__date" aria-label="Activity date">{""}</time>
          </div>
        )}
      </div>
    </div>
  );
}
