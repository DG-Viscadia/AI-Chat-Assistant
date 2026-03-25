import React, { useMemo, useRef, useCallback, useEffect, useState } from "react";
import { AgGridReact } from "ag-grid-react";

/* Core styles */
import "ag-grid-community/styles/ag-grid.css";
import "ag-grid-community/styles/ag-theme-alpine.css";

/* AG Grid v32 modules */
import { ModuleRegistry } from "ag-grid-community";
import { ClientSideRowModelModule } from "ag-grid-community";
import { SetFilterModule } from "@ag-grid-enterprise/set-filter";
import { MenuModule } from "@ag-grid-enterprise/menu";
ModuleRegistry.registerModules([ClientSideRowModelModule, SetFilterModule, MenuModule]);

import "../styles/UserTable.css";

/* helpers */
const isISO = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const parseToDate = (v) => {
  if (!v) return null;
  if (isISO(v)) return new Date(`${v}T00:00:00`);
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const looksLikeDateCol = (col) => {
  if (col.type === "date" || col.isDate) return true;
  const k = String(col.key || "").toLowerCase();
  if (k === "start" || k === "due" || k === "updated" || k.endsWith("date")) return true;
  const h = String(col.header || "").toLowerCase();
  return h.includes("date");
};

/* ---------- Custom header: title + funnel + carets ---------- */
function UtHeader(props) {
  const { api, column, displayName, enableSorting, progressSort } = props;
  const [sortState, setSortState] = useState(column.getSort());
  const [filtered, setFiltered] = useState(() => {
    try { return !!column.isFilterActive?.(); } catch { return false; }
  });
  const btnRef = useRef(null);

  // Open Set Filter (not column menu)
  const openSetFilter = (e) => {
    e.stopPropagation();
    api.showColumnFilter(column.getColId(), btnRef.current || e.currentTarget);
  };

  const setSort = (dir) => (e) => {
    e.stopPropagation();
    const current = column.getSort();
    const colId = column.getColId();
    if (current === dir) {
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
      try {
        api.removeEventListener("sortChanged", onSortChanged);
        api.removeEventListener("filterChanged", onFilterChanged);
      } catch (e) {
        // ignore if grid is destroyed
      }
    };
  }, [api, column]);

  const showFilterBtn = !column.getColDef()?.suppressHeaderMenuButton;

  return (
    <div className="ut-hdr">
      <button
        type="button"
        className="ut-hlabel"
        title={displayName}
        onClick={() => enableSorting && typeof progressSort === "function" && progressSort()}
      >
        {displayName}
      </button>

      <div className="ut-hright">
        {showFilterBtn && (
          <button
            ref={btnRef}
            type="button"
            className={`ut-hbtn ${filtered ? "is-active" : ""}`}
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
          <span className={`ut-sort ${sortState ? "is-active" : ""}`}>
            <button className="ut-caret-btn" aria-label="Sort ascending" onClick={setSort("asc")}>
              <span className={`ut-caret up ${sortState === "asc" ? "on" : ""}`} />
            </button>
            <button className="ut-caret-btn" aria-label="Sort descending" onClick={setSort("desc")}>
              <span className={`ut-caret down ${sortState === "desc" ? "on" : ""}`} />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------- Grid wrapper ---------- */
export default function UserTable({
  columns = [],
  data = [],
  actions,
  rowKey = "id",
  zebra = true,
  onSort,
  sortBy = null,
  sortDir = null,
  noRowsText = "No Data Available",
}) {

  const gridApiRef = useRef(null);
  const wrapperRef = useRef(null); // used to scope popups to our themed wrapper
  const gridReadyRef = useRef(false);
  const dataRenderedRef = useRef(false);
  const fitQueuedRef = useRef(false);

  /* Set Filter options */
  const setFilterParams = useMemo(
    () => ({
      suppressMiniFilter: false,
      suppressSelectAll: false,
      includeBlanksInSelection: true,
      buttons: ["reset", "apply"],
      closeOnApply: true,
      debounceMs: 150,
      caseSensitive: false,
      textFormatter: (v) => String(v ?? "").toLowerCase(),
    }),
    []
  );

  const defaultColDef = useMemo(
    () => ({
      resizable: true,
      sortable: true,
      filter: true,
      floatingFilter: false,
      suppressHeaderMenuButton: false,
      headerComponent: UtHeader,
      menuTabs: ["filterMenuTab"],
      minWidth: 180, // avoids cramped headers
    }),
    []
  );

  /* Build columnDefs */
  const agColumnDefs = useMemo(() => {
    const defs = columns.map((col) => {
      const key = col.key;
      const isDate = looksLikeDateCol(col);
      const fieldName = col.field || col.sortField || key;

      const userValueGetter =
        typeof col.valueGetter === "function"
          ? (p) => col.valueGetter(p.data, p)
          : typeof col.value === "function"
            ? (p) => col.value(p.data, p)
            : null;
      // Allow a separate value for filtering (e.g., computed display string) without affecting render
      const filterValueGetter =
        typeof col.filterValue === "function"
          ? (p) => col.filterValue(p.data, p)
          : null;

      const base = {
        headerName: col.header,
        colId: key,
        field: (userValueGetter || filterValueGetter) ? undefined : fieldName,
        valueGetter: userValueGetter || filterValueGetter || undefined,
        sortable: col.sortable !== false,
        headerClass:
          col.headerAlign === "center" ? "ut-center" :
            col.headerAlign === "right" ? "ut-right" : "ut-left",
        cellClass: `${col.className || ""} ${col.cellAlign ? `ut-${col.cellAlign}` : "ut-left"}`.trim(),
        cellRenderer: col.render ? (p) => col.render(p.data, p) : undefined,
        menuTabs: col.filter === false ? [] : ["filterMenuTab"],
        suppressHeaderMenuButton: col.filter === false,
      };

      if (col.filter === false) return { ...base, filter: false };

      if (isDate) {
        return {
          ...base,
          filter: "agDateColumnFilter",
          filterParams: {
            comparator: (filterLocalDateAtMidnight, cellValue) => {
              const d = parseToDate(cellValue);
              if (!d) return -1;
              const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
              return a - filterLocalDateAtMidnight.getTime();
            },
            browserDatePicker: true,
          },
        };
      }

      // Set Filter default
      return {
        ...base,
        filter: "agSetColumnFilter",
        filterParams: col.filterParams ? { ...setFilterParams, ...col.filterParams } : setFilterParams,
      };
    });

    if (typeof actions === "function") {
      defs.push({
        headerName: "Actions",
        colId: "__actions__",
        maxWidth: 160,
        sortable: false,
        filter: false,
        suppressHeaderMenuButton: true,
        resizable: false,
        headerClass: "ut-center",
        cellClass: "ut-actions ut-center",
        minWidth: 112,
        cellRenderer: (p) => <div className="ut-actions-inner">{actions(p.data)}</div>,
      });
    }
    // Ensure the last visible column does not show a resize handle
    if (defs.length) {
      const last = defs[defs.length - 1] || {};
      defs[defs.length - 1] = { ...last, resizable: false };
    }
    return defs;
  }, [columns, actions, setFilterParams]);

  const getRowId = useCallback(
    (params) => {
      const id = typeof rowKey === "function" ? rowKey(params.data) : params.data?.[rowKey];
      return String(id ?? "");
    },
    [rowKey]
  );

  /* ---------- sizing strategy ---------- */

  const autoSizeAll = useCallback(() => {
    const api = gridApiRef.current;
    if (!api) return;
    api.autoSizeAllColumns({ skipHeader: false });
  }, []);

  const maybeFitToGrid = useCallback(() => {
    const api = gridApiRef.current;
    const wrap = wrapperRef.current;
    if (!api || !wrap) return;
    const state = api.getColumnState() || [];
    const totalColsWidth = state.reduce((sum, s) => (s.hide ? sum : sum + (s.width || 0)), 0);
    const gridWidth = wrap.clientWidth || 0;
    if (totalColsWidth < gridWidth - 2) api.sizeColumnsToFit();
  }, []);

  // Ensure grid and fonts/layout are ready before sizing; coalesce rapid calls
  const scheduleRobustFit = useCallback((attempt = 0) => {
    if (fitQueuedRef.current) return; // coalesce
    fitQueuedRef.current = true;
    const run = () => {
      const api = gridApiRef.current;
      const wrap = wrapperRef.current;
      fitQueuedRef.current = false;
      if (!api || !wrap) return;
      // If wrapper has no width yet (e.g., CSS transitions), retry a few times
      if ((wrap.clientWidth || 0) <= 0) {
        if (attempt < 10) requestAnimationFrame(() => scheduleRobustFit(attempt + 1));
        return;
      }
      try { autoSizeAll(); } catch { }
      // Two RAFs + a micro timeout tends to stabilize layout after fonts load
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(() => {
            try { maybeFitToGrid(); } catch { }
          }, 0);
        });
      });
    };
    // If fonts API is available, wait until fonts are ready once
    const fonts = (document && document.fonts && document.fonts.ready) || null;
    if (fonts && typeof fonts.then === "function") {
      fonts.then(run).catch(run);
    } else {
      run();
    }
  }, [autoSizeAll, maybeFitToGrid]);

  const contentThenMaybeFit = useCallback(() => {
    // Only proceed after grid is ready and data rendered at least once
    if (!gridReadyRef.current || !dataRenderedRef.current) {
      // still queue a fit soon; events will flip the flags
      requestAnimationFrame(() => scheduleRobustFit());
      return;
    }
    scheduleRobustFit();
  }, [scheduleRobustFit]);

  const onGridReady = useCallback(
    (params) => {
      gridApiRef.current = params.api;
      gridReadyRef.current = true;
      if (sortBy && sortDir) {
        params.api.applyColumnState({
          defaultState: { sort: null },
          state: [{ colId: sortBy, sort: sortDir }],
        });
      }
      contentThenMaybeFit();
    },
    [sortBy, sortDir, contentThenMaybeFit]
  );

  const onFirstDataRendered = useCallback(() => {
    dataRenderedRef.current = true;
    contentThenMaybeFit();
  }, [contentThenMaybeFit]);

  const onGridSizeChanged = useCallback(() => {
    maybeFitToGrid();
  }, [maybeFitToGrid]);

  useEffect(() => {
    const onResize = () => maybeFitToGrid();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [maybeFitToGrid]);

  // Re-fit when columns change significantly (avoid re-fitting on every data toggle to prevent jitter)
  useEffect(() => {
    scheduleRobustFit();
  }, [agColumnDefs, scheduleRobustFit]);

  const onSortChanged = useCallback(() => {
    if (!onSort || !gridApiRef.current?.getColumnState) return;
    const state = gridApiRef.current.getColumnState() || [];
    const active = state.find((s) => s.sort);
    if (!active) return onSort(null, null);
    onSort(active.colId, active.sort);
  }, [onSort]);

  return (
    <div
      ref={wrapperRef}
      className={`ag-theme-alpine ut-ag-wrap ${zebra ? "ut-ag-zebra" : ""}`}
      style={{ width: "100%", height: "100%" }}
    >
      <AgGridReact
        rowData={data}
        columnDefs={agColumnDefs}
        defaultColDef={defaultColDef}
        getRowId={getRowId}
        autoSizeStrategy={{ type: "fitCellContents" }}
        headerHeight={null}
        rowHeight={null}
        domLayout="normal"
        suppressCellFocus
        animateRows={true}
        suppressMultiSort
        suppressDragLeaveHidesColumns
        ensureDomOrder
        overlayNoRowsTemplate={`<div class="ag-overlay-no-rows-center">${noRowsText}</div>`}

        /* IMPORTANT: scope popovers (menus/filters) to our wrapper
           so .ut-ag-wrap … CSS affects the filter menu */
        popupParent={wrapperRef.current || document.body}

        onGridReady={onGridReady}
        onFirstDataRendered={onFirstDataRendered}
        onGridSizeChanged={onGridSizeChanged}
        onSortChanged={onSortChanged}
      />
    </div>
  );
}
