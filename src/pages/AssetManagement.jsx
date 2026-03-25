import React, { useLayoutEffect, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { Search, ChevronDown, Pencil, Trash2, ListPlus } from "lucide-react";



import LoggedInParent from "../components/LoggedInParent";
import UserTable from "../components/UserTable";
import "../styles/UserManagement.css";

/* ---------- helpers (same as UM) ---------- */
function useAnchorRect(open, ref) {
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

function placePopup(anchorRect, optionCount) {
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

// Removed local static seed; use API-only data

const SORT_KEYS = {
  region: "region",
  asset: "asset",
  indication: "indication",
  subIndication: "subIndication",
  phase: "phase",
};

/* ---------- Warn modal ---------- */
function WarningModal({ message, onClose }) {
  if (!message) return null;
  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onClose} />
      <div className="um-modal__dialog" role="dialog" aria-modal="true">
        <div className="um-modal__title" style={{ color: "var(--badge-red-bg)" }}>Missing Required Fields</div>
        <div className="um-modal__body">{message}</div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={onClose}>OK</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ---------- Confirm modal ---------- */
function ConfirmModal({ type, name, onYes, onNo }) {
  if (!type) return null;
  const msg =
    type === "update" && name ? `Are you sure you want to update ${name}?` :
      type === "delete" && name ? `Are you sure you want to delete ${name}?` :
        "Are you sure you want to add this record?";
  return createPortal(
    <div className="um-modal">
      <div className="um-modal__backdrop" onClick={onNo} />
      <div className="um-modal__dialog" role="dialog" aria-modal="true">
        <div className="um-modal__title">Please Confirm</div>
        <div className="um-modal__body">{msg}</div>
        <div className="um-modal__actions">
          <button className="um-btn um-btn--primary" onClick={onYes}>Yes</button>
          <button className="um-btn" onClick={onNo}>No</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* ---------- Segmented pills (local) ---------- */
function SegTabs() {
  const location = useLocation();
  const navigate = useNavigate();

  // Left tab active only when you're on /models/create-wizard
  const isCreate = /(?:^|\/)models\/create-wizard(?:\/|$)/i.test(location.pathname);
  const [pos, setPos] = useState(isCreate ? 0 : 1);

  useEffect(() => {
    setPos(/(?:^|\/)models\/create-wizard(?:\/|$)/i.test(location.pathname) ? 0 : 1);
  }, [location.pathname]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  const go = (path, index) => (e) => {
    e.preventDefault();
    setPos(index);
    setTimeout(() => navigate(path), 160);
  };

  return (
    <div className={`segpill ${pos === 1 ? "is-right" : "is-left"}`} role="tablist" aria-label="Switch model views">
      <a
        href="/models/create-wizard"
        onClick={go("/models/create-wizard", 0)}
        className={`segpill__tab ${pos === 0 ? "is-active" : ""}`}
        role="tab"
        aria-selected={pos === 0}
      >
        Create Model
      </a>
      <a
        href="/asset-management"
        onClick={go("/asset-management", 1)}
        className={`segpill__tab ${pos === 1 ? "is-active" : ""}`}
        role="tab"
        aria-selected={pos === 1}
      >
        Asset Indication Management
      </a>
      <span className="segpill__thumb" aria-hidden="true" />
    </div>
  );
}

export default function AssetManagement() {
  const [tab, setTab] = useState(1); // 1 = Asset Indication (default)
  const [query, setQuery] = useState("");
  const [data, setData] = useState([]);

  // Left form (Region input, Phase dropdown)
  const [region, setRegion] = useState("");
  const [asset, setAsset] = useState("");
  const [indication, setIndication] = useState("");
  const [subIndication, setSubIndication] = useState("");
  const [phase, setPhase] = useState("");

  // Phase dropdown
  const PHASE_OPTS = ["Pipeline", "Inline"];
  const phaseBtnRef = useRef(null);
  const [phaseOpen, setPhaseOpen] = useState(false);
  const phaseRect = useAnchorRect(phaseOpen, phaseBtnRef);
  const phasePos = placePopup(phaseRect, PHASE_OPTS.length);

  const [editId, setEditId] = useState(null);
  const [confirmType, setConfirmType] = useState(null);
  const [confirmName, setConfirmName] = useState("");
  const [deleteId, setDeleteId] = useState(null);

  const [errs, setErrs] = useState({
    region: false, asset: false, indication: false, phase: false
  });
  const [warnMsg, setWarnMsg] = useState("");

  const resetForm = () => {
    setEditId(null);
    setRegion(""); setAsset(""); setIndication(""); setSubIndication(""); setPhase("");
    setQuery("");
    setSort({ key: null, dir: null });
    setPhaseOpen(false);
    setErrs({ region: false, asset: false, indication: false, phase: false });
    setWarnMsg("");
  };

  const getMissing = () => {
    const flags = {
      region: !region.trim(),
      asset: !asset.trim(),
      indication: !indication.trim(),
      phase: !phase.trim(),
    };
    const missing = [];
    if (flags.region) missing.push("Region");
    if (flags.asset) missing.push("Asset Name");
    if (flags.indication) missing.push("Indication");
    if (flags.phase) missing.push("Model Phase");
    return { flags, missing };
  };

  const handleConfirmClick = () => {
    const { flags, missing } = getMissing();
    if (missing.length) {
      setErrs(flags);
      setWarnMsg(`Please fill: ${missing.join(", ")}.`);
      return;
    }
    const isUpdate = Boolean(editId);
    setConfirmType(isUpdate ? "update" : "add");
    setConfirmName(asset.trim());
  };

  const handleEdit = useCallback((id) => {
    const row = data.find(d => d.id === id);
    if (!row) return;
    setEditId(id);
    setRegion(row.region);
    setAsset(row.asset);
    setIndication(row.indication);
    setSubIndication(row.subIndication || "");
    setPhase(row.phase);
  }, [data]);

  const handleDelete = useCallback((id) => {
    const row = data.find(d => d.id === id);
    setDeleteId(id);
    setConfirmName(row ? `${row.asset} – ${row.indication}` : "");
    setConfirmType("delete");
  }, [data]);

  const closeModal = () => { setConfirmType(null); setDeleteId(null); setConfirmName(""); };

  const doModalYes = () => {
    if (confirmType === "delete") {
      setData(prev => prev.filter(r => r.id !== deleteId));
      closeModal();
      if (editId && editId === deleteId) resetForm();
      return;
    }
    if (confirmType === "add") {
      const nextId = data.length ? Math.max(...data.map(d => d.id)) + 1 : 1;
      setData(prev => [
        ...prev,
        { id: nextId, region: region.trim(), asset: asset.trim(), indication: indication.trim(), subIndication: subIndication.trim(), phase: phase.trim() }
      ]);
      resetForm();
      closeModal();
      return;
    }
    if (confirmType === "update") {
      setData(prev =>
        prev.map(r => r.id === editId
          ? { ...r, region: region.trim(), asset: asset.trim(), indication: indication.trim(), subIndication: subIndication.trim(), phase: phase.trim() }
          : r
        )
      );
      resetForm();
      closeModal();
    }
  };

  // sorting + filtered rows
  const [sort, setSort] = useState({ key: null, dir: null });
  const handleSort = (nextKey, nextDir) => setSort({ key: nextKey, dir: nextDir });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let arr = data.filter(r =>
      !q ||
      r.region.toLowerCase().includes(q) ||
      r.asset.toLowerCase().includes(q) ||
      r.indication.toLowerCase().includes(q) ||
      (r.subIndication || "").toLowerCase().includes(q) ||
      r.phase.toLowerCase().includes(q)
    );

    if (sort.key && sort.dir) {
      const field = SORT_KEYS[sort.key];
      arr = [...arr].sort((a, b) => {
        const va = String(a[field] ?? "").toLowerCase();
        const vb = String(b[field] ?? "").toLowerCase();
        if (va < vb) return sort.dir === "asc" ? -1 : 1;
        if (va > vb) return sort.dir === "asc" ? 1 : -1;
        return 0;
      });
    } else {
      arr = [...arr].sort((a, b) => a.id - b.id);
    }
    return arr;
  }, [query, sort, data]);

  const columns = useMemo(() => ([
    { key: "region", header: "Region", sortable: true, minCh: 12 },
    { key: "asset", header: "Asset Name", sortable: true, minCh: 14 },
    { key: "indication", header: "Indication", sortable: true, minCh: 12 },
    { key: "subIndication", header: "Sub-Indication", sortable: true, minCh: 14 },
    { key: "phase", header: "Model Phase", sortable: true, minCh: 10 }, // plain text in table
  ]), []);

  const isOverlayOpen = Boolean(confirmType);

  return (
    <LoggedInParent active="model">
      <div className="um-shell">
        {/* LEFT PANEL */}
        <aside className={`um-left ${isOverlayOpen ? "um-blur" : ""}`}>
          <div className="um-left__hdr um-left__hdr--center">
            {editId ? <Pencil className="um-left__glyph" size={20} aria-label="Editing" /> : <ListPlus className="um-left__glyph" size={20} aria-label="Add" />}
            <span className="um-left__title">Asset Summary</span>
          </div>

          {/* Region — input */}
          <div className="um-field">
            <input
              className={`um-input ${errs.region ? "is-invalid" : ""}`}
              placeholder="Region"
              value={region}
              onChange={(e) => { setRegion(e.target.value); if (errs.region) setErrs(p => ({ ...p, region: false })); }}
            />
          </div>

          {/* Asset Name */}
          <div className="um-field">
            <input
              className={`um-input ${errs.asset ? "is-invalid" : ""}`}
              placeholder="Asset Name"
              value={asset}
              onChange={(e) => { setAsset(e.target.value); if (errs.asset) setErrs(p => ({ ...p, asset: false })); }}
            />
          </div>

          {/* Indication */}
          <div className="um-field">
            <input
              className={`um-input ${errs.indication ? "is-invalid" : ""}`}
              placeholder="Indication"
              value={indication}
              onChange={(e) => { setIndication(e.target.value); if (errs.indication) setErrs(p => ({ ...p, indication: false })); }}
            />
          </div>

          {/* Sub-Indication (optional) */}
          <div className="um-field">
            <input
              className="um-input"
              placeholder="Sub-Indication"
              value={subIndication}
              onChange={(e) => setSubIndication(e.target.value)}
            />
          </div>

          {/* Model Phase — dropdown */}
          <div className="um-field um-advselect">
            <button
              type="button"
              ref={phaseBtnRef}
              className={`um-advselect__head ${!phase ? "is-placeholder" : ""} ${errs.phase ? "is-invalid" : ""}`}
              aria-invalid={errs.phase ? "true" : "false"}
              onClick={() => setPhaseOpen(v => !v)}
            >
              <span>{phase || "Model Phase"}</span>
              <ChevronDown size={16} />
            </button>
          </div>

          <div className="um-cta-row">
            <button className="um-confirm" type="button" onClick={handleConfirmClick}>Confirm</button>
            {editId && <button className="um-cancel" type="button" onClick={resetForm}>Cancel</button>}
          </div>
        </aside>

        {/* Divider */}
        <div className="um-divider" aria-hidden="true" />

        {/* RIGHT SIDE */}
        <section className={`um-right ${editId ? "is-dimmed" : ""} ${isOverlayOpen ? "um-blur" : ""}`}>
          <div className="um-toolbar">
            <SegTabs />
            <div className="um-search">
              <Search size={16} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by Keyword" />
            </div>
          </div>

          {/* Tab 0 could be your Create Model UI later; we show AIM table by default */}
          <div className="um-table-wrap" hidden={tab !== 1}>
            <UserTable
              columns={columns}
              data={rows}
              sortBy={sort.key}
              sortDir={sort.dir}
              onSort={handleSort}
              actions={useCallback((r) => (
                <>
                  <button className="ut-icon" title="Edit" onClick={() => handleEdit(r.id)}><Pencil size={18} /></button>
                  <button className="ut-icon" title="Delete" onClick={() => handleDelete(r.id)}><Trash2 size={18} /></button>
                </>
              ), [handleEdit, handleDelete])}
            />
          </div>

          {/* Placeholder for Create Model (optional) */}
          <div className="um-table-wrap" hidden={tab !== 0}>
            <div style={{ padding: 16, color: "#6B7280" }}>Create Model - coming soon.</div>
          </div>
        </section>
      </div>

      {/* Phase popup */}
      {phaseOpen && phaseRect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setPhaseOpen(false)} />
          <div className="popup-menu" style={{ top: phasePos.top, left: phasePos.left, width: phasePos.width, maxHeight: phasePos.maxH }}>
            {PHASE_OPTS.map(opt => (
              <button
                key={opt}
                className="popup-option"
                aria-selected={phase === opt}
                onClick={() => { setPhase(prev => prev === opt ? "" : opt); setErrs(p => ({ ...p, phase: false })); setPhaseOpen(false); }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>, document.body)
      }

      <WarningModal message={warnMsg} onClose={() => setWarnMsg("")} />
      <ConfirmModal type={confirmType} name={confirmName} onYes={doModalYes} onNo={closeModal} />
    </LoggedInParent>
  );
}
