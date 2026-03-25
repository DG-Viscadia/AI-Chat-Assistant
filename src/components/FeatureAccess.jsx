// src/components/FeatureAccess.jsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import Avatar from "./Avatar";
import "../styles/FeatureAccess.css";

export default function FeatureAccess({
  open,
  user,
  groups = [],
  values = {},
  defaultOn = true,
  onSave,
  onClose,
  // Toggle within the UI between variants
  mode, // 'feature' | 'asset'
  onSwitch,
}) {
  /* ---------- normalize ---------- */
  const normalized = useMemo(() => {
    const out = {};
    for (const g of groups) {
      // include visible item keys
      for (const it of g.items) out[it.key] = values[it.key] ?? defaultOn;
      // include any hidden/bulk-only keys supplied via group.bulkKeys
      const extra = Array.isArray(g.bulkKeys) ? g.bulkKeys : [];
      for (const k of extra) out[k] = values[k] ?? defaultOn;
    }
    return out;
  }, [groups, values, defaultOn]);

  const [draft, setDraft] = useState(normalized);
  useEffect(() => setDraft(normalized), [normalized]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(normalized),
    [draft, normalized]
  );

  // Collapse sections by default
  const COLLAPSE_DEFAULT = true;

  /* ---------- collapse state ---------- */
  const [collapsed, setCollapsed] = useState(() =>
    groups.reduce((m, g) => ((m[g.id] = COLLAPSE_DEFAULT), m), {})
  );
  useEffect(() => {
    setCollapsed(groups.reduce((m, g) => ((m[g.id] = COLLAPSE_DEFAULT), m), {}));
  }, [groups]);

  /* ---------- scroll lock ---------- */
  useEffect(() => {
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    if (open) {
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
    } else {
      document.documentElement.style.overflow = prevHtml || "";
      document.body.style.overflow = prevBody || "";
    }
    return () => {
      document.documentElement.style.overflow = prevHtml || "";
      document.body.style.overflow = prevBody || "";
    };
  }, [open]);

  /* ---------- ESC -> close ---------- */
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingSwitch, setPendingSwitch] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => e.key === "Escape" && handleCancel();
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  const toggle = (key, val) => setDraft((p) => ({ ...p, [key]: !!val }));

  /* ---------- measured-height animator ---------- */
  const wrapRefs = useRef(new Map());
  const registerWrapRef = (gid) => (el) => {
    if (!el) wrapRefs.current.delete(gid);
    else wrapRefs.current.set(gid, el);
  };

  const cleanupMap = new WeakMap(); // el -> { onEnd, timer }
  const stopWatching = (el) => {
    const rec = cleanupMap.get(el);
    if (!rec) return;
    if (rec.onEnd) el.removeEventListener("transitionend", rec.onEnd);
    if (rec.timer) clearTimeout(rec.timer);
    cleanupMap.delete(el);
  };

  const animatePanel = (el, openIt) => {
    if (!el) return;

    // cancel in-flight
    stopWatching(el);

    const cs = getComputedStyle(el);
    const dur =
      (parseFloat(cs.transitionDuration) || 0) * 1000 +
      (parseFloat(cs.transitionDelay) || 0) * 1000 || 250;

    if (openIt) {
      el.classList.add("is-open");
      el.style.height = "0px";
      // force reflow
      // eslint-disable-next-line no-unused-expressions
      el.offsetHeight;
      const target = el.scrollHeight;
      el.style.height = `${target}px`;

      const onEnd = (e) => {
        if (e.target !== el || e.propertyName !== "height") return;
        stopWatching(el);
        el.style.height = "auto";
      };
      el.addEventListener("transitionend", onEnd);
      const timer = setTimeout(() => {
        stopWatching(el);
        el.style.height = "auto";
      }, dur + 40);
      cleanupMap.set(el, { onEnd, timer });
      return;
    }

    // collapse
    const h = cs.height;
    el.style.height = h === "auto" ? `${el.scrollHeight}px` : h;
    // force reflow
    // eslint-disable-next-line no-unused-expressions
    el.offsetHeight;
    el.classList.remove("is-open");
    el.style.height = "0px";

    const onEnd = (e) => {
      if (e.target !== el || e.propertyName !== "height") return;
      stopWatching(el);
      el.style.height = "0px";
    };
    el.addEventListener("transitionend", onEnd);
    const timer = setTimeout(() => {
      stopWatching(el);
      el.style.height = "0px";
    }, dur + 40);
    cleanupMap.set(el, { onEnd, timer });
  };

  const toggleCollapsed = (gid) => {
    const wasClosed = !!collapsed[gid];
    const el = wrapRefs.current.get(gid);
    animatePanel(el, wasClosed);
    setCollapsed((p) => ({ ...p, [gid]: !p[gid] }));
  };

  // initial heights on open/change
  useEffect(() => {
    if (!open) return;
    for (const g of groups) {
      const el = wrapRefs.current.get(g.id);
      if (!el) continue;
      if (!collapsed[g.id]) {
        el.classList.add("is-open");
        el.style.height = "auto";
      } else {
        el.classList.remove("is-open");
        el.style.height = "0px";
      }
    }
  }, [open, groups, collapsed]);

  /* ---------- dialog scrollbar width → CSS var ---------- */
  const dialogRef = useRef(null);
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    const apply = () => {
      const sbw = Math.max(0, el.offsetWidth - el.clientWidth);
      el.style.setProperty("--fa-sbw", `${sbw}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("resize", apply);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", apply);
    };
  }, []);

  // enter animation on open
  useEffect(() => {
    if (!open) return;
    const el = dialogRef.current;
    if (!el) return;
    el.classList.remove("is-leave");
    el.classList.remove("is-ready");
    const id = requestAnimationFrame(() => {
      el.classList.add("is-ready");
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  /* ---------- sticky header (shadow only when scrolled) ---------- */
  const [stuck, setStuck] = useState(false);
  const topbarRef = useRef(null);
  useEffect(() => {
    const scroller = dialogRef.current;
    if (!scroller) return;
    const onScroll = () => setStuck(scroller.scrollTop > 2);
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [open]);

  /* ---------- save / cancel ---------- */
  const handleCancel = () => {
    if (isDirty) setConfirmDiscard(true);
    else onClose?.();
  };
  const doDiscard = () => {
    setDraft(normalized);
    setConfirmDiscard(false);
    if (pendingSwitch) {
      setPendingSwitch(false);
      animateAndSwitch();
    } else {
      onClose?.();
    }
  };
  const handleSave = () => {
    const finalMap = {};
    for (const g of groups) {
      for (const it of g.items) finalMap[it.key] = !!draft[it.key];
      const extra = Array.isArray(g.bulkKeys) ? g.bulkKeys : [];
      for (const k of extra) finalMap[k] = !!draft[k];
    }
    onSave?.(finalMap);
    onClose?.();
  };

  const animateAndSwitch = () => {
    const el = dialogRef.current;
    if (el) {
      el.classList.add("is-leave");
      setTimeout(() => onSwitch?.(), 180);
    } else {
      onSwitch?.();
    }
  };

  const handleSwitch = () => {
    if (!onSwitch) return;
    if (isDirty) {
      setPendingSwitch(true);
      setConfirmDiscard(true);
    } else {
      animateAndSwitch();
    }
  };

  /* ---------- bulk toggle helpers ---------- */
  const groupKeys = (g) => {
    const a = g.items.map((it) => it.key);
    const b = Array.isArray(g.bulkKeys) ? g.bulkKeys : [];
    // de-dup while preserving order a then b
    const seen = new Set();
    const out = [];
    for (const k of [...a, ...b]) if (!seen.has(k)) { seen.add(k); out.push(k); }
    return out;
  };
  const groupState = (g) => {
    const keys = groupKeys(g);
    if (keys.length === 0) return null; // truly empty
    let yes = 0;
    for (const k of keys) if (draft[k]) yes++;
    if (yes === keys.length) return true;
    if (yes === 0) return false;
    return null; // mixed
  };
  const setGroup = (g, val) => {
    const keys = groupKeys(g);
    setDraft((p) => {
      const next = { ...p };
      for (const k of keys) next[k] = !!val;
      return next;
    });
  };

  if (!open) return null;

  return createPortal(
    <div className="fa-modal">
      <button className="fa-modal__backdrop" aria-label="Close" onClick={handleCancel} />
      <div
        className="fa-modal__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fa-title"
        ref={dialogRef}
      >
        {/* top-right X */}
        <div className="fa-close">
          <button className="fa-iconbtn fa-iconbtn--ghost" aria-label="Close" onClick={handleCancel}>
            <X size={18} />
          </button>
        </div>

        {/* Header (now sticky) */}
        <header className={`fa-topbar ${stuck ? "is-stuck" : ""}`} ref={topbarRef}>
          <div className="fa-usercard">
            <div className="fa-avatar">
              <Avatar name={user?.name} email={user?.email} />
            </div>
            <div className="fa-idtext">
              <div className="fa-name" id="fa-title">{user?.name}</div>
              <div className="fa-email">{user?.email}</div>
            </div>
            <div className="fa-meta">
              {user?.org && <span className="fa-pill">{user.org}</span>}
              {user?.title && <span className="fa-pill">{user.title}</span>}
              {user?.geography && <span className="fa-pill">{user.geography}</span>}
            </div>

            {/* Inline toggle between Asset and Feature access */}
            {onSwitch && (
              <div className="fa-subbar" style={{ marginTop: 8 }}>
                <div
                  className={`segpill ${mode === "feature" ? "is-right" : "is-left"}`}
                  role="tablist"
                  aria-label="Switch access type"
                >
                  <button
                    type="button"
                    className={`segpill__tab ${mode !== "feature" ? "is-active" : ""}`}
                    role="tab"
                    aria-selected={mode !== "feature"}
                    onClick={() => mode === "feature" && handleSwitch()}
                    title="Asset Access"
                  >
                    Asset Access
                  </button>
                  <button
                    type="button"
                    className={`segpill__tab ${mode === "feature" ? "is-active" : ""}`}
                    role="tab"
                    aria-selected={mode === "feature"}
                    onClick={() => mode !== "feature" && handleSwitch()}
                    title="Feature Access"
                  >
                    Feature Access
                  </button>
                  <span className="segpill__thumb" aria-hidden="true" />
                </div>
              </div>
            )}
          </div>

          <div className="fa-actions is-editing">
            <button className="fa-btn" onClick={handleCancel}>Cancel</button>
            <button className="fa-btn fa-btn--primary" onClick={handleSave}>Save</button>
          </div>
        </header>

        {/* Groups */}
        <div className="fa-groups">
          {groups.map((g) => {
            const isClosed = !!collapsed[g.id];
            const gState = groupState(g); // true | false | null

            return (
              <section className="fa-group" key={g.id}>
                <div className="fa-group-title">
                  <button
                    type="button"
                    className="fa-collapse fa-collapse--left"
                    aria-expanded={!isClosed}
                    aria-label={isClosed ? "Expand section" : "Collapse section"}
                    onClick={() => toggleCollapsed(g.id)}
                    title={isClosed ? "Expand" : "Collapse"}
                  >
                    {isClosed ? "＋" : "−"}
                  </button>

                  <div
                    className="fa-group-head"
                    role="button"
                    tabIndex={0}
                    onClick={() => toggleCollapsed(g.id)}
                    onKeyDown={(e) =>
                      (e.key === "Enter" || e.key === " ") && toggleCollapsed(g.id)
                    }
                  >
                    {/* Removed the A/B/C badge */}
                    <span>{g.title}</span>
                  </div>

                  {/* Bulk Yes/No: show when group has any keys (visible items or bulk-only keys) */}
                  {groupKeys(g).length > 0 && (
                    <div className="fa-group-bulk" onClick={(e) => e.stopPropagation()}>
                      <div className="fa-toggle" role="group" aria-label={`${g.title} bulk toggle`}>
                        <button
                          type="button"
                          className={`fa-chip ${gState === true ? "is-on" : ""}`}
                          onClick={() => setGroup(g, true)}
                          aria-pressed={gState === true}
                          title="Set all to Yes"
                        >
                          Yes
                        </button>
                        <button
                          type="button"
                          className={`fa-chip ${gState === false ? "is-on" : ""}`}
                          onClick={() => setGroup(g, false)}
                          aria-pressed={gState === false}
                          title="Set all to No"
                        >
                          No
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Collapsible body */}
                <div
                  className={`fa-collapse-wrap ${!isClosed ? "is-open" : ""}`}
                  ref={registerWrapRef(g.id)}
                >
                  <div className="fa-grid">
                    {Array.isArray(g.items) && g.items.length > 0 ? (
                      g.items.map((it, idx) => {
                        const val = !!draft[it.key];
                        return (
                          <div className="fa-row" key={it.key}>
                            <div className="fa-label">
                              <span className="fa-num">{idx + 1}</span>
                              {it.label}
                            </div>
                            <div className="fa-toggle" role="group" aria-label={`${it.label} access`}>
                              <button
                                type="button"
                                className={`fa-chip ${val ? "is-on" : ""}`}
                                onClick={() => toggle(it.key, true)}
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                className={`fa-chip ${!val ? "is-on" : ""}`}
                                onClick={() => toggle(it.key, false)}
                              >
                                No
                              </button>
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="fa-row fa-row--empty">
                        <div className="fa-label">
                          <span>{g.emptyMessage || "No List Available for this Feature"}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {/* Unsaved prompt */}
      {confirmDiscard &&
        createPortal(
          <div className="um-modal" role="dialog" aria-modal="true">
            <button className="um-modal__backdrop" onClick={() => setConfirmDiscard(false)} />
            <div className="um-modal__dialog">
              <div className="um-modal__title">Please Confirm</div>
              <div className="um-modal__body">You have unsaved changes. Discard them?</div>
              <div className="um-modal__actions">
                <button className="um-btn um-btn--primary" onClick={doDiscard}>Yes</button>
                <button className="um-btn" onClick={() => setConfirmDiscard(false)}>No</button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>,
    document.body
  );
}
