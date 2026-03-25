import React, { useMemo, useRef, useEffect, useCallback, useState } from "react";
import { AgGridReact } from "ag-grid-react";
import Avatar from "./Avatar";
import { ChevronRight } from "lucide-react";

/* AG Grid styles */
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";

/* v32 modules */
import { ModuleRegistry } from "ag-grid-community";
import { ClientSideRowModelModule } from "ag-grid-community";
import { MasterDetailModule } from "@ag-grid-enterprise/master-detail";
import { SetFilterModule } from "@ag-grid-enterprise/set-filter";
import { MenuModule } from "@ag-grid-enterprise/menu";
ModuleRegistry.registerModules([
  ClientSideRowModelModule,
  MasterDetailModule,
  SetFilterModule,
  MenuModule,
]);

/* Styles */
import "../styles/ExpandableTable.css";

/* helpers */
const keyFromRow = (r) => (r.email || r.name || "").toLowerCase();
const isInteractive = (el) => {
  if (!el || el === document.body) return false;
  const selector =
    'button,[role="button"],a,input,select,textarea,label,.ag-checkbox-input-wrapper,svg';
  return el.closest(selector) != null;
};

/* ---------- Header (label + filter + carets) ---------- */
function XtHeader(props) {
  const { api, column, displayName, enableSorting, progressSort } = props;
  const [sortState, setSortState] = useState(column.getSort());
  const [filtered, setFiltered] = useState(() => {
    try { return !!column.isFilterActive?.(); } catch { return false; }
  });
  const btnRef = useRef(null);

  const openSetFilter = (e) => {
    e.stopPropagation();
    api.showColumnFilter(column.getColId(), btnRef.current || e.currentTarget);
  };

  const setSort = (dir) => (e) => {
    e.stopPropagation();
    const cur = column.getSort();
    const colId = column.getColId();
    if (cur === dir) {
      api.applyColumnState({ defaultState: { sort: null }, state: [] });
    } else {
      api.applyColumnState({ defaultState: { sort: null }, state: [{ colId, sort: dir }] });
    }
  };

  useEffect(() => {
    const onSortChanged = () => setSortState(column.getSort());
    const onFilterChanged = () => {
      try { setFiltered(!!column.isFilterActive?.()); } catch { setFiltered(false); }
    };
    api.addEventListener("sortChanged", onSortChanged);
    api.addEventListener("filterChanged", onFilterChanged);
    return () => {
      api.removeEventListener("sortChanged", onSortChanged);
      api.removeEventListener("filterChanged", onFilterChanged);
    };
  }, [api, column]);

  const showFilterBtn = !column.getColDef()?.suppressHeaderMenuButton;

  return (
    <div className="xt-hdr">
      {/* simple left-aligned label */}
      <button
        type="button"
        className="xt-hlabel"
        title={displayName}
        onClick={() => enableSorting && typeof progressSort === "function" && progressSort()}
      >
        {displayName}
      </button>

      <div className="xt-hright">
        {showFilterBtn && (
          <button
            ref={btnRef}
            type="button"
            className={`xt-hbtn ${filtered ? "is-active" : ""}`}
            aria-label={`Filter ${displayName}`}
            title="Filter"
            onClick={openSetFilter}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 5h18l-7 8v5l-4 1v-6L3 5z" fill="currentColor" />
            </svg>
          </button>
        )}
        {enableSorting && (
          <span className={`xt-sort ${sortState ? "is-active" : ""}`}>
            <button className="xt-caret-btn" aria-label="Sort ascending" onClick={setSort("asc")}>
              <span className={`xt-caret up ${sortState === "asc" ? "on" : ""}`} />
            </button>
            <button className="xt-caret-btn" aria-label="Sort descending" onClick={setSort("desc")}>
              <span className={`xt-caret down ${sortState === "desc" ? "on" : ""}`} />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------- Name cell (chevron + avatar + name) ---------- */
function NameCellRenderer(props) {
  const { data, node } = props;
  const [expanded, setExpanded] = useState(!!node.expanded);

  useEffect(() => {
    const onChange = () => setExpanded(!!node.expanded);
    node.addEventListener("expandedChanged", onChange);
    return () => node.removeEventListener("expandedChanged", onChange);
  }, [node]);

  const toggle = () => node.setExpanded(!node.expanded);

  const displayName = [data?.given_name, data?.family_name]
    .filter(Boolean)
    .join(" ") || data?.name || "";

  return (
    <div className="xt-user">
      <button
        type="button"
        className="xt-toggle"
        aria-expanded={expanded}
        aria-label={expanded ? "Collapse" : "Expand"}
        title={expanded ? "Collapse" : "Expand"}
      >
        <ChevronRight size={18} className="xt-chevron" />
      </button>
      <span className="xt-avatar">
        <Avatar userId={data?.uid || data?.id} name={displayName} email={data?.email} size={28} />
      </span>
      <span className="xt-text">{displayName}</span>
    </div>
  );
}

/* ---------- Models pill cell ---------- */
function ModelsCellRenderer(props) {
  const { data, node } = props;
  const [expanded, setExpanded] = useState(!!node.expanded);

  useEffect(() => {
    const onChange = () => setExpanded(!!node.expanded);
    node.addEventListener("expandedChanged", onChange);
    return () => node.removeEventListener("expandedChanged", onChange);
  }, [node]);

  const cnt = data?.models?.length || 0;

  // Render as non-interactive content so row-wide click handles expansion
  return (
    <span className="xt-pill" aria-expanded={expanded}>
      {cnt} model{cnt === 1 ? "" : "s"}
    </span>
  );
}

/* ---------- Detail renderer ---------- */
/* Note: This component is hoisted later inside ExpandableTable to allow access
   to parent callbacks (onOpenFeature/onOpenAsset). Kept here for reference. */
function BaseDetailRenderer({ data: g }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const BASE_ASSET_COLUMNS = ["Enhertu", "Datroway", "I-DXd"];
  const presentAssets = Array.from(new Set((g.models || []).map((m) => m.asset).filter(Boolean)));
  const orderedAssets = [
    ...BASE_ASSET_COLUMNS.filter((a) => presentAssets.includes(a)),
    ...presentAssets.filter((a) => !BASE_ASSET_COLUMNS.includes(a)).sort((a, b) => a.localeCompare(b)),
  ];
  const byAsset = Object.fromEntries(orderedAssets.map((a) => [a, []]));
  for (const m of g.models || []) if (byAsset[m.asset]) byAsset[m.asset].push(m.indication);

  return (
    <div className={`xt-detail-anim ${mounted ? "is-open" : ""}`}>
      <div className="xt-exp-inner">
        {/* Management pills removed as per requirement */}
        <div className="am-hscroll">
          <div className="am-grid am-grid--scroll">
            {orderedAssets.map((asset) => {
              const list = byAsset[asset] || [];
              if (!list.length) return null;
              const cls =
                asset === "Enhertu" ? "am-head am-head--enhertu" :
                  asset === "Datroway" ? "am-head am-head--datroway" :
                    asset === "I-DXd" ? "am-head am-head--idxd" : "am-head am-head--other";
              return (
                <div className="am-col" key={`${g.key}-${asset}`}>
                  <div className={cls} title={asset}>{asset}</div>
                  <div className="am-body">
                    {list.map((ind, i) => (
                      <div className="am-pill am-ind" key={`${asset}-${i}`} title={ind}>{ind}</div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="am-summary">Total Models: {g.models?.length || 0}</div>
      </div>
    </div>
  );
}

/* ---------- Main ---------- */
export default function ExpandableTable({
  data = [],
  actions,
  sortBy = null,
  sortDir = null,
  onSort,
}) {
  const apiRef = useRef(null);
  const wrapRef = useRef(null);

  /* group by user */
  const rows = useMemo(() => {
    const map = new Map();
    for (const r of data) {
      const key = keyFromRow(r);
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, {
          key,
          uid: r.uid,
          name: r.name,
          email: r.email,
          org: r.org || "",
          access: r.access || "",
          geography: r.geography || "",
          bu: r.bu || "",
          models: [],
        });
      }
      if (r.asset || r.indication) {
        map.get(key).models.push({ id: r.id, asset: r.asset, indication: r.indication });
      }
    }
    const arr = Array.from(map.values());

    const field = (g, k) =>
      k === "org" ? g.org :
        k === "access" ? g.access :
          k === "geography" ? g.geography :
            k === "bu" ? g.bu :
              k === "asset" ? String(g.models?.length ?? 0) :
                g.name;

    if (sortBy && sortDir) {
      arr.sort((a, b) => {
        const va = field(a, sortBy)?.toString().toLowerCase() ?? "";
        const vb = field(b, sortBy)?.toString().toLowerCase() ?? "";
        if (va < vb) return sortDir === "asc" ? -1 : 1;
        if (va > vb) return sortDir === "asc" ? 1 : -1;
        return 0;
      });
    }

    return arr;
  }, [data, sortBy, sortDir]);

  /* Set Filter defaults */
  const setFilterParams = useMemo(() => ({
    suppressMiniFilter: false,
    suppressSelectAll: false,
    includeBlanksInSelection: true,
    buttons: ["reset", "apply"],
    closeOnApply: true,
    debounceMs: 150,
    caseSensitive: false,
    textFormatter: (v) => String(v ?? "").toLowerCase(),
  }), []);

  /* columns */
  const columnDefs = useMemo(() => {
    const defs = [
      {
        headerName: "Name",
        colId: "name",
        valueGetter: (p) => p.data?.name || "",
        minWidth: 220,
        maxWidth: 300,
        headerComponent: XtHeader,
        // 👇 No spacer/ghosts — header is plain left-aligned like others
        headerComponentParams: {},
        headerClass: "ut-left",
        filter: "agSetColumnFilter",
        filterParams: setFilterParams,
        cellRenderer: NameCellRenderer,
      },
      {
        headerName: "Organization",
        colId: "org",
        valueGetter: (p) => p.data?.org || "",
        minWidth: 180,
        headerComponent: XtHeader,
        headerClass: "ut-left",
        filter: "agSetColumnFilter",
        filterParams: setFilterParams,
        cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
      },
      {
        headerName: "Business Function",
        colId: "bu",
        valueGetter: (p) => p.data?.bu || "",
        minWidth: 180,
        headerComponent: XtHeader,
        headerClass: "ut-left",
        filter: "agSetColumnFilter",
        filterParams: setFilterParams,
        cellRenderer: (p) => {
          const val = String(p.value || "");
          const tone = val === "Forecasting" ? "blue" : (val === "Insights" ? "green" : (val === "Executive" ? "brand" : "gray"));
          return <span className={`ut-txt ut-txt-${tone}`}>{val}</span>;
        },
      },
      {
        headerName: "Admin User",
        colId: "access",
        valueGetter: (p) => p.data?.access || "",
        minWidth: 140,
        headerComponent: XtHeader,
        headerClass: "ut-left",
        filter: "agSetColumnFilter",
        filterParams: setFilterParams,
        cellRenderer: (p) => {
          // Logic matching UserManagement: strict check on "AdminUser" or case-insensitive fallback
          // UserManagement uses: r.access === "AdminUser"
          // We'll keep the robust check but update styling to match UserManagement EXACTLY
          const val = String(p.data?.access || "");
          const isAdmin = val === "AdminUser" || val.toLowerCase() === "admin user";
          return (
            <span
              className={isAdmin ? "ut-txt ut-txt-green" : "ut-txt"}
              style={isAdmin ? undefined : { color: "var(--badge-red-bg)" }}
            >
              {isAdmin ? "Yes" : "No"}
            </span>
          );
        },
      },
      {
        headerName: "Models",
        colId: "modelsCount",
        minWidth: 120,
        maxWidth: 200,
        // match UM behavior: content-hugging with min width, no flex/max
        sortable: false,
        filter: false,
        suppressHeaderMenuButton: true,
        headerComponent: XtHeader,
        headerClass: "ut-left",
        cellRenderer: ModelsCellRenderer,
      },
      ...(typeof actions === "function"
        ? [{
          headerName: "Actions",
          colId: "__actions__",
          minWidth: 60,
          maxWidth: 160,
          resizable: false,
          sortable: false,
          filter: false,
          suppressHeaderMenuButton: true,
          headerComponent: XtHeader,
          headerClass: "ut-center",
          cellClass: "ut-actions xt-actions ut-center",
          cellRenderer: (p) => (
            <div className="ut-actions-inner" onClick={(e) => e.stopPropagation()}>
              {actions(p.data)}
            </div>
          ),
        }]
        : []),
    ];
    // Ensure the last column is not resizable (hide resize handle on the edge)
    if (defs.length) {
      const last = defs[defs.length - 1] || {};
      defs[defs.length - 1] = { ...last, resizable: false };
    }
    return defs;
  }, [actions, setFilterParams]);

  /* master/detail */
  const isRowMaster = useCallback((r) => Array.isArray(r.models) && r.models.length > 0, []);
  const getRowId = useCallback((p) => p.data?.key || keyFromRow(p.data) || "", []);

  /* sizing */
  const gridReadyRef = useRef(false);
  const dataRenderedRef = useRef(false);
  const fitQueuedRef = useRef(false);
  const autoSizeAll = useCallback(() => {
    const api = apiRef.current; if (!api) return;
    api.autoSizeAllColumns({ skipHeader: false });
  }, []);
  const maybeFitToGrid = useCallback(() => {
    const api = apiRef.current, wrap = wrapRef.current;
    if (!api || !wrap) return;

    // Measure current total visible column width
    const state = api.getColumnState() || [];
    const total = state.reduce((s, c) => (c.hide ? s : s + (c.width || 0)), 0);

    // Find AG Grid's scrollable viewport to detect vertical scrollbar presence
    const viewport = wrap.querySelector('.ag-center-cols-viewport')
      || wrap.querySelector('.ag-body-viewport')
      || wrap.querySelector('.ag-body-horizontal-scroll-viewport')
      || wrap;
    const vHasScroll = viewport.scrollHeight > (viewport.clientHeight + 1);
    const vbarW = Math.max(0, (viewport.offsetWidth - viewport.clientWidth) || 0);

    // Available width for columns should exclude the vertical scrollbar width
    const containerW = (wrap.clientWidth || 0) - (vHasScroll ? vbarW : 0);
    const threshold = Math.max(0, containerW - 2);

    // If vertical scrollbar is visible, keep natural column widths so that
    // horizontal overflow can appear as needed. Only fit when no vertical scroll.
    if (!vHasScroll && total < threshold) {
      api.sizeColumnsToFit();
    }
  }, []);
  const scheduleRobustFit = useCallback((attempt = 0) => {
    if (fitQueuedRef.current) return;
    fitQueuedRef.current = true;
    const run = () => {
      const wrap = wrapRef.current;
      fitQueuedRef.current = false;
      if (!apiRef.current || !wrap) return;
      if ((wrap.clientWidth || 0) <= 0) {
        if (attempt < 10) requestAnimationFrame(() => scheduleRobustFit(attempt + 1));
        return;
      }
      try { autoSizeAll(); } catch { }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(() => { try { maybeFitToGrid(); } catch { } }, 0);
        });
      });
    };
    const fonts = (document && document.fonts && document.fonts.ready) || null;
    if (fonts && typeof fonts.then === "function") fonts.then(run).catch(run);
    else run();
  }, [autoSizeAll, maybeFitToGrid]);

  const contentThenMaybeFit = useCallback(() => {
    if (!gridReadyRef.current || !dataRenderedRef.current) {
      requestAnimationFrame(() => scheduleRobustFit());
      return;
    }
    scheduleRobustFit();
  }, [scheduleRobustFit]);

  useEffect(() => {
    const onResize = () => maybeFitToGrid();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [maybeFitToGrid]);

  const onGridReady = useCallback((p) => {
    apiRef.current = p.api;
    gridReadyRef.current = true;
    if (sortBy && sortDir) {
      p.api.applyColumnState({ defaultState: { sort: null }, state: [{ colId: sortBy, sort: sortDir }] });
    }
    contentThenMaybeFit();
  }, [sortBy, sortDir, contentThenMaybeFit]);

  const onFirstDataRendered = useCallback(() => { dataRenderedRef.current = true; contentThenMaybeFit(); }, [contentThenMaybeFit]);
  const onGridSizeChanged = useCallback(() => maybeFitToGrid(), [maybeFitToGrid]);

  const onSortChanged = useCallback(() => {
    if (!onSort || !apiRef.current) return;
    const st = apiRef.current.getColumnState() || [];
    const active = st.find((s) => s.sort);
    if (!active) return onSort(null, null);
    onSort(active.colId, active.sort);
  }, [onSort]);

  /* click anywhere on the row (non-interactive area) to toggle */
  const onRowClicked = useCallback((e) => {
    if (!e?.node || !isRowMaster(e.node.data)) return;
    // Toggle expansion on any click within the row, including text and empty areas
    e.node.setExpanded(!e.node.expanded);
  }, []);

  // Detail renderer bound to provided callbacks
  function DetailRenderer(props) {
    return <BaseDetailRenderer {...props} />;
  }

  return (
    <div
      ref={wrapRef}
      className="ag-theme-alpine ut-ag-wrap"
      style={{ width: "100%", height: "100%" }}
    >
      <AgGridReact
        rowData={rows}
        columnDefs={columnDefs}
        getRowId={getRowId}
        defaultColDef={{
          resizable: true,
          sortable: true,
          filter: true,
          floatingFilter: false,
          suppressHeaderMenuButton: false,
          headerComponent: XtHeader,
          menuTabs: ["filterMenuTab"],
          headerClass: "ut-left",
          // Align column width behavior with UserTable: avoid cramped headers
          minWidth: 120,
        }}
        masterDetail
        isRowMaster={isRowMaster}
        detailCellRenderer={DetailRenderer}
        detailRowAutoHeight
        animateRows
        suppressCellFocus
        ensureDomOrder
        autoSizeStrategy={{ type: "fitCellContents" }}
        popupParent={wrapRef.current || document.body}
        suppressMasterDetailAutoColumn={true}
        onGridReady={onGridReady}
        onFirstDataRendered={onFirstDataRendered}
        onGridSizeChanged={onGridSizeChanged}
        onSortChanged={onSortChanged}
        onRowClicked={onRowClicked}
      />
    </div>
  );
}
