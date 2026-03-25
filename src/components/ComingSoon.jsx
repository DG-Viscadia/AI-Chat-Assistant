import React, { useMemo, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "../styles/ComingSoon.css";

/* Optional countdown */
function useCountdown(eta) {
  const target = useMemo(() => {
    if (!eta) return null;
    const d = typeof eta === "string" ? new Date(eta) : eta;
    return Number.isNaN(+d) ? null : d;
  }, [eta]);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!target) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [target]);

  if (!target) return null;
  const diff = Math.max(0, target - now);
  return {
    d: Math.floor(diff / 86400000),
    h: Math.floor((diff % 86400000) / 3600000),
    m: Math.floor((diff % 3600000) / 60000),
    s: Math.floor((diff % 60000) / 1000),
    target,
  };
}

/**
 * ComingSoon
 * Props:
 *  - title, subtitle
 *  - eta?         -> countdown (string | Date)
 *  - imgSrc?      -> illustration (PNG/SVG). Optional.
 *  - ctaLabel?    -> defaults "Go Back To Home"
 *  - ctaTo?       -> defaults "/"
 *  - onCta?       -> optional click handler (overrides navigation)
 *  - variant?     -> "pane" (default) | "full"
 */
export default function ComingSoon({
  title = "Coming Soon",
  subtitle = "This page will be available shortly.",
  eta,
  imgSrc,
  ctaLabel = "Go Back To Home",
  ctaTo = "/",
  onCta,
  variant = "pane",
}) {
  const navigate = useNavigate();
  const cd = useCountdown(eta);
  const go = () => (onCta ? onCta() : navigate(ctaTo));

  return (
    <div className={`cs-wrap ${variant === "full" ? "is-full" : "is-pane"}`}>
      <div className="cs-card">
        {imgSrc && <img className="cs-ill" src={imgSrc} alt="" draggable="false" />}

        <h1 className="cs-title">{title}</h1>
        {subtitle && <p className="cs-sub">{subtitle}</p>}

        {cd && (
          <div className="cs-count" role="status" aria-live="polite">
            <span className="cs-count-val">
              {cd.d}d : {String(cd.h).padStart(2, "0")}h : {String(cd.m).padStart(2, "0")}m : {String(cd.s).padStart(2, "0")}s
            </span>
            <span className="cs-count-eta">Target: {cd.target.toLocaleString()}</span>
          </div>
        )}

        <div className="cs-actions">
          <button className="cs-btn danger" onClick={go}>{ctaLabel}</button>
        </div>
      </div>
    </div>
  );
}
