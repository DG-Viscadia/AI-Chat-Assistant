import React, { useState, useRef, useLayoutEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { getAccessToken, getUserAttributes } from "../../api/auth";
import { fetchAndCacheUserAccess } from "../../services/homeCacheService";
import AppCompression from '../../lib/AppCompression';

/**
 * Safe decompress and parse - handles both compressed and uncompressed data
 */
function safeDecompressAndParse(raw) {
    if (!raw) return null;
    try {
        const decompressed = AppCompression.decompress(raw);
        if (decompressed) {
            const trimmed = decompressed.trim();
            if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
                return JSON.parse(decompressed);
            }
        }
    } catch (e) { }
    try {
        return JSON.parse(raw);
    } catch (e) {
        return null;
    }
}

// Helper function to clean cycle names by removing "Actuals" suffix
export const cleanCycleName = (cycleName) => {
    if (!cycleName) return cycleName;
    return String(cycleName).replace(/\s*Actuals\s*$/i, '').trim();
};

export const norm = (str) => String(str || "").trim();

export const fmtMDY = (iso) => {
    if (!iso) return "-";
    // If it already has a time component (contains T), just use it.
    // Otherwise append T00:00:00 to treat it as a local date.
    const d = iso.includes("T") ? new Date(iso) : new Date(iso + "T00:00:00");
    if (Number.isNaN(d.getTime())) return "-";
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${mm}/${dd}/${d.getFullYear()}`;
};

export function statusTone(s) {
    const key = String(s || "").toLowerCase();
    if (key.includes("locked") || key.includes("final")) return "locked";
    if (key.replace(/\s+/g, "") === "interim+bi") return "interimBI";
    if (key.includes("interim")) return "interim";
    return "other";
}

export const cleanForecastId = (id) => String(id || '').replace(/^forecast_/, '');

/**
 * Sort cycles using CycleSummary logic:
 * 1. Start Date (desc)
 * 2. Due/End Date (desc)
 * 3. UID (desc)
 */
export function getSortedCycleNames(cycleMetadata) {
    if (!Array.isArray(cycleMetadata)) return [];

    return [...cycleMetadata].sort((a, b) => {
        // 1. Start Date Descending
        const startA = a.cycle_start_time ? new Date(a.cycle_start_time).getTime() : 0;
        const startB = b.cycle_start_time ? new Date(b.cycle_start_time).getTime() : 0;
        if (startB !== startA) return startB - startA;

        // 2. End Date (Due Date) Descending
        const endA = a.cycle_end_time ? new Date(a.cycle_end_time).getTime() : 0;
        const endB = b.cycle_end_time ? new Date(b.cycle_end_time).getTime() : 0;
        if (endB !== endA) return endB - endA;

        // 3. UID Descending
        return (Number(b.uid) || 0) - (Number(a.uid) || 0);
    })
        .map(c => cleanCycleName(c.cycle_name))
        .filter(Boolean);
}

/* Module-level cache to prevent redundant auth calls during session */
let authCache = {
    token: null,
    email: null,
    userId: null,
    timestamp: 0
};

/**
 * Consolidates auth retrieval (Token, Email, UserId) with memory caching.
 * @returns {Promise<{token: string, email: string, userId: number}|null>}
 */
export async function getAuthContext() {
    const now = Date.now();
    // Return cached context if valid (e.g., < 5 mins old)
    if (authCache.token && authCache.email && authCache.userId && (now - authCache.timestamp < 300000)) {
        return { ...authCache };
    }

    try {
        const token = await getAccessToken();
        if (!token) return null;

        const attrs = await getUserAttributes();
        const email = attrs?.email;
        if (!email) return null;

        // Resolve User ID
        const userId = await resolveUserId(email, token);
        if (!userId) return null;

        // Update cache
        authCache = { token, email, userId, timestamp: Date.now() };
        return { ...authCache };
    } catch (e) {
        console.error("[KnowledgeHub] Auth Context Failed:", e);
        return null;
    }
}

/**
 * Legacy wrapper for backward compatibility, but using the cached context.
 */
export async function getUserIdFromCache() {
    const ctx = await getAuthContext();
    return ctx?.userId || null;
}

/**
 * Internal helper to resolve ID from cache/API
 */
async function resolveUserId(email, token) {
    const cacheKey = 'api_cache:user_access_list_raw';
    let rawCache = localStorage.getItem(cacheKey);

    if (!rawCache) {
        try {
            await fetchAndCacheUserAccess(token);
            rawCache = localStorage.getItem(cacheKey);
        } catch (e) {
            return null;
        }
    }

    if (!rawCache) return null;

    try {
        const parsed = safeDecompressAndParse(rawCache);
        if (!parsed) return null;
        const innerData = parsed?.data || {};
        const userList = innerData.users || innerData.items || (Array.isArray(innerData) ? innerData : (parsed?.users || parsed?.items || (Array.isArray(parsed) ? parsed : [])));

        if (!Array.isArray(userList)) return null;

        const normalizedEmail = email.toLowerCase();
        const user = userList.find(u => {
            const uEmail = u.email || u.Email || u.email_id;
            return uEmail && uEmail.toLowerCase() === normalizedEmail;
        });

        return user ? (user.user_id || user.id) : null;
    } catch {
        return null;
    }
}

/* popup helpers */
export function useAnchorRect(open, ref) {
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

export function placePopup(anchorRect, optionCount) {
    if (!anchorRect) return { top: 0, left: 0, width: 0, maxH: 0 };
    const vw = window.innerWidth, vh = window.innerHeight;
    const margin = 8, gap = 6;
    const width = Math.min(anchorRect.width, vw - margin * 2);
    const estH = optionCount * 40 + 8;
    const maxCap = 320;
    const below = vh - margin - (anchorRect.bottom + gap);
    const above = anchorRect.top - margin;
    if (below >= Math.min(estH, maxCap)) {
        return {
            top: anchorRect.bottom + gap,
            left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin),
            width,
            maxH: Math.min(below, maxCap)
        };
    }
    if (above > below) {
        const maxH = Math.min(above, maxCap);
        const desired = Math.min(estH, maxH);
        return {
            top: Math.max(margin, anchorRect.top - gap - desired),
            left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin),
            width,
            maxH
        };
    }
    return {
        top: anchorRect.bottom + gap,
        left: Math.min(Math.max(margin, anchorRect.left), vw - width - margin),
        width,
        maxH: Math.max(120, Math.min(below, maxCap))
    };
}

/* Simple warning modal */
export function WarningModal({ message, onClose }) {
    if (!message) return null;
    return createPortal(
        <div className="um-modal">
            <div className="um-modal__backdrop" onClick={onClose} />
            <div
                className="um-modal__dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="warn-modal-title"
            >
                <div
                    id="warn-modal-title"
                    className="um-modal__title"
                    style={{ color: "var(--badge-red-bg)" }}
                >
                    Missing Required Fields
                </div>
                <div className="um-modal__body">{message}</div>
                <div className="um-modal__actions">
                    <button
                        className="um-btn um-btn--primary"
                        onClick={onClose}
                    >
                        OK
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}

/* ======= View toggle ======= */
export function ViewToggle({ value, onChange }) {
    const isDetailed = value === "detailed";
    return (
        <div
            className={`segpill ${isDetailed ? "is-right" : "is-left"}`}
            role="tablist"
            aria-label="Switch view"
        >
            <button
                type="button"
                className={`segpill__tab ${!isDetailed ? "is-active" : ""}`}
                role="tab"
                aria-selected={!isDetailed}
                onClick={() => {
                    if (!isDetailed) {
                        window.location.reload();
                        return;
                    }
                    onChange("timeline");
                }}
            >
                Timeline View
            </button>
            <button
                type="button"
                className={`segpill__tab ${isDetailed ? "is-active" : ""}`}
                role="tab"
                aria-selected={isDetailed}
                onClick={() => {
                    if (isDetailed) {
                        window.location.reload();
                        return;
                    }
                    onChange("detailed");
                }}
            >
                Detailed View
            </button>
            <span className="segpill__thumb" aria-hidden="true" />
        </div>
    );
}

/* ======= Status multi-select dropdown ======= */
const STATUS_OPTIONS = [
    { key: "all", label: "All" },
    { key: "locked", label: "Locked" },
    { key: "interimBI", label: "Interim + BI" }
];

export function StatusMultiSelect({ values, onChange, headWidth, options, placeholder }) {
    const btnRef = useRef(null);
    const [open, setOpen] = useState(false);
    const rect = useAnchorRect(open, btnRef);

    // Use provided options or fall back to default STATUS_OPTIONS
    const statusOptions = options || STATUS_OPTIONS;
    const pos = placePopup(rect, statusOptions.length + 1);

    const NON_ALL_KEYS = useMemo(
        () => statusOptions.filter((o) => o.key !== "all").map((o) => o.key),
        [statusOptions]
    );

    const toggle = (key) => {
        if (key === "all") {
            const allSpecificSelected = NON_ALL_KEYS.every((k) => values.includes(k));
            if (allSpecificSelected) {
                onChange([]);
            } else {
                onChange(["all", ...NON_ALL_KEYS]);
            }
            return;
        }

        let next;
        if (values.includes(key)) {
            next = values.filter((v) => v !== key && v !== "all");
        } else {
            next = [...values, key];
            if (NON_ALL_KEYS.every((k) => next.includes(k))) {
                next.push("all");
            }
        }
        onChange(next);
    };

    // Use custom placeholder if provided (when only one status type exists)
    // Otherwise show "All" when nothing selected or all selected, or "X selected"
    const selectedText =
        values.length === 0 || values.includes("all")
            ? (placeholder || "All")
            : `${values.length} selected`;

    const containerStyle = headWidth
        ? { width: headWidth, minWidth: headWidth }
        : { minWidth: 220 };
    const headStyle = headWidth ? { width: headWidth } : undefined;

    return (
        <div className="um-advselect" style={containerStyle}>
            <button
                type="button"
                ref={btnRef}
                className={`um-advselect__head ${values.length === 0 ? "is-placeholder" : ""
                    }`}
                style={headStyle}
                onClick={() => setOpen((v) => !v)}
            >
                <span>{selectedText}</span>
                <ChevronDown size={18} />
            </button>

            {open &&
                rect &&
                createPortal(
                    <div className="popup-layer">
                        <button
                            className="popup-backdrop"
                            aria-label="Close"
                            onClick={() => setOpen(false)}
                        />
                        <div
                            className="popup-menu"
                            style={{
                                top: pos.top,
                                left: pos.left,
                                width: pos.width,
                                maxHeight: pos.maxH
                            }}
                        >
                            {statusOptions.map((opt) => {
                                const checked = values.includes(opt.key);
                                return (
                                    <label
                                        key={opt.key}
                                        className="popup-option"
                                        role="menuitemcheckbox"
                                        aria-checked={checked}
                                        aria-selected={checked}
                                        style={{
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center"
                                        }}
                                    >
                                        <input
                                            type="checkbox"
                                            checked={checked}
                                            onChange={() => toggle(opt.key)}
                                            style={{ marginRight: 8 }}
                                        />
                                        <span>{opt.label}</span>
                                    </label>
                                );
                            })}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}

/* ======= Multi-selects ======= */
export function CycleMultiSelect({
    placeholder = "Cycle",
    options,
    values,
    onChange,
    isInvalid = false
}) {
    const btnRef = useRef(null);
    const [open, setOpen] = useState(false);
    const rect = useAnchorRect(open, btnRef);
    const pos = placePopup(rect, options.length + 1);

    const selectedText =
        values.length === 0
            ? `${placeholder}`
            : values.length <= 2
                ? values.join(", ")
                : `${values.length} selected`;

    const toggle = (opt) => {
        onChange(
            values.includes(opt)
                ? values.filter((v) => v !== opt)
                : [...values, opt]
        );
    };

    return (
        <div className="kh-section">
            <div className="um-field um-advselect">
                <button
                    type="button"
                    ref={btnRef}
                    className={`um-advselect__head ${values.length === 0 ? "is-placeholder" : ""
                        } ${isInvalid ? "is-invalid" : ""}`}
                    aria-invalid={isInvalid || undefined}
                    onClick={() => setOpen((v) => !v)}
                >
                    {values.length === 0 ? (
                        <span>{selectedText}</span>
                    ) : (
                        <span className="head-chips" aria-label="Selected items">
                            {values.map((v) => (
                                <span
                                    key={v}
                                    className="head-chip"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        toggle(v);
                                    }}
                                    role="button"
                                    aria-pressed="true"
                                    aria-label={`Unselect ${v}`}
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            toggle(v);
                                        }
                                    }}
                                >
                                    <span className="head-chip__label">{v}</span>
                                    <span className="head-chip__x" aria-hidden="true" />
                                </span>
                            ))}
                        </span>
                    )}
                    <ChevronDown size={18} />
                </button>
            </div>

            {open &&
                rect &&
                createPortal(
                    <div className="popup-layer">
                        <button
                            className="popup-backdrop"
                            aria-label="Close"
                            onClick={() => setOpen(false)}
                        />
                        <div
                            className="popup-menu"
                            style={{
                                top: pos.top,
                                left: pos.left,
                                width: pos.width,
                                maxHeight: pos.maxH
                            }}
                        >
                            <div className="popup-bar">
                                <button
                                    className="popup-bar__btn"
                                    onClick={() => onChange(options)}
                                >
                                    Select All
                                </button>
                                <button
                                    className="popup-bar__btn"
                                    onClick={() => onChange([])}
                                >
                                    Clear
                                </button>
                                <div style={{ flex: 1 }} />
                                <button
                                    className="popup-bar__btn popup-bar__btn--primary"
                                    onClick={() => setOpen(false)}
                                >
                                    Done
                                </button>
                            </div>
                            {options.map((opt) => (
                                <label
                                    key={opt}
                                    className="popup-option"
                                    role="menuitemcheckbox"
                                    aria-checked={values.includes(opt)}
                                    aria-selected={values.includes(opt)}
                                    style={{
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center"
                                    }}
                                >
                                    <input
                                        type="checkbox"
                                        checked={values.includes(opt)}
                                        onChange={() => toggle(opt)}
                                        style={{ marginRight: 8 }}
                                    />
                                    <span>{opt}</span>
                                </label>
                            ))}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}

export function SingleSelect({
    placeholder,
    options,
    value,
    onChange,
    isInvalid = false
}) {
    const btnRef = useRef(null);
    const [open, setOpen] = useState(false);
    const rect = useAnchorRect(open, btnRef);
    const pos = placePopup(rect, options.length + 1);

    const selectedText = !value ? `${placeholder}` : value;

    const select = (opt) => {
        onChange(value === opt ? "" : opt);
        setOpen(false);
    };

    return (
        <div className="kh-section">
            <div className="um-field um-advselect">
                <button
                    type="button"
                    ref={btnRef}
                    className={`um-advselect__head ${!value ? "is-placeholder" : ""
                        } ${isInvalid ? "is-invalid" : ""}`}
                    aria-invalid={isInvalid || undefined}
                    onClick={() => setOpen((v) => !v)}
                >
                    <span>{selectedText}</span>
                    <ChevronDown size={18} />
                </button>
            </div>

            {open &&
                rect &&
                createPortal(
                    <div className="popup-layer">
                        <button
                            className="popup-backdrop"
                            aria-label="Close"
                            onClick={() => setOpen(false)}
                        />
                        <div
                            className="popup-menu"
                            style={{
                                top: pos.top,
                                left: pos.left,
                                width: pos.width,
                                maxHeight: pos.maxH
                            }}
                        >
                            {options.map((opt) => (
                                <button
                                    key={opt}
                                    className="popup-option"
                                    aria-selected={value === opt}
                                    onClick={() => select(opt)}
                                >
                                    {opt}
                                </button>
                            ))}
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}

/* ======= Zig-zag board ======= */
const BRIDGE_OFFSET = 20;

export function ZigzagBoard({
    boardRef,
    flatCards,
    cycleColorByName,
    flipped,
    toggleFlip,
    // Latest and Oldest scenario badges
    showBadges = true,
    forecasterNotes = {}
}) {
    const [rows, setRows] = useState([]);
    const [bridges, setBridges] = useState([]);
    const [cols, setCols] = useState(1);
    const wrapRef = useRef(null);
    const freezeRef = useRef(false);

    const freezeBridges = (ms = 700) => {
        freezeRef.current = true;
        window.setTimeout(() => {
            freezeRef.current = false;
        }, ms);
    };

    const rafThrottle = (fn) => {
        let scheduled = false;
        return (...args) => {
            if (scheduled) return;
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                fn(...args);
            });
        };
    };

    useLayoutEffect(() => {
        const container = wrapRef?.current || boardRef?.current || document.body;
        if (!container) return;

        const toPx = (val) => {
            if (!val) return 0;
            const num = parseFloat(val);
            if (String(val).includes("rem"))
                return (
                    num *
                    parseFloat(
                        getComputedStyle(document.documentElement).fontSize || "16"
                    )
                );
            if (String(val).includes("vw"))
                return (num / 100) * window.innerWidth;
            if (String(val).includes("vh"))
                return (num / 100) * window.innerHeight;
            return num;
        };

        const measureNow = () => {
            if (freezeRef.current) return;
            const availRaw =
                container.clientWidth ||
                container.getBoundingClientRect().width ||
                0;

            const probeWrap = document.createElement("div");
            probeWrap.className = "kh-cards";
            probeWrap.style.position = "absolute";
            probeWrap.style.visibility = "hidden";
            probeWrap.style.pointerEvents = "none";
            container.appendChild(probeWrap);

            const temp = document.createElement("button");
            temp.className = "kh-card";
            probeWrap.appendChild(temp);

            const cardW = temp.getBoundingClientRect().width || 260;
            const cs = getComputedStyle(probeWrap);
            const gap =
                parseFloat(cs.columnGap || "24") ||
                toPx(cs.getPropertyValue("--kh-gap-x")) ||
                24;

            container.removeChild(probeWrap);

            const connectorReserve =
                (typeof BRIDGE_OFFSET === "number" ? BRIDGE_OFFSET : 20) + 12;
            const avail = Math.max(0, availRaw - connectorReserve);

            const maxPer = Math.max(
                1,
                Math.floor((avail + gap) / (cardW + gap))
            );
            setCols(maxPer);

            const newRows = [];
            for (let i = 0; i < flatCards.length; i += maxPer) {
                newRows.push(flatCards.slice(i, i + maxPer));
            }
            if (!freezeRef.current) setRows(newRows);
        };

        const ensureMeasured = () => {
            if (freezeRef.current) return;
            measureNow();
            requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                    if (!freezeRef.current) measureNow();
                })
            );
        };

        ensureMeasured();
        const onResize = rafThrottle(() => {
            if (!freezeRef.current) ensureMeasured();
        });
        window.addEventListener("resize", onResize);
        const ro = new ResizeObserver(onResize);
        ro.observe(container);
        let cancelled = false;
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => {
                if (!cancelled) ensureMeasured();
            });
        }
        return () => {
            cancelled = true;
            window.removeEventListener("resize", onResize);
            ro.disconnect();
        };
    }, [flatCards, boardRef]);

    /* === Bridges between rows === */
    useLayoutEffect(() => {
        const root = boardRef?.current || document.body;
        const wrap = wrapRef?.current || null;
        if (!root || !wrap || rows.length < 2) {
            if (!freezeRef.current) setBridges([]);
            return;
        }

        const computeNow = () => {
            if (freezeRef.current) return;
            const br = wrap.getBoundingClientRect();
            const next = [];
            for (let i = 0; i < rows.length - 1; i++) {
                const useRightSide = i % 2 === 0;
                const aSel = useRightSide ? '[data-last="1"]' : '[data-first="1"]';
                const bSel = useRightSide ? '[data-last="1"]' : '[data-first="1"]';

                const a = wrap.querySelector(
                    `.kh-card[data-row="${i}"]${aSel}`
                );
                const b = wrap.querySelector(
                    `.kh-card[data-row="${i + 1}"]${bSel}`
                );
                if (!a || !b) continue;

                const ra = a.getBoundingClientRect();
                const rb = b.getBoundingClientRect();

                const aMid = a.querySelector(".kh-midline");
                const bMid = b.querySelector(".kh-midline");
                let yA = aMid
                    ? aMid.getBoundingClientRect().top - br.top
                    : ra.top + ra.height / 2 - br.top;
                let yB = bMid
                    ? bMid.getBoundingClientRect().top - br.top
                    : rb.top + rb.height / 2 - br.top;

                yA = Math.round(yA) - 1;
                yB = Math.round(yB) - 1;

                let x, stubA, stubB;
                if (useRightSide) {
                    x = Math.max(ra.right, rb.right) - br.left + BRIDGE_OFFSET;
                    stubA = ra.right - br.left;
                    stubB = rb.right - br.left;
                } else {
                    x = Math.min(ra.left, rb.left) - br.left - BRIDGE_OFFSET;
                    stubA = ra.left - br.left;
                    stubB = rb.left - br.left;
                }

                x = Math.round(x);
                stubA = Math.round(stubA);
                stubB = Math.round(stubB);

                next.push({
                    side: useRightSide ? "right" : "left",
                    x,
                    yA,
                    yB,
                    stubA,
                    stubB,
                    rowA: i,
                    rowB: i + 1,
                    rowAArrowRight: i % 2 === 0, // odd visual row (idx 0) flows left->right
                    rowBArrowRight: (i + 1) % 2 === 0
                });
            }
            setBridges(next);
        };

        const ensureComputed = () => {
            if (freezeRef.current) return;
            computeNow();
            requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                    if (!freezeRef.current) computeNow();
                })
            );
        };

        ensureComputed();
        const onResize = rafThrottle(() => {
            if (!freezeRef.current) ensureComputed();
        });
        window.addEventListener("resize", onResize);
        const ro = new ResizeObserver(onResize);
        ro.observe(wrap);
        let cancelled = false;
        if (document.fonts && document.fonts.ready) {
            document.fonts.ready.then(() => {
                if (!cancelled) ensureComputed();
            });
        }
        return () => {
            cancelled = true;
            window.removeEventListener("resize", onResize);
            ro.disconnect();
        };
    }, [rows, boardRef]);

    /* === Global midline position: single source of truth === */
    useLayoutEffect(() => {
        const wrap = wrapRef.current;
        if (!wrap || rows.length === 0) return;

        const measureMeta = () => {
            if (freezeRef.current) return;
            const metas = wrap.querySelectorAll(".kh-card .kh-meta-top");
            if (!metas.length) return;

            let maxBase = 0;
            metas.forEach((metaEl) => {
                const card = metaEl.closest(".kh-card");
                if (!card) return;
                const face = card.querySelector(".kh-face--front");
                const pt = face
                    ? parseFloat(
                        getComputedStyle(face).paddingTop || "0"
                    )
                    : 0;
                const h = metaEl.offsetHeight;
                const base = Math.max(0, Math.ceil(pt + h));
                if (base > maxBase) maxBase = base;
            });

            const EXTRA_GAP = 8; // space below tallest meta block before mid connector line
            const midlineY = maxBase + EXTRA_GAP;
            wrap.style.setProperty("--kh-midline-y", `${midlineY}px`);
            // Metadata gap now based on mid connector components (status dot height) + small extra
            const DOT_HEIGHT = 18; // .kh-status-dot height
            const META_EXTRA = 8; // increased breathing room below connector (was 2)
            const metaGap = DOT_HEIGHT + META_EXTRA;
            wrap.style.setProperty("--kh-midconn-after-gap", `${metaGap}px`);

            // Align metadata start uniformly: shorter meta blocks get extra top padding via variable
            metas.forEach((metaEl) => {
                const card = metaEl.closest(".kh-card");
                if (!card) return;
                const face = card.querySelector(".kh-face--front");
                const pt = face
                    ? parseFloat(
                        getComputedStyle(face).paddingTop || "0"
                    )
                    : 0;
                const h = metaEl.offsetHeight;
                const base = Math.max(0, Math.ceil(pt + h));
                const delta = Math.max(0, maxBase - base); // how much shorter this meta block is
                card.style.setProperty("--kh-meta-pad-adjust", `${delta}px`);
            });
        };

        const runThrottled = rafThrottle(measureMeta);
        measureMeta();

        let ro;
        if (typeof ResizeObserver !== "undefined") {
            ro = new ResizeObserver(runThrottled);
            ro.observe(wrap);
        }
        const winHandler = runThrottled;
        window.addEventListener("resize", winHandler);
        let vvHandlerAdded = false;
        if (
            window.visualViewport &&
            typeof window.visualViewport.addEventListener === "function"
        ) {
            window.visualViewport.addEventListener("resize", winHandler);
            window.visualViewport.addEventListener("scroll", winHandler);
            vvHandlerAdded = true;
        }

        return () => {
            window.removeEventListener("resize", winHandler);
            if (vvHandlerAdded && window.visualViewport) {
                window.visualViewport.removeEventListener("resize", winHandler);
                window.visualViewport.removeEventListener("scroll", winHandler);
            }
            if (ro) ro.disconnect();
        };
    }, [rows]);

    return (
        <div style={{ position: "relative" }} ref={wrapRef}>
            {bridges.length > 0 && (
                <div
                    className="kh-bridges"
                    style={{
                        position: "absolute",
                        inset: 0,
                        pointerEvents: "none",
                        width: "100%",
                        height: "100%"
                    }}
                >
                    {bridges.map((br, idx) => {
                        const yTop = Math.min(br.yA, br.yB);
                        const yBot = Math.max(br.yA, br.yB);
                        const h = Math.max(0, yBot - yTop);
                        const hStubA = Math.abs(br.x - br.stubA);
                        const hStubB = Math.abs(br.x - br.stubB);
                        const YSHIFT = 2;
                        const R = 10;
                        const vTop = yTop + YSHIFT + R;
                        const vH = Math.max(0, h - 2 * R);
                        const wA = Math.max(0, hStubA - R);
                        const wB = Math.max(0, hStubB - R);
                        const isLeft = br.side === "left";
                        const hLeftA = isLeft
                            ? br.x - R - wA
                            : Math.min(br.x, br.stubA);
                        const hLeftB = isLeft
                            ? br.x - R - wB
                            : Math.min(br.x, br.stubB);
                        const groupStyle =
                            br.side === "left"
                                ? {
                                    position: "absolute",
                                    inset: 0,
                                    transform: "scaleX(-1)",
                                    transformOrigin: `${br.x}px 0`
                                }
                                : { position: "absolute", inset: 0 };

                        return (
                            <div
                                key={`br-${idx}`}
                                className={`kh-bridge-group ${br.side === "left" ? "is-mirror" : ""
                                    }`}
                                style={groupStyle}
                            >
                                <div
                                    className="kh-bridge-v kh-bridge-v--right"
                                    style={{ left: br.x, top: vTop, height: vH }}
                                />
                                <div
                                    className={`kh-bridge-h ${br.side === "left"
                                        ? (br.rowAArrowRight ? "is-leftdir" : "is-rightdir")
                                        : (br.rowAArrowRight ? "is-rightdir" : "is-leftdir")
                                        }`}
                                    style={{
                                        left: hLeftA,
                                        top: br.yA + YSHIFT,
                                        width: wA
                                    }}
                                />
                                <div
                                    className={`kh-bridge-h ${br.side === "left"
                                        ? (br.rowBArrowRight ? "is-leftdir" : "is-rightdir")
                                        : (br.rowBArrowRight ? "is-rightdir" : "is-leftdir")
                                        }`}
                                    style={{
                                        left: hLeftB,
                                        top: br.yB + YSHIFT,
                                        width: wB
                                    }}
                                />
                                <div
                                    className="kh-bridge-corner kh-bridge-corner--right-top"
                                    style={{
                                        left: br.x - R,
                                        top: br.yA + YSHIFT,
                                        width: R,
                                        height: R
                                    }}
                                />
                                <div
                                    className="kh-bridge-corner kh-bridge-corner--right-bottom"
                                    style={{
                                        left: br.x - R,
                                        top: br.yB + YSHIFT - R,
                                        width: R,
                                        height: R
                                    }}
                                />
                            </div>
                        );
                    })}
                </div>
            )}

            {rows.map((row, idx) => {
                const isEvenRow = idx % 2 === 1;
                const rowVis = isEvenRow ? [...row].reverse() : row;
                const pad = Math.max(0, cols - row.length);

                return (
                    <div
                        key={`row-${idx}`}
                        className={`kh-row ${!isEvenRow ? "is-odd" : "is-even"}`}
                        role="group"
                        aria-label={`Timeline row ${idx + 1}`}
                    >
                        <div
                            className="kh-cards kh-grid"
                            role="list"
                            style={{
                                gridTemplateColumns: `repeat(${cols}, var(--kh-card-w))`
                            }}
                        >
                            {isEvenRow &&
                                Array.from({ length: pad }).map((_, i) => (
                                    <div
                                        key={`sp-${idx}-${i}`}
                                        className="kh-spacer"
                                        aria-hidden="true"
                                    />
                                ))}

                            {rowVis.map((card, i) => {
                                const cycColor =
                                    cycleColorByName.get(card.cycle) || "blue";
                                const isEnd = i === rowVis.length - 1;
                                const isFirst = i === 0;
                                const hideMidline = !isEvenRow ? isEnd : isFirst;
                                const isTopRowStart = idx === 0 && i === 0;
                                const isBottomRowEnd =
                                    idx === rows.length - 1 && (isEvenRow ? i === 0 : isEnd);

                                return (
                                    <button
                                        key={card.id}
                                        type="button"
                                        className={`kh-card kh-${card.tone} kh-cyc-${cycColor} ${isEnd ? "is-row-end" : ""}
                      ${flipped.has(card.id) ? "is-flipped" : ""}
                      ${isTopRowStart && showBadges ? "kh-has-start" : ""}`}
                                        data-row={idx}
                                        data-first={isFirst ? "1" : undefined}
                                        data-last={isEnd ? "1" : undefined}
                                        onClick={() => {
                                            if (isEnd) freezeBridges();
                                            toggleFlip(card.id);
                                        }}
                                        aria-label={`Open notes for ${card.title} on ${fmtMDY(
                                            card.date
                                        )}`}
                                    >
                                        <div className="kh-card__inner">
                                            <div className="kh-face kh-face--front">
                                                <div
                                                    className="kh-meta-top"
                                                    aria-label="Cycle and scenario information"
                                                >
                                                    <div
                                                        className="kh-detail"
                                                        aria-label="Scenario name"
                                                    >
                                                        <span className="kh-k">Scenario Name:</span>{" "}
                                                        <span className="kh-v">{card.title}</span>
                                                    </div>

                                                    <div
                                                        className="kh-detail"
                                                        aria-label="Cycle name"
                                                    >
                                                        <span className="kh-k">Cycle Name:</span>{" "}
                                                        <span className="kh-v">{card.cycle}</span>
                                                    </div>

                                                </div>
                                                <div className="kh-midconnectors">
                                                    <span
                                                        className="kh-status-dot"
                                                        aria-hidden="true"
                                                    />
                                                    <span
                                                        className={`kh-midline ${hideMidline ? "is-hidden" : ""
                                                            }`}
                                                        aria-hidden="true"
                                                    />
                                                </div>
                                                <div className="kh-info">
                                                    <div className="kh-details">
                                                        <div className="kh-detail">
                                                            <span className="kh-k">Asset:</span>{" "}
                                                            <span className="kh-v">
                                                                {card.asset}
                                                            </span>
                                                        </div>
                                                        <div className="kh-detail">
                                                            <span className="kh-k">Indication:</span>{" "}
                                                            <span className="kh-v">
                                                                {card.indication}
                                                            </span>
                                                        </div>
                                                        <div className="kh-detail">
                                                            <span className="kh-k">Status:</span>{" "}
                                                            <span className="kh-v">
                                                                {card.status}
                                                            </span>
                                                        </div>
                                                        <div className="kh-detail">
                                                            <span className="kh-k">Saved By:</span>{" "}
                                                            <span className="kh-v">
                                                                {card.owner || "-"}
                                                            </span>
                                                        </div>
                                                        <div className="kh-detail">
                                                            <span className="kh-k">Saved At:</span>{" "}
                                                            <span className="kh-v">
                                                                {fmtMDY(card.date)}
                                                            </span>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="kh-face kh-face--back">
                                                <div className="kh-notes-h">
                                                    Forecaster Notes
                                                </div>
                                                <div className="kh-notes-b">
                                                    {(() => {
                                                        const rawId = String(card.forecastId || '');
                                                        const cleanId = rawId.replace(/^forecast_/i, '').trim();
                                                        const notes = cleanId ? forecasterNotes[cleanId] : null;

                                                        if (!notes) {
                                                            return "-";
                                                        }

                                                        // Notes are stored in the root object by the service, or historically in categoryNotes
                                                        const overallNotes = notes.forecaster_notes || notes.categoryNotes?.forecaster_notes;

                                                        // Show only Overall Notes in timeline view
                                                        return overallNotes && String(overallNotes).trim()
                                                            ? overallNotes
                                                            : "-";
                                                    })()}
                                                </div>
                                                <div className="kh-notes-ts">
                                                    Saved at: {fmtMDY(card.date)}
                                                </div>
                                            </div>
                                        </div>
                                        {showBadges && isTopRowStart && (
                                            <div
                                                className="kh-tl-badge kh-tl-start"
                                                aria-label="Timeline start: latest scenario"
                                            >
                                                Latest Scenario
                                            </div>
                                        )}
                                        {/* Oldest Scenario badge hidden per request */}
                                        <div className="kh-tooltip" role="tooltip">
                                            {flipped.has(card.id)
                                                ? "Click to view Scenario Details"
                                                : "Click to view Forecaster Notes"}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
