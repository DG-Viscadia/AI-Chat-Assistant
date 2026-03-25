import React, { useMemo, useRef, useEffect, useCallback, useState, useImperativeHandle } from "react";
import { AgGridReact } from "ag-grid-react";
import { ChevronRight, RotateCcw } from "lucide-react";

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

/* Styles (reuse same look as Access Management table) */
import "../styles/ExpandableTable.css";

/* ---------- utils ---------- */
const pad2 = (n) => String(n).padStart(2, "0");
const fmtMDY = (iso) => {
	if (!iso) return "-";
	const d = new Date(iso + "T00:00:00");
	return Number.isNaN(d.getTime())
		? "-"
		: `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}/${d.getFullYear()}`;
};

const isInteractive = (el) => {
	if (!el || el === document.body) return false;
	const selector =
		'button,[role="button"],a,input,select,textarea,label,.ag-checkbox-input-wrapper,svg';
	return el.closest(selector) != null;
};

/* ---------- Header (label + filter + carets) ---------- */
function XtHeader(props) {
	const { api, column, displayName, enableSorting, progressSort, onResetAll, getHasAnyFilter } = props;
	const [sortState, setSortState] = useState(column.getSort());
	// Track per-column filter active state for funnel icon highlighting
	const [filtered, setFiltered] = useState(() => {
		try { return !!column.isFilterActive?.(); } catch { return false; }
	});
	const btnRef = useRef(null);
	const colId = column.getColId();
	const initialHas = useMemo(() => {
		if (typeof getHasAnyFilter === 'function') return !!getHasAnyFilter();
		try {
			const m = api?.getFilterModel?.() || {};
			return Object.keys(m).length > 0;
		} catch { return false; }
	}, [api, getHasAnyFilter]);
	const [hasFilters, setHasFilters] = useState(initialHas);

	const openSetFilter = (e) => {
		e.stopPropagation();
		try {
			const colId = column.getColId();
			const anchor = btnRef.current || e.currentTarget;
			if (typeof api.showColumnFilter === 'function') {
				api.showColumnFilter(colId, anchor);
			} else if (typeof api.showColumnMenu === 'function') {
				// Fallback for environments where showColumnFilter isn't available
				api.showColumnMenu(colId, anchor);
			}
		} catch { }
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
		api.addEventListener("sortChanged", onSortChanged);
		return () => api.removeEventListener("sortChanged", onSortChanged);
	}, [api, column]);

	useEffect(() => {
		const onFilterChanged = () => {
			try {
				// Update per-column active state
				setFiltered(!!column.isFilterActive?.());
				// And overall master state, for the reset icon on Cycle column
				if (typeof getHasAnyFilter === 'function') return setHasFilters(!!getHasAnyFilter());
				const m = api?.getFilterModel?.() || {};
				setHasFilters(Object.keys(m).length > 0);
			} catch {
				setFiltered(false);
				setHasFilters(false);
			}
		};
		api.addEventListener('filterChanged', onFilterChanged);
		return () => api.removeEventListener('filterChanged', onFilterChanged);
	}, [api, column, getHasAnyFilter]);

	const showFilterBtn = !column.getColDef()?.suppressHeaderMenuButton;

	const isCycleCol = colId === "cycle";
	const showReset = props.showReset === true;

	return (
		<div className="xt-hdr">
			<div className="xt-hleft">
				{isCycleCol && showReset && typeof onResetAll === 'function' && (
					<button
						type="button"
						className={`xt-hbtn xt-hbtn--reset ${hasFilters ? 'is-active' : ''}`}
						aria-label="Reset filters"
						title="Reset filters"
						onClick={(e) => { e.stopPropagation(); onResetAll(); }}
					>
						<RotateCcw size={14} />
					</button>
				)}
				<button
					type="button"
					className="xt-hlabel"
					title={displayName}
					onClick={() => enableSorting && typeof progressSort === "function" && progressSort()}
				>
					{displayName}
				</button>
			</div>

			<div className="xt-hright">
				{showFilterBtn && (
					<button
						ref={btnRef}
						type="button"
						className={`xt-hbtn ${filtered ? 'is-active' : ''}`}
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

/* ---------- Parent cell (chevron + cycle name) ---------- */
function CycleCellRenderer(props) {
	const { data, node } = props;
	const [expanded, setExpanded] = useState(!!node.expanded);

	useEffect(() => {
		const onChange = () => setExpanded(!!node.expanded);
		node.addEventListener("expandedChanged", onChange);
		return () => node.removeEventListener("expandedChanged", onChange);
	}, [node]);

	// Toggle logic handled by parent row click
	const toggle = () => {
		try { node.setExpanded(!node.expanded); } catch { }
	};

	return (
		<div className="xt-user">
			<button
				type="button"
				className="xt-toggle"
				aria-expanded={expanded}
				aria-label={expanded ? "Collapse" : "Expand"}
				title={expanded ? "Collapse" : "Expand"}
				style={{ pointerEvents: "none" }}
			>
				<ChevronRight size={18} className="xt-chevron" />
			</button>
			<span className="xt-text">{data?.cycle || ""}</span>
		</div>
	);
}

/* ---------- Detail renderer: normal table with AG Grid (sorted by Last Updated DESC) ---------- */
function DetailRenderer({ data, onRegisterViewport, onRegisterDetailApi, getMasterColState, getMasterScrollLeft, setMasterScrollLeft, getSavedDetailModel, notifyRowHeightChanged }) {
	const apiRef = useRef(null);
	const containerRef = useRef(null);

	// Notify parent of height changes immediately on mount
	// Notify parent of height changes immediately on mount
	// Removed to prevent layout thrashing


	const rows = useMemo(() => {
		const arr = Array.isArray(data?.children) ? [...data.children] : [];
		arr.sort((a, b) => new Date(b.updated) - new Date(a.updated));
		return arr;
	}, [data]);

	// Notify parent of height changes even when showing empty state
	// Notify parent of height changes even when showing empty state
	// Removed to prevent layout thrashing


	// Filter config (match parent grid defaults)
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

	// Date filter comparator for ISO (YYYY-MM-DD) or loose values
	const dateFilterParams = useMemo(() => ({
		comparator: (filterLocalDateAtMidnight, cellValue) => {
			if (!cellValue) return -1;
			try {
				const d = new Date(String(cellValue) + "T00:00:00");
				const cell = new Date(d.getFullYear(), d.getMonth(), d.getDate());
				if (cell < filterLocalDateAtMidnight) return -1;
				if (cell > filterLocalDateAtMidnight) return 1;
				return 0;
			} catch { return -1; }
		},
		browserDatePicker: true,
		buttons: ["reset", "apply"],
		closeOnApply: true,
	}), []);

	const cols = useMemo(() => {
		const arr = ([
			{ headerName: "Geography", colId: "geography", valueGetter: p => p.data?.geography || "", minWidth: 170, headerComponent: XtHeader, headerClass: "ut-left", filter: "agSetColumnFilter", filterParams: setFilterParams },
			{ headerName: "Asset", colId: "asset", valueGetter: p => p.data?.asset || "", minWidth: 150, headerComponent: XtHeader, headerClass: "ut-left", filter: "agSetColumnFilter", filterParams: setFilterParams },
			{ headerName: "Indication", colId: "subIndication", valueGetter: p => p.data?.subIndication || "", minWidth: 180, headerComponent: XtHeader, headerClass: "ut-left", filter: "agSetColumnFilter", filterParams: setFilterParams },
			{
				headerName: "Status", colId: "status", valueGetter: p => p.data?.status || "", minWidth: 150, flex: 0.9, headerComponent: XtHeader, headerClass: "ut-left", filter: "agSetColumnFilter", filterParams: setFilterParams, cellRenderer: (p) => {
					const v = String(p.value || "").trim();
					const key = v.toLowerCase().replace(/\s+/g, "");
					let tone = "ut-txt-gray";
					if (key === "locked") tone = "ut-txt-green";
					else if (key.includes("interim+bi")) tone = "ut-txt-orange"; // table-only: Interim + BI in orange
					return <span className={`ut-txt ${tone}`}>{v}</span>;
				}
			},
			{ headerName: "Scenario Name", colId: "scenario", valueGetter: p => p.data?.scenario || "", minWidth: 180, headerComponent: XtHeader, headerClass: "ut-left", filter: "agSetColumnFilter", filterParams: setFilterParams },
			{ headerName: "Saved By", colId: "owner", valueGetter: p => p.data?.owner || "", minWidth: 170, headerComponent: XtHeader, headerClass: "ut-left", filter: "agSetColumnFilter", filterParams: setFilterParams },
			{ headerName: "Saved At", colId: "updated", valueGetter: p => p.data?.updated || "", minWidth: 160, headerComponent: XtHeader, headerClass: "ut-left xt-lastcol", cellClass: "xt-lastcol ut-left", filter: false, suppressHeaderMenuButton: true, cellRenderer: p => <span className="xt-text">{fmtMDY(p.value)}</span> },
		]);
		if (arr.length) {
			const last = arr[arr.length - 1] || {};
			arr[arr.length - 1] = { ...last, resizable: false };
		}
		return arr;
	}, [setFilterParams]);

	// Mirror parent table's sizing behaviour so detail columns fully flex to available width
	const onGridReady = useCallback((p) => {
		apiRef.current = p.api;
		// Default child sort by Last Updated DESC
		p.api.applyColumnState({ defaultState: { sort: null }, state: [{ colId: "updated", sort: "desc" }] });

		// Auto-size to content first
		p.api.autoSizeAllColumns({ skipHeader: false });
		// Then, only if total width is smaller than the viewport, fit to grid
		try {
			const maybeFitToGrid = () => {
				const state = p.api.getColumnState() || [];
				const total = state.reduce((s, c) => (c.hide ? s : s + (c.width || 0)), 0);
				const wrap = containerRef.current;
				const w = wrap ? (wrap.clientWidth || 0) : 0;
				if (total < Math.max(0, w - 2)) {
					try { p.api.sizeColumnsToFit(); } catch { }
				}
			};
			// run once after first paint so the container has a real width
			requestAnimationFrame(maybeFitToGrid);
			// keep a reference for onGridSizeChanged
			p.api.addEventListener('gridSizeChanged', maybeFitToGrid);
			p.api.addEventListener('displayedColumnsChanged', maybeFitToGrid);
			// clean up on destroy
			p.api.addEventListener('gridDestroyed', () => {
				try { p.api.removeEventListener('gridSizeChanged', maybeFitToGrid); } catch { }
				try { p.api.removeEventListener('displayedColumnsChanged', maybeFitToGrid); } catch { }
			});
		} catch { }
		// Align column state with master, if provided
		try {
			const st = typeof getMasterColState === 'function' ? getMasterColState() : null;
			if (st && Array.isArray(st) && st.length) {
				p.api.applyColumnState({ defaultState: {}, state: st });
			}
		} catch { }

		// Reapply any saved filter model for this detail grid (persist between open/close)
		try {
			const key = String(data?.cycle || "").toLowerCase();
			const saved = typeof getSavedDetailModel === 'function' ? getSavedDetailModel(key) : null;
			if (saved && typeof p.api.setFilterModel === 'function') {
				p.api.setFilterModel(saved);
			}
		} catch { }
		// Register viewport for scroll sync
		try {
			const vp = containerRef.current?.querySelector('.ag-center-cols-viewport');
			if (vp && typeof onRegisterViewport === 'function') {
				const unregister = onRegisterViewport(vp);
				// Let the child grid handle its own wheel scrolling normally;
				// we'll sync the master via the 'scroll' event below.

				// If child is scrolled via its own scrollbar, keep master in sync
				const onChildScroll = () => {
					if (typeof setMasterScrollLeft === 'function') {
						setMasterScrollLeft(vp.scrollLeft || 0);
					}
				};
				vp.addEventListener('scroll', onChildScroll, { passive: true });


				// Register detail grid API for external control (e.g., reset filters) and persistence
				let unregisterApi = null;
				if (typeof onRegisterDetailApi === 'function') {
					const key = String(data?.cycle || "").toLowerCase();
					unregisterApi = onRegisterDetailApi(p.api, key);
				}

				// cleanup when grid is destroyed
				const cleanup = () => {
					vp.removeEventListener('scroll', onChildScroll);
					unregister && unregister();
					unregisterApi && unregisterApi();
				};
				p.api.addEventListener('gridDestroyed', cleanup);
			}
		} catch { }
	}, []);

	return (
		<div className="xt-exp-inner">
			<div ref={containerRef} className="ag-theme-alpine ut-ag-wrap ut-ag-detail" style={{ width: "100%" }}>
				<AgGridReact
					rowData={rows}
					columnDefs={cols}
					domLayout="autoHeight"
					defaultColDef={{
						resizable: true,
						sortable: true,
						filter: true,
						floatingFilter: false,
						suppressHeaderMenuButton: false,
						headerComponent: XtHeader,
						menuTabs: ["filterMenuTab"],
						headerClass: "ut-left",
						minWidth: 120,
					}}
					overlayNoRowsTemplate={`
						<div class="xt-empty-state" style="padding: 24px; text-align: center; color: var(--data-ink-secondary, #6b7280); font-size: 14px; font-style: italic;">
							No submissions available
						</div>
					`}
					onGridReady={onGridReady}
					suppressCellFocus
					ensureDomOrder
					autoSizeStrategy={{ type: "fitCellContents" }}
					popupParent={document.body}
				/>
			</div>
		</div>
	);
}

const SubmissionsExpandableTable = React.forwardRef(function SubmissionsExpandableTable(
	{
		data = [], // flat list of submissions (detail rows)
		parentRows = null, // optional: cycle-level rows to show in the master grid
		sortBy = null,
		sortDir = null,
		onSort,
	},
	ref
) {
	const apiRef = useRef(null);
	const wrapRef = useRef(null);
	const detailViewportsRef = useRef(new Set());
	const detailApisRef = useRef(new Set());
	const masterViewportRef = useRef(null);
	const [hasMasterFilter, setHasMasterFilter] = useState(false);
	const hasMasterFilterRef = useRef(false);
	const masterFilterModelRef = useRef(null);
	const detailFilterModelsRef = useRef(new Map()); // key -> model

	// Only check MASTER grid filters for header state in parent table
	const computeHasMasterFilter = useCallback(() => {
		try {
			const master = apiRef.current?.getFilterModel?.() || {};
			return Object.keys(master).length > 0;
		} catch { return false; }
	}, []);

	// Resetfilters on BOTH master and all detail grids
	const resetAll = useCallback(() => {
		try { apiRef.current?.setFilterModel?.(null); } catch { }
		// clear all child/detail filters too
		try {
			for (const api of detailApisRef.current) {
				try { api?.setFilterModel?.(null); } catch { }
			}
		} catch { }
		// update master header state immediately
		hasMasterFilterRef.current = false;
		setHasMasterFilter(false);
		masterFilterModelRef.current = null;
		detailFilterModelsRef.current.clear();
		try { apiRef.current?.refreshHeader?.(); } catch { }
	}, []);

	const registerDetailViewport = useCallback((vp) => {
		if (!vp) return () => { };
		detailViewportsRef.current.add(vp);
		// sync immediately to master position
		if (masterViewportRef.current) vp.scrollLeft = masterViewportRef.current.scrollLeft || 0;
		return () => {
			detailViewportsRef.current.delete(vp);
		};
	}, []);

	const registerDetailApi = useCallback((api, key) => {
		if (!api) return () => { };
		detailApisRef.current.add(api);
		// Persist this child grid's filter model under its key
		const onFilterChanged = () => {
			try {
				const model = api.getFilterModel?.() || null;
				if (key) detailFilterModelsRef.current.set(String(key), model);
			} catch { }
		};
		api.addEventListener('filterChanged', onFilterChanged);
		// initialize parent header once (based on master only)
		{
			const next = computeHasMasterFilter();
			hasMasterFilterRef.current = next;
			setHasMasterFilter(next);
		}
		try { apiRef.current?.refreshHeader?.(); } catch { }
		return () => {
			api.removeEventListener('filterChanged', onFilterChanged);
			detailApisRef.current.delete(api);
		};
	}, [computeHasMasterFilter]);

	// group detail rows by cycle for child mapping
	const childrenByCycle = useMemo(() => {
		const by = new Map();

		for (const r of data) {
			const c = r.cycle || "";
			if (!c) continue;
			if (!by.has(c)) by.set(c, []);
			by.get(c).push(r);
		}

		// sort each child's rows by updated DESC (detail grid will also sort, but this helps initial render)
		for (const arr of by.values()) {
			arr.sort((a, b) => new Date(b.updated) - new Date(a.updated));
		}

		return by;
	}, [data]);

	// status tone for cycle parent view
	const statusTone = useCallback((s) => (
		s === "Ongoing" ? "green" :
			s === "Completed" ? "blue" :
				s === "Delayed" ? "red" :
					s === "Not Started" ? "yellow" :
						s === "Archived" ? "gray" : "gray"
	), []);

	// Parent rows
	const parents = useMemo(() => {
		// If caller provided cycle-level rows, use them and attach children from map
		if (Array.isArray(parentRows)) {
			const withKids = parentRows.map((r) => {
				// Accept API cycle_metadata style fields and local variants
				const cycleName = r.cycle || r.cycle_name || r.name || "";
				const children = childrenByCycle.get(cycleName) || [];

				return {
					id: r.id, // Pass unique ID if available
					uid: r.uid,
					key: String(r.key || r.cycle || r.cycle_name || r.name || "").toLowerCase(),
					cycle: cycleName,
					createdBy: r.createdBy || r.created_by || r.by || r.owner || "",
					start: r.start || r.cycle_start_time || "",
					due: r.due || r.cycle_end_time || "",
					_status: r._status || r.status || "",
					// Map API fields submitted_models/total_models to num/den (coerce strings to numbers)
					num: (() => {
						const n1 = r.num;
						if (typeof n1 === 'number' && Number.isFinite(n1)) return n1;
						const n2 = r.submitted_models;
						const n3 = r.submittedNum;
						const v = n2 != null ? n2 : n3;
						const parsed = v != null ? Number(v) : null;
						return Number.isFinite(parsed) ? parsed : 0;
					})(),
					den: (() => {
						const d1 = r.den;
						if (typeof d1 === 'number' && Number.isFinite(d1)) return d1;
						const d2 = r.total_models;
						const d3 = r.submittedDen;
						const v = d2 != null ? d2 : d3;
						const parsed = v != null ? Number(v) : null;
						return Number.isFinite(parsed) ? parsed : 0;
					})(),
					children: children,
				};
			});

			// sorting for cycle columns
			if (sortBy && sortDir) {
				withKids.sort((a, b) => {
					if (sortBy === 'start' || sortBy === 'due') {
						const da = new Date(a[sortBy] || 0).getTime();
						const db = new Date(b[sortBy] || 0).getTime();
						return sortDir === 'asc' ? da - db : db - da;
					}
					if (sortBy === 'submitted') {
						const ar = a.den ? a.num / a.den : -1;
						const br = b.den ? b.num / b.den : -1;
						if (ar !== br) return sortDir === 'asc' ? (ar - br) : (br - ar);
						if (a.den !== b.den) return sortDir === 'asc' ? (a.den - b.den) : (b.den - a.den);
						return a.cycle.localeCompare(b.cycle) * (sortDir === 'asc' ? 1 : -1);
					}
					const va = String(a[sortBy] ?? a.cycle).toLowerCase();
					const vb = String(b[sortBy] ?? b.cycle).toLowerCase();
					if (va < vb) return sortDir === 'asc' ? -1 : 1;
					if (va > vb) return sortDir === 'asc' ? 1 : -1;
					return 0;
				});
			} else {
				withKids.sort((a, b) => a.cycle.localeCompare(b.cycle));
			}

			return withKids;
		}

		// Fallback: derive parents from submission rows (previous behavior)
		const groups = [];
		const byCycle = new Map();
		for (const r of data) {
			const c = r.cycle || "";
			if (!c) continue;
			if (!byCycle.has(c)) byCycle.set(c, []);
			byCycle.get(c).push(r);
		}
		for (const [cycle, rows] of byCycle.entries()) {
			const sorted = [...rows].sort((a, b) => new Date(b.updated) - new Date(a.updated));
			const top = sorted[0];
			const rest = sorted.slice(1);
			groups.push({
				key: cycle.toLowerCase(),
				cycle,
				geography: top.geography,
				asset: top.asset,
				subIndication: top.subIndication,
				status: top.status,
				scenario: top.scenario,
				owner: top.owner,
				updated: top.updated,
				children: rest,
			});
		}

		// sorting by requested column on parent rows
		const field = (g, k) =>
			k === "cycle" ? g.cycle :
				k === "geography" ? g.geography :
					k === "asset" ? g.asset :
						k === "subIndication" ? g.subIndication :
							k === "status" ? g.status :
								k === "scenario" ? g.scenario :
									k === "owner" ? g.owner :
										k === "updated" ? g.updated : g.cycle;

		if (sortBy && sortDir) {
			groups.sort((a, b) => {
				if (sortBy === "updated") {
					const da = new Date(field(a, "updated")).getTime();
					const db = new Date(field(b, "updated")).getTime();
					return sortDir === "asc" ? da - db : db - da;
				}
				const va = String(field(a, sortBy) ?? "").toLowerCase();
				const vb = String(field(b, sortBy) ?? "").toLowerCase();
				if (va < vb) return sortDir === "asc" ? -1 : 1;
				if (va > vb) return sortDir === "asc" ? 1 : -1;
				return 0;
			});
		} else {
			// default: sort by cycle name asc
			groups.sort((a, b) => a.cycle.localeCompare(b.cycle));
		}
		return groups;
	}, [data, parentRows, sortBy, sortDir, childrenByCycle]);

	// Set Filter defaults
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

	// Date filter comparator for ISO (YYYY-MM-DD) strings used by parent columns
	const dateFilterParams = useMemo(() => ({
		comparator: (filterLocalDateAtMidnight, cellValue) => {
			if (!cellValue) return -1;
			try {
				const d = new Date(String(cellValue) + "T00:00:00");
				const cell = new Date(d.getFullYear(), d.getMonth(), d.getDate());
				if (cell < filterLocalDateAtMidnight) return -1;
				if (cell > filterLocalDateAtMidnight) return 1;
				return 0;
			} catch { return -1; }
		},
		browserDatePicker: true,
		buttons: ["reset", "apply"],
		closeOnApply: true,
	}), []);

	/**
	 * Lookup for cycle sorting in filters (Start > Due > UID)
	 */
	const cycleSortInfo = useMemo(() => {
		const map = new Map();
		if (Array.isArray(parents)) {
			parents.forEach(p => {
				if (p.cycle) {
					map.set(p.cycle, {
						start: p.start,
						due: p.due,
						uid: p.uid
					});
				}
			});
		}
		return map;
	}, [parents]);

	/**
	 * Custom Set Filter Params for Cycle: uses strict 3-tier sort
	 */
	const cycleFilterParams = useMemo(() => ({
		...setFilterParams,
		comparator: (a, b) => {
			const infoA = cycleSortInfo.get(a);
			const infoB = cycleSortInfo.get(b);
			// If meta missing, fallback to string alphanumeric
			if (!infoA && !infoB) return String(a).localeCompare(String(b));
			if (!infoA) return 1;
			if (!infoB) return -1;

			// 1. Start Date Descending
			const startA = infoA.start ? new Date(infoA.start).getTime() : 0;
			const startB = infoB.start ? new Date(infoB.start).getTime() : 0;
			if (startB !== startA) return startB - startA;

			// 2. Due Date Descending
			const dueA = infoA.due ? new Date(infoA.due).getTime() : 0;
			const dueB = infoB.due ? new Date(infoB.due).getTime() : 0;
			if (dueB !== dueA) return dueB - dueA;

			// 3. UID Descending
			const uidA = Number(infoA.uid) || 0;
			const uidB = Number(infoB.uid) || 0;
			return uidB - uidA;
		}
	}), [setFilterParams, cycleSortInfo]);

	// columns for parent grid
	const getHasAnyFilterFn = useCallback(() => hasMasterFilterRef.current, []);

	const columnDefs = useMemo(() => {
		if (Array.isArray(parentRows)) {
			// Cycle Management-like columns
			const arr = ([
				{
					headerName: "Cycle Name",
					colId: "cycle",
					valueGetter: (p) => p.data?.cycle || "",
					minWidth: 220,
					headerComponent: XtHeader,
					headerClass: "ut-left",
					headerComponentParams: { onResetAll: () => resetAll(), getHasAnyFilter: getHasAnyFilterFn },
					filter: "agSetColumnFilter",
					filterParams: cycleFilterParams,
					cellRenderer: CycleCellRenderer,
				},
				{
					headerName: "Created By",
					colId: "by",
					valueGetter: (p) => p.data?.createdBy || "",
					minWidth: 160,
					headerComponent: XtHeader,
					headerClass: "ut-left",
					filter: "agSetColumnFilter",
					filterParams: setFilterParams,
					cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
				},
				{
					headerName: "Start Date",
					colId: "start",
					valueGetter: (p) => p.data?.start || "",
					minWidth: 140,
					headerComponent: XtHeader,
					headerClass: "ut-left",
					filter: 'agDateColumnFilter',
					filterParams: dateFilterParams,
					suppressHeaderMenuButton: false,
					cellRenderer: (p) => <span className="xt-text">{fmtMDY(p.value)}</span>,
				},
				{
					headerName: "Due Date",
					colId: "due",
					valueGetter: (p) => p.data?.due || "",
					minWidth: 140,
					headerComponent: XtHeader,
					headerClass: "ut-left",
					filter: 'agDateColumnFilter',
					filterParams: dateFilterParams,
					suppressHeaderMenuButton: false,
					cellRenderer: (p) => <span className="xt-text">{fmtMDY(p.value)}</span>,
				},
				{
					headerName: "Status",
					colId: "status",
					valueGetter: (p) => p.data?._status || p.data?.status || "",
					minWidth: 140,
					headerComponent: XtHeader,
					headerClass: "ut-left",
					filter: "agSetColumnFilter",
					filterParams: setFilterParams,
					cellRenderer: (p) => (
						<span className={`ut-txt ut-txt-${statusTone(p.value)}`}>
							{p.value}
						</span>
					),
				},
				{
					headerName: "Submissions",
					colId: "submitted",
					valueGetter: (p) => {
						const cycleName = String(p.data?.cycle || p.data?.cycle_name || p.data?.name || '').toLowerCase();
						if (cycleName.includes('actuals')) return '-';
						const n = Number(p.data?.num ?? 0);
						const d = Number(p.data?.den ?? 0);
						return `${n}/${d}`;
					},
					minWidth: 150,
					headerComponent: XtHeader,
					headerClass: "ut-left",
					filter: false,
					suppressHeaderMenuButton: true,
					cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
				},
			]);
			if (arr.length) {
				const last = arr[arr.length - 1] || {};
				arr[arr.length - 1] = { ...last, resizable: false };
			}
			return arr;
		}
		// Default (legacy) submissions parent columns
		const arr = ([
			{
				headerName: "Cycle Name",
				colId: "cycle",
				valueGetter: (p) => p.data?.cycle || "",
				minWidth: 220,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				headerComponentParams: { onResetAll: () => resetAll(), getHasAnyFilter: getHasAnyFilterFn },
				filter: "agSetColumnFilter",
				filterParams: setFilterParams,
				cellRenderer: CycleCellRenderer,
			},
			{
				headerName: "Geography",
				colId: "geography",
				valueGetter: (p) => p.data?.geography || "",
				minWidth: 170,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				filter: "agSetColumnFilter",
				filterParams: setFilterParams,
				cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
			},
			{
				headerName: "Asset",
				colId: "asset",
				valueGetter: (p) => p.data?.asset || "",
				minWidth: 150,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				filter: "agSetColumnFilter",
				filterParams: setFilterParams,
				cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
			},
			{
				headerName: "Indication",
				colId: "subIndication",
				valueGetter: (p) => p.data?.subIndication || "",
				minWidth: 180,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				filter: "agSetColumnFilter",
				filterParams: setFilterParams,
				cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
			},
			{
				headerName: "Status",
				colId: "status",
				valueGetter: (p) => p.data?.status || "",
				minWidth: 150,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				filter: "agSetColumnFilter",
				filterParams: setFilterParams,
				cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
			},
			{
				headerName: "Scenario Name",
				colId: "scenario",
				valueGetter: (p) => p.data?.scenario || "",
				minWidth: 180,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				filter: "agSetColumnFilter",
				filterParams: setFilterParams,
				cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
			},
			{
				headerName: "Saved By",
				colId: "owner",
				valueGetter: (p) => p.data?.owner || "",
				minWidth: 170,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				filter: "agSetColumnFilter",
				filterParams: setFilterParams,
				cellRenderer: (p) => <span className="xt-text">{p.value}</span>,
			},
			{
				headerName: "Saved at",
				colId: "updated",
				valueGetter: (p) => p.data?.updated || "",
				minWidth: 160,
				headerComponent: XtHeader,
				headerClass: "ut-left",
				filter: false,
				suppressHeaderMenuButton: true,
				cellRenderer: (p) => <span className="xt-text">{fmtMDY(p.value)}</span>,
			},
		]);
		if (arr.length) {
			const last = arr[arr.length - 1] || {};
			arr[arr.length - 1] = { ...last, resizable: false };
		}
		return arr;
	}, [setFilterParams, parentRows, resetAll, statusTone, getHasAnyFilterFn]);

	const isRowMaster = useCallback((r) => {
		// Always allow expansion for parent rows (even if no children)
		// This allows us to show "No submissions available" message
		return true;
	}, []);
	const getRowId = useCallback((p) => p.data?.id || p.data?.key || (p.data?.cycle || "").toLowerCase(), []);

	// sizing
	const autoSizeAll = useCallback(() => {
		const api = apiRef.current; if (!api) return;
		api.autoSizeAllColumns({ skipHeader: false });
	}, []);

	// Expose imperative methods to parent (e.g., reset all filters)
	useImperativeHandle(ref, () => ({
		resetAllFilters: () => resetAll(),
		/**
 * Apply a Set Filter on the parent table's Cycle  column to the provided cycle name
 * and expand that row. If name is empty, clears only the cycle filter.
 */
		applyCycleFilter: (name) => {
			const api = apiRef.current; if (!api) return;
			try {
				const model = { ...(api.getFilterModel?.() || {}) };
				if (name) {
					model.cycle = { filterType: 'set', values: [String(name)] };
				} else {
					delete model.cycle;
				}
				api.setFilterModel(model);
				masterFilterModelRef.current = model;
				// expand target row after filter is applied
				if (name) {
					const key = String(name).toLowerCase();
					requestAnimationFrame(() => {
						try {
							api.forEachNode((node) => {
								const val = String(node?.data?.cycle || '').toLowerCase();
								if (val === key) {
									node.setExpanded(true);
									try { api.ensureNodeVisible(node, 'middle'); } catch { }
								} else if (node?.expanded) {
									node.setExpanded(false);
								}
							});
						} catch { }
					});
				}
			} catch { }
		},
	}), [resetAll]);
	// Conditional fit: only shrink if total width < viewport (prevents overly narrow cropping)
	const maybeFitToGrid = useCallback(() => {
		const api = apiRef.current; const wrap = wrapRef.current; if (!api || !wrap) return;
		try {
			const state = api.getColumnState?.() || [];
			const total = state.reduce((s, c) => c.hide ? s : s + (c.width || 0), 0);
			const w = wrap.clientWidth || 0;
			if (total < w - 2) api.sizeColumnsToFit();
		} catch { }
	}, []);
	const contentThenMaybeFit = useCallback(() => {
		autoSizeAll(); requestAnimationFrame(maybeFitToGrid);
	}, [autoSizeAll, maybeFitToGrid]);

	useEffect(() => {
		const onResize = () => maybeFitToGrid();
		window.addEventListener("resize", onResize);
		return () => window.removeEventListener("resize", onResize);
	}, [maybeFitToGrid]);

	const onGridReady = useCallback((p) => {
		apiRef.current = p.api;
		if (sortBy && sortDir) {
			p.api.applyColumnState({ defaultState: { sort: null }, state: [{ colId: sortBy, sort: sortDir }] });
		}
		const onFilterChanged = () => {
			const next = computeHasMasterFilter();
			hasMasterFilterRef.current = next;
			setHasMasterFilter(next);
			try { masterFilterModelRef.current = p.api.getFilterModel?.() || null; } catch { }
			try { apiRef.current?.refreshHeader?.(); } catch { }
		};
		p.api.addEventListener('filterChanged', onFilterChanged);
		p.api.addEventListener('displayedColumnsChanged', () => { try { maybeFitToGrid(); } catch { } });
		contentThenMaybeFit();
		// Reapply any previously saved master filter model on mount
		try {
			if (masterFilterModelRef.current) {
				p.api.setFilterModel(masterFilterModelRef.current);
			}
		} catch { }
		// initialize filter state and header (master only)
		{
			const next = computeHasMasterFilter();
			hasMasterFilterRef.current = next;
			setHasMasterFilter(next);
		}
		try { p.api.refreshHeader?.(); } catch { }
	}, [sortBy, sortDir, contentThenMaybeFit, computeHasMasterFilter]);

	const onFirstDataRendered = useCallback(() => contentThenMaybeFit(), [contentThenMaybeFit]);
	const onGridSizeChanged = useCallback(() => maybeFitToGrid(), [maybeFitToGrid]);

	const onSortChanged = useCallback(() => {
		if (!onSort || !apiRef.current) return;
		const st = apiRef.current.getColumnState() || [];
		const active = st.find((s) => s.sort);
		if (!active) return onSort(null, null);
		onSort(active.colId, active.sort);
	}, [onSort]);

	// click-on-row to toggle expand (Access Management style)
	const onRowClicked = useCallback((e) => {
		if (!e?.node || !isRowMaster(e.node.data)) return;
		// Expand/collapse when clicking anywhere within the row
		e.node.setExpanded(!e.node.expanded);
	}, []);

	// Find master viewport and attach scroll sync
	useEffect(() => {
		const wrap = wrapRef.current;
		if (!wrap) return;
		masterViewportRef.current = wrap.querySelector('.ag-center-cols-viewport');
		const onScroll = (e) => {
			const left = e.target.scrollLeft || 0;
			// propagate to detail viewports
			detailViewportsRef.current.forEach((vp) => {
				if (vp && vp.scrollLeft !== left) vp.scrollLeft = left;
			});
		};
		const vp = masterViewportRef.current;
		if (vp) vp.addEventListener('scroll', onScroll, { passive: true });
		return () => {
			if (vp) vp.removeEventListener('scroll', onScroll);
		};
	}, []);

	return (
		<div ref={wrapRef} className="ag-theme-alpine ut-ag-wrap xt-ag" style={{ width: "100%", height: "100%" }}>
			<AgGridReact
				rowData={parents}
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
					minWidth: 120,
				}}
				masterDetail
				isRowMaster={isRowMaster}
				detailCellRenderer={DetailRenderer}
				detailCellRendererParams={{
					onRegisterViewport: registerDetailViewport,
					onRegisterDetailApi: registerDetailApi,
					getMasterColState: () => apiRef.current?.getColumnState?.() || [],
					getMasterScrollLeft: () => masterViewportRef.current?.scrollLeft || 0,
					setMasterScrollLeft: (left) => {
						if (masterViewportRef.current) masterViewportRef.current.scrollLeft = Math.max(0, left);
					},
					getSavedDetailModel: (key) => detailFilterModelsRef.current.get(String(key)) || null,
				}}
				detailRowAutoHeight
				animateRows
				suppressCellFocus
				ensureDomOrder
				autoSizeStrategy={{ type: "fitCellContents" }}
				popupParent={document.body}
				suppressMasterDetailAutoColumn={true}
				onGridReady={onGridReady}
				onFirstDataRendered={onFirstDataRendered}
				onSortChanged={onSortChanged}
				onRowClicked={onRowClicked}
			/>
		</div>
	);
});

// Memoize to avoid unnecessary re-renders when parent state unrelated to table changes
// (e.g., scrolling the milestone chart on the left). Forwarded ref is preserved.
export default React.memo(SubmissionsExpandableTable);

