const dlog = (...args) => { if (DEBUG) console.log(...args); };
const dwarn = (...args) => { if (DEBUG) console.warn(...args); };
const dgroup = (...args) => { if (DEBUG) console.group(...args); };
const dgroupEnd = () => { if (DEBUG) console.groupEnd(); };
import React, { useLayoutEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import Highcharts from "highcharts";
import HighchartsReact from "highcharts-react-official";
import drilldownModule from "highcharts/modules/drilldown";
import YearSelect from "../../components/YearSelect";
import { FaChartLine, FaChartPie, FaFileInvoice, FaChevronDown } from "react-icons/fa";
import { setChartType, setFyMode, setYear } from "./slice";
import { getTumorForIndication, getOutputNameForAsset } from "../../config/chartMappings";
import { isDebugLogsEnabled } from "../../lib/monitoring/PerformanceMonitor";
// Use shared debug toggle
const DEBUG = isDebugLogsEnabled();

const drilldownFactory =
	typeof drilldownModule === "function"
		? drilldownModule
		: drilldownModule && typeof drilldownModule.default === "function"
			? drilldownModule.default
			: null;
if (drilldownFactory) drilldownFactory(Highcharts);

const YEARS = Array.from({ length: 8 }, (_, i) => 2023 + i);



function buildRevenueByYearFromGranular(granularCycle) {
	const byYear = {};
	const ALL_ASSETS = ["Enhertu", "Datroway", "I-DXd", "HER3-DXd"];
	YEARS.forEach((yr, idx) => {
		const assetsTotals = { Enhertu: 0, Datroway: 0, "I-DXd": 0, "HER3-DXd": 0 };
		const tumors = { Enhertu: {}, Datroway: {}, "I-DXd": {}, "HER3-DXd": {} };
		const indications = { Enhertu: {}, Datroway: {}, "I-DXd": {}, "HER3-DXd": {} };
		for (const [asset, tumorMap] of Object.entries(granularCycle || {})) {
			// Skip if not a recognized asset
			if (!ALL_ASSETS.includes(asset)) continue;
			for (const [tumor, indicMap] of Object.entries(tumorMap || {})) {
				let tumorSum = 0; const rows = [];
				for (const [name, series] of Object.entries(indicMap || {})) {
					const v = series?.[idx] || 0; tumorSum += v; rows.push({ name, y: v }); assetsTotals[asset] += v;
				}
				tumors[asset][tumor] = tumorSum; indications[asset][tumor] = rows;
			}
		}
		byYear[yr] = { assets: assetsTotals, tumors, indications };
	});
	return byYear;
}

function getAssetIndicationSeries(granularCycle, asset) {
	const list = []; const tumorMap = (granularCycle?.[asset]) || {};
	for (const [tumor, indicMap] of Object.entries(tumorMap)) {
		if (tumor === 'TAL') {
			let combined = null;
			for (const series of Object.values(indicMap)) combined = combined ? combined.map((v, i) => (v || 0) + ((series?.[i]) || 0)) : [...series];
			if (combined) list.push({ name: 'TAL', tumor, series: combined });
			continue;
		}
		for (const [name, series] of Object.entries(indicMap)) list.push({ name, tumor, series });
	}
	return list;
}



import { getAccessToken } from "../../api/auth";
import { getChartData } from "../../api/apiService";
import { getCachedData } from "../../services/homeCacheService";


function IndicationSubtable({ asset, YEARS, dataGranular, labels }) {
	const containerRef = React.useRef(null);
	const measureRef = React.useRef(null);
	// Column width alignment: replicate parent table's equal-width distribution.
	// Parent table (excluding expand button col) divides width equally across Asset + Year columns.
	const colPct = React.useMemo(() => 100 / (YEARS.length + 1), [YEARS.length]);
	const indicationSeries = React.useMemo(() => getAssetIndicationSeries(dataGranular, asset) || [], [dataGranular, asset]);
	return (
		<div className="chart__subcontainer" style={{ width: '100%' }} ref={containerRef}>
			<div className="chart__subhead">Revenue distribution by indication - <b>{asset}</b></div>
			<table className="chart__subtable" role="grid" aria-label={`${asset} indications by year`} style={{ width: '100%' }}>
				<colgroup>
					<col style={{ width: `${colPct}%` }} />
					{YEARS.map((y) => (<col key={`subcol-${y}`} style={{ width: `${colPct}%` }} />))}
				</colgroup>
				<thead>
					<tr>
						<th className="chart__subth--left">Indication</th>
						{(labels && labels.length === YEARS.length ? labels : YEARS).map((lbl, idx) => (
							<th key={`subhead-${lbl}-${idx}`} className="chart__subth--num" title={typeof lbl === 'string' && lbl.startsWith('FY') ? 'Fiscal Year' : typeof lbl === 'string' && lbl.startsWith('CY') ? 'Calendar Year' : undefined}>{lbl}</th>
						))}
					</tr>
				</thead>
				<tbody>
					{indicationSeries.map((row, ri) => (
						<tr key={`${asset}-ind-${ri}`}>
							<td className="chart__subname" title={row.name}><span className="chip">{row.name}</span></td>
							{YEARS.map((_, yi) => { const v = (row.series?.[yi] || 0); const yM = v / 1e6; const yTxt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(yM); return (<td key={`${asset}-ind-${ri}-${yi}`} className="chart__subval">{yTxt}M</td>); })}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

export default function Chart({ cycleId, cycleLabel: cycleLabelProp, noSubmission = false, allowedAssets }) {
	const dispatch = useDispatch();
	const chartType = useSelector((s) => s.home.chartType);
	const year = useSelector((s) => s.home.year);
	const fyMode = useSelector((s) => s.home.fyMode);

	const sectionRef = React.useRef(null);
	const headRef = React.useRef(null);
	const chartRef = React.useRef(null);
	const bodyRef = React.useRef(null);
	const assetChartRef = React.useRef(null);
	const tumorChartRef = React.useRef(null);
	const indicChartRef = React.useRef(null);

	const [plotHeight, setPlotHeight] = useState(null);
	const [chartReady, setChartReady] = useState(false);
	const [bodySize, setBodySize] = useState({ w: 0, h: 0 });
	const [selAsset, setSelAsset] = useState(null);
	const [selTumor, setSelTumor] = useState(null);
	const [links, setLinks] = useState({ a2t: null, t2i: null });
	const [showLinks, setShowLinks] = useState(false);
	const LINK_ANIM_MS = 900; const HIDE_MS = 220;
	const [revealTumor, setRevealTumor] = useState(true); const [revealIndic, setRevealIndic] = useState(true);
	const [exitTumor, setExitTumor] = useState(false); const [exitIndic, setExitIndic] = useState(false);
	const [lastTumorOpt, setLastTumorOpt] = useState(null); const [lastIndicOpt, setLastIndicOpt] = useState(null);
	const tumorTimerRef = React.useRef(null); const indicTimerRef = React.useRef(null); const tumorHideTimerRef = React.useRef(null); const indicHideTimerRef = React.useRef(null); const recomputeTimerRef = React.useRef(null);

	React.useEffect(() => () => {
		[tumorTimerRef, indicTimerRef, tumorHideTimerRef, indicHideTimerRef, recomputeTimerRef].forEach(ref => { if (ref.current) { clearTimeout(ref.current); ref.current = null; } });
	}, []);

	useLayoutEffect(() => {
		const el = sectionRef.current; if (!el) return;
		const measure = () => {
			const rect = el.getBoundingClientRect(); const cs = getComputedStyle(el);
			const padV = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
			const headH = headRef.current ? headRef.current.getBoundingClientRect().height : 0;
			const available = rect.height - padV - headH; const MIN = 220; const maxVar = getComputedStyle(el).getPropertyValue("--row2-max").trim();
			const MAX = parseFloat(maxVar) || 760; setPlotHeight(Math.max(MIN, Math.min(MAX, Math.floor(available))));
		};
		measure(); const ro = new ResizeObserver(measure); ro.observe(el); if (headRef.current) ro.observe(headRef.current);
		const raf = requestAnimationFrame(() => setChartReady(true)); return () => { ro.disconnect(); cancelAnimationFrame(raf); };
	}, []);

	React.useEffect(() => {
		if (!bodyRef.current) return; const el = bodyRef.current;
		const measure = () => { const r = el.getBoundingClientRect(); setBodySize({ w: Math.max(0, Math.floor(r.width)), h: Math.max(0, Math.floor(r.height)) }); };
		measure(); const ro = new ResizeObserver(measure); ro.observe(el); window.addEventListener('resize', measure);
		return () => { ro.disconnect(); window.removeEventListener('resize', measure); };
	}, [chartType]);

	const [apiData, setApiData] = useState(() => {
		const cName = cycleLabelProp || cycleId || 'Default';
		return getCachedData(`chart:${cName}`, true) || null;
	});
	const [loading, setLoading] = useState(() => {
		const cName = cycleLabelProp || cycleId || 'Default';
		return !getCachedData(`chart:${cName}`, true);
	});
	const [error, setError] = useState(null);

	// Fetch chart data from API when cycleLabel changes
	// Caching and transformation is now handled by apiService
	React.useEffect(() => {
		let active = true;
		const loadChartData = async () => {
			if (!cycleLabelProp && !cycleId) return;
			const cName = cycleLabelProp || cycleId;

			// Check cache before showing loader to prevent flash
			const cachedNow = getCachedData(`chart:${cName}`, true);
			if (!cachedNow) {
				setLoading(true);
			} else {
				setApiData(cachedNow); // Show cached data immediately on switch
			}
			setError(null);
			try {
				const token = await getAccessToken();
				if (!active) return;

				// apiService now handles caching and transformation
				const data = await getChartData(token, cName);

				if (active) {
					// console.log('[Chart] Data loaded', data);
					setApiData(data);
				}
			} catch (err) {
				if (active) setError(err);
			} finally {
				if (active) setLoading(false);
			}
		};
		loadChartData();
		return () => { active = false; };
	}, [cycleLabelProp, cycleId]);

	// Simplify computed logic to trust apiService output
	const computedData = useMemo(() => {
		if (!apiData) return { annualCY: {}, annualFY: {}, granularCY: {}, granularFY: {} };

		// New structure check
		if (apiData.annualCY) return apiData;

		// Fallback for legacy structure
		if (apiData.annual && apiData.granular) {
			return {
				annualCY: apiData.annual,
				granularCY: apiData.granular,
				annualFY: apiData.annual,
				granularFY: apiData.granular
			};
		}
		return { annualCY: {}, annualFY: {}, granularCY: {}, granularFY: {} };
	}, [apiData]);

	// With API data, we expect the cycle key to match what buildGranularFromRevenue extracts from "Forecast Cycle" column
	// If the API returns data for the requested cycle, but the "Forecast Cycle" column in the rows differs slightly or is "Default",
	// we might need to be flexible.
	// buildGranularFromRevenue uses `normCycleKey` on `r["Forecast Cycle"]`
	// Let's find the First available cycle key in the processed data if the exact cycleId isn't found.

	const annualKey = fyMode === 'FY' ? 'annualFY' : 'annualCY';
	const granularKey = fyMode === 'FY' ? 'granularFY' : 'granularCY';

	const activeCycleKey = useMemo(() => {
		const gran = computedData[granularKey];
		if (!gran) return cycleId;
		const keys = Object.keys(gran);
		if (keys.length === 0) return cycleId;
		// If our cycleId matches one of the keys, use it
		if (keys.includes(cycleId)) return cycleId;
		// Otherwise, use the first key (assuming API returned data for just this cycle)
		return keys[0];
	}, [computedData, cycleId, granularKey]);

	const dataLineRaw = computedData[annualKey]?.[activeCycleKey] || (computedData[annualKey]?.Default);
	const granularDetailsRaw = computedData[granularKey]?.[activeCycleKey] || (computedData[granularKey]?.Default);
	const dataTotalsForDetailsRaw = dataLineRaw; // Same aggregated structure used for totals

	const ALL_ASSETS = ["Enhertu", "Datroway", "I-DXd", "HER3-DXd"];
	const allowedList = useMemo(() => {
		if (!Array.isArray(allowedAssets)) return ALL_ASSETS;
		return allowedAssets.filter(a => ALL_ASSETS.includes(a));
	}, [allowedAssets]);

	// Reset selections if filtered out
	React.useEffect(() => {
		if (allowedList.length && selAsset && !allowedList.includes(selAsset)) setSelAsset(null);
	}, [allowedList, selAsset]);

	const dataLine = useMemo(() => {
		// Filter aggregated line data to include only allowed assets
		const out = { Enhertu: [], Datroway: [], "I-DXd": [], "HER3-DXd": [] };
		for (const a of ALL_ASSETS) {
			out[a] = dataLineRaw?.[a] || Array(YEARS.length).fill(0);
		}
		return out;
	}, [dataLineRaw]);

	const granularDetails = useMemo(() => {
		if (!granularDetailsRaw) return granularDetailsRaw;
		if (!Array.isArray(allowedAssets)) return granularDetailsRaw;
		const filtered = {};
		for (const a of allowedList) if (granularDetailsRaw[a]) filtered[a] = granularDetailsRaw[a];
		return filtered;
	}, [granularDetailsRaw, allowedAssets, allowedList]);

	const dataTotalsForDetails = useMemo(() => {
		const fallback = { Enhertu: [], Datroway: [], "I-DXd": [], "HER3-DXd": [] };
		if (!dataTotalsForDetailsRaw) return fallback;
		if (!Array.isArray(allowedAssets)) return dataTotalsForDetailsRaw || fallback;
		const filtered = { ...fallback };
		for (const a of allowedList) filtered[a] = dataTotalsForDetailsRaw[a] || [];
		return filtered;
	}, [dataTotalsForDetailsRaw, allowedAssets, allowedList]);

	const revenueByYear = useMemo(() => buildRevenueByYearFromGranular(granularDetails), [granularDetails, cycleId]);

	const yRange = useMemo(() => {
		const pick = allowedList.length ? allowedList : ALL_ASSETS;
		const vals = pick.flatMap(a => dataLine[a] || []);
		const max = vals.length ? Math.max(...vals) : 0;
		const pad = Math.max(6, Math.round(max * 0.08));
		return { min: 0, max: max + pad, rawMax: max };
	}, [dataLine, allowedList]);

	const [tokens, setTokens] = useState({ fs: 13, color: "#63676B" });

	// Dynamic font size for PIE labels based on available width of the card/body
	const pieLabelFs = React.useMemo(() => {
		// Prefer measured body width (pie layout area); fall back to section width
		const w = (bodyRef.current?.getBoundingClientRect?.().width || 0) || (sectionRef.current?.getBoundingClientRect?.().width || 0) || 0;
		// Baseline from tokens.fs; allow a modest responsive range
		const base = Math.max(10, Math.round(tokens.fs || 13));
		const min = Math.max(10, base - 2);
		const max = base + 4;
		// Map width in [360, 1320] -> font in [min, max]
		const wMin = 360, wMax = 1320;
		const t = Math.max(0, Math.min(1, (w - wMin) / (wMax - wMin)));
		return Math.round(min + t * (max - min));
	}, [tokens.fs]);

	// ===== Legend focus/pin logic for LINE chart =====
	// Hovering a legend item focuses that series (hides others). Clicking pins it.
	const pinnedLegendRef = React.useRef(null); // string | null (series name)
	const focusSeries = React.useCallback((chart, series) => {
		if (!chart || !series) return;
		try {
			chart.series.forEach((s) => s.setVisible(s === series, false));
			chart.redraw();
		} catch { }
	}, []);
	const resetFocus = React.useCallback((chart) => {
		if (!chart) return;
		try {
			chart.series.forEach((s) => s.setVisible(true, false));
			chart.redraw();
		} catch { }
	}, []);
	const setupLegendHover = React.useCallback((chart) => {
		if (!chart || !chart.legend || !chart.legend.allItems) return;
		chart.legend.allItems.forEach((item) => {
			const series = item.series || item; // legend item maps to series in line chart
			const grp = item.legendItem && item.legendItem.group;
			if (grp && !grp._umHoverPatched) {
				grp._umHoverPatched = true;
				grp.on('mouseover', () => {
					if (pinnedLegendRef.current || (chart.options.chart?.type !== 'line')) return;
					focusSeries(chart, series);
				});
				grp.on('mouseout', () => {
					if (pinnedLegendRef.current || (chart.options.chart?.type !== 'line')) return;
					resetFocus(chart);
				});
			}
		});
	}, [focusSeries, resetFocus]);

	// Clear pin when switching away from line chart
	React.useEffect(() => { if (chartType !== 'line') pinnedLegendRef.current = null; }, [chartType]);
	React.useEffect(() => {
		const readTokens = () => { const el = sectionRef.current || document.documentElement; const cs = getComputedStyle(el); const fsStr = cs.getPropertyValue("--fs-sm")?.trim() || "13px"; const fs = Number.parseFloat(fsStr) || 13; const color = cs.getPropertyValue("--text")?.trim() || "#63676B"; setTokens({ fs, color }); };
		readTokens(); let ro; if (window.ResizeObserver && sectionRef.current) { ro = new ResizeObserver(readTokens); ro.observe(sectionRef.current); }
		window.addEventListener("resize", readTokens); return () => { window.removeEventListener("resize", readTokens); if (ro && sectionRef.current) ro.unobserve(sectionRef.current); };
	}, []);

	const BASE_STYLE = { fontSize: `${tokens.fs}px`, color: tokens.color, fontFamily: 'Roboto, Arial, Helvetica, sans-serif' };
	const CHROME_STYLE = { fontSize: `${tokens.fs}px`, color: tokens.color, fontFamily: 'Roboto, Arial, Helvetica, sans-serif' };

	React.useEffect(() => { if (!chartRef.current?.chart) return; chartRef.current.chart.setSize(null, plotHeight || undefined, false); chartRef.current.chart.reflow(); }, [chartType, year, plotHeight]);
	React.useEffect(() => { setSelTumor(null); }, [year, selAsset]);
	React.useEffect(() => { if (chartType !== 'pie') { setSelAsset(null); setSelTumor(null); } }, [chartType]);

	const categoriesCY = YEARS.map((y) => `CY${String(y).slice(-2)}`);
	const categoriesFY = YEARS.map((y) => `FY${String(y).slice(-2)}`);
	const categories = fyMode === 'FY' ? categoriesFY : categoriesCY;
	const useBillions = (yRange?.rawMax || 0) >= 1_000_000_000;

	const commonAxes = {
		xAxis: { categories, lineColor: "#e2e8f0", tickColor: "#e2e8f0", tickLength: 0, minorTickLength: 0, offset: 12, labels: { style: CHROME_STYLE, y: 16, padding: 6, useHTML: true, formatter: function () { const val = this.value; const full = val.startsWith('FY') ? "Fiscal Year" : "Calendar Year"; return `<span title="${full}" style="cursor: help;">${val}</span>`; } }, title: { text: fyMode === 'FY' ? "Fiscal Year" : "Calendar Year", style: CHROME_STYLE, reserveSpace: true, offset: 24 } },
		yAxis: { min: 0, max: yRange.max, startOnTick: true, endOnTick: true, tickAmount: 6, gridLineColor: "#f1f5f9", labels: { style: { ...CHROME_STYLE, textOverflow: 'none' }, x: 0, padding: 6, reserveSpace: true, formatter: function () { const denom = useBillions ? 1e9 : 1e6; const unit = useBillions ? 'B' : 'M'; const val = (this.value || 0) / denom; const nf = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }); return `$${nf.format(val)}${unit}`; }, }, title: { text: `Revenue ($${useBillions ? 'B' : 'M'})`, style: CHROME_STYLE } },
	};

	const CURRENT_YEAR = new Date().getFullYear();
	const CURRENT_MONTH = new Date().getMonth(); // 0 is Jan, 1 is Feb, etc.
	const yearIdx = YEARS.indexOf(CURRENT_YEAR);

	// Progress mapping for months within a year (e.g. July finish = 58.35% of segment width)
	const MONTH_PROGRESS = [0.0837, 0.1670, 0.2503, 0.3336, 0.4169, 0.5002, 0.5835, 0.6668, 0.7501, 0.8334, 0.9167, 1.0000];
	const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "June", "July", "Aug", "Sept", "Oct", "Nov", "Dec"];

	// Determine the fractional index where Actuals end and Forecast begins.
	// Actuals are typically available until the previous month.
	const lastActualMonthIdx = CURRENT_MONTH - 1;
	const currentYearProgress = lastActualMonthIdx >= 0 ? MONTH_PROGRESS[lastActualMonthIdx] : 0;

	// Log actuals status for the selected cycle
	React.useEffect(() => {
		if (apiData) {
			const monthLabel = lastActualMonthIdx >= 0 ? MONTH_NAMES[lastActualMonthIdx] : "None (End of previous year)";
			console.log(`[Chart] Cycle: ${cycleLabelProp || cycleId}, Actuals through: ${monthLabel} ${CURRENT_YEAR}`);
		}
	}, [apiData, cycleLabelProp, cycleId, lastActualMonthIdx, CURRENT_YEAR]);

	// Calculate forecastStartIndex:
	// If it's Jan 2026 (yearIdx 3), index is 3-1 + 0 = 2 (Solid up to end of 2025).
	// If it's July 2026, index is 3-1 + 0.5835 = 2.5835 (Solid halfway through 2026 segment).
	const forecastStartIndex = yearIdx > 0 ? (yearIdx - 1 + currentYearProgress) : (yearIdx === 0 ? currentYearProgress : 0);

	const ASSET_COLORS = { Enhertu: "#ee7623", Datroway: "#005baa", "I-DXd": "#01ce5d", "HER3-DXd": "#ee7623" };
	const ASSET_COLORS_RGBA = { Enhertu: "rgba(238,118,35,0.55)", Datroway: "rgba(0,91,170,0.55)", "I-DXd": "rgba(1,206,93,0.55)", "HER3-DXd": "rgba(238,118,35,0.55)" };

	const lineOptions = useMemo(() => ({
		chart: {
			type: "line", backgroundColor: "transparent", height: plotHeight || 260, margin: [24, 28, 64, 72], spacing: [0, 0, 0, 0], style: BASE_STYLE, animation: false, reflow: true,
			events: {
				load: function () { try { setupLegendHover(this); } catch { } },
				render: function () { try { setupLegendHover(this); } catch { } },
			}
		},
		title: { text: null }, credits: { enabled: false },
		legend: { enabled: true, layout: "horizontal", align: "right", verticalAlign: "top", y: 0, x: 0, floating: false, itemStyle: { fontSize: `${tokens.fs}px`, fontWeight: "600", color: tokens.color }, itemMarginTop: 2, itemMarginBottom: 2, symbolRadius: 3 },
		...commonAxes,
		tooltip: { shared: true, outside: false, useHTML: true, backgroundColor: "#ffffff", borderColor: "#e2e8f0", borderRadius: 8, borderWidth: 1, shadow: false, style: BASE_STYLE, formatter: function () { const catList = (fyMode === 'FY' ? categoriesFY : categoriesCY); const yearLbl = (this.points?.[0]?.key) ?? catList[this.x] ?? this.x; const full = typeof yearLbl === 'string' && yearLbl.startsWith('FY') ? 'Fiscal Year' : 'Calendar Year'; if (this.points?.length) { const rows = this.points.map((p) => { const useB = (p.y || 0) >= 1_000_000_000; const denom = useB ? 1e9 : 1e6; const unit = useB ? 'B' : 'M'; const yVal = (p.y || 0) / denom; const yFmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(yVal); return `<span style="color:${p.color}">●</span> ${p.series.name}: <b>$${yFmt}${unit}</b>`; }).join("<br/>"); return `<div style="font-weight:600" title="${full}">${yearLbl}</div>${rows}`; } const useB = (this.y || 0) >= 1_000_000_000; const denom = useB ? 1e9 : 1e6; const unit = useB ? 'B' : 'M'; const yVal = (this.y || 0) / denom; const yFmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 1 }).format(yVal); return `<div style="font-weight:600" title="${full}">${yearLbl}</div><span>$${yFmt}${unit}</span>`; } },
		plotOptions: {
			series: {
				marker: { enabled: false, radius: 2 }, lineWidth: 2, states: { hover: { lineWidthPlus: 0 } }, cropThreshold: 1000, zoneAxis: "x",
				events: {
					legendItemClick: function (e) {
						// Override default toggle to implement pin behavior
						e.preventDefault();
						const chart = this.chart;
						if (pinnedLegendRef.current === this.name) {
							pinnedLegendRef.current = null;
							resetFocus(chart);
						} else {
							pinnedLegendRef.current = this.name;
							focusSeries(chart, this);
						}
						return false;
					}
				}
			}
		},
		series: allowedList.map((asset) => ({
			name: asset,
			color: ASSET_COLORS[asset], // ensure legend symbol matches the series line color
			data: dataLine[asset] || Array(YEARS.length).fill(0),
			zones: [
				{ value: forecastStartIndex, dashStyle: "Solid", color: ASSET_COLORS[asset] },
				{ dashStyle: "Dash", color: ASSET_COLORS_RGBA[asset] }
			]
		})),
		responsive: [{ condition: { maxWidth: 900 }, chartOptions: { legend: { layout: "vertical", align: "right", verticalAlign: "top" }, chart: { marginRight: 12 } } }],
	}), [tokens.fs, tokens.color, dataLine, yRange.max, plotHeight, forecastStartIndex, fyMode, categoriesFY, categoriesCY]);

	const pieOptions = useMemo(() => {
		const yrData = revenueByYear[year] ?? revenueByYear[2025];
		const ASSET_COLORS = { Enhertu: "#ee7623", Datroway: "#005baa", "I-DXd": "#01ce5d" };
		const topLevel = Object.entries(yrData.assets)
			.filter(([asset]) => (Array.isArray(allowedAssets) ? allowedList.includes(asset) : true))
			.map(([asset, y]) => ({ name: asset, y }));
		const shadeSeq = (base, n) => { if (n <= 0) return []; if (n === 1) return [base]; const arr = []; for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : i / (n - 1); const amt = (t - 0.5) * 0.6; try { arr.push(Highcharts.color(base).brighten(amt).get()); } catch { arr.push(base); } } return arr; };
		const TARGET_ANGLE_DEG = 90;
		const computeStartAngleFor = (dataPoints, selectedName) => {
			// Base behavior: keep 12 o'clock at TARGET_ANGLE_DEG when no selection.
			if (!selectedName) return TARGET_ANGLE_DEG;
			const sum = dataPoints.reduce((a, p) => a + (p.y || 0), 0) || 0;
			if (!sum) return TARGET_ANGLE_DEG;
			const selected = dataPoints.find(p => p.name === selectedName);
			// If the selected slice is effectively 100% (single slice or ~100% of total), do NOT rotate.
			if (selected && (dataPoints.length === 1 || (selected.y || 0) >= sum * 0.999)) return TARGET_ANGLE_DEG;
			let accum = 0;
			for (let i = 0; i < dataPoints.length; i++) {
				const p = dataPoints[i];
				const val = p.y || 0;
				const span = (val / sum) * 360;
				if (p.name === selectedName) {
					const mid = accum + span / 2;
					return TARGET_ANGLE_DEG - mid;
				}
				accum += span;
			}
			return TARGET_ANGLE_DEG;
		};
		const CAPTION_H = 28;
		const pieAreaH = Math.max(160, (plotHeight || 260) - CAPTION_H);
		// Determine how many pies are visible to size them to fit the available width
		const numPies = !selAsset ? 1 : (selAsset && !selTumor ? 2 : 3);
		const containerW = (bodySize.w && bodySize.w > 0) ? bodySize.w : (sectionRef.current?.getBoundingClientRect?.().width || 0);
		const GAP_X = 20; // gap between pies
		// Equal-share width per pie based on available width of the card
		const equalWidthPerPie = Math.max(120, Math.floor((containerW - (numPies - 1) * GAP_X) / Math.max(1, numPies)));
		// Keep diameter sizing conservative so labels fit, but the chart background will take equalWidthPerPie
		const LABEL_ALLOW = 120; // approximate pixels needed for outside labels/connectors per pie
		const widthDiameter = Math.max(100, equalWidthPerPie - LABEL_ALLOW);
		const heightDiameter = Math.max(100, Math.floor(pieAreaH * 0.58));
		const pieDiameterPx = Math.max(100, Math.min(320, Math.min(widthDiameter, heightDiameter)));
		// Tweak data label distance for very small pies to help stay within bounds
		const dlDistance = Math.max(10, Math.min(20, Math.floor(pieDiameterPx / 14)));
		const common = {
			chart: { type: "pie", backgroundColor: "transparent", height: pieAreaH, width: equalWidthPerPie, margin: [16, 16, 24, 16], spacing: [0, 0, 0, 0], style: BASE_STYLE, animation: false, reflow: true, events: { render: () => { if (recomputeTimerRef.current) clearTimeout(recomputeTimerRef.current); recomputeTimerRef.current = setTimeout(() => setShowLinks((p) => p), 0); } } }, title: { text: null }, credits: { enabled: false }, legend: { enabled: false }, tooltip: { useHTML: true, backgroundColor: "#ffffff", borderColor: "#e2e8f0", borderRadius: 8, borderWidth: 1, shadow: false, style: BASE_STYLE, formatter: function () { const name = this.point?.name || ''; const raw = (this.point?.y ?? this.y) || 0; const yM = raw / 1e6; const yFmt = Highcharts.numberFormat ? Highcharts.numberFormat(yM, 1) : yM.toFixed(1); const pct = typeof this.point?.percentage === 'number' ? ` (${this.point.percentage.toFixed(1)}%)` : ''; const seriesName = this.series?.name ? `<div style="font-weight:600; margin-bottom:2px">${this.series.name}</div>` : ''; return `${seriesName}<span>${name}</span>: <b>$${yFmt}M</b>${pct}`; } }, plotOptions: {
				series: {
					dataLabels: {
						enabled: true, useHTML: true, formatter: function () {
							// Hide labels for slices with 0 (or effectively 0) percentage/value
							const pctRaw = this.percentage || 0;
							// Some very small floating point percentages can appear as 0.0 after formatting; treat <0.0001 as zero.
							if (pctRaw < 0.0001 || (this.y || 0) === 0) return null;
							const pct = pctRaw.toFixed(1);
							const c = this.point.color || this.color;
							return `<span style="color:${c};font-weight:600;font-size:${pieLabelFs}px">${this.point.name}: ${pct}%</span>`;
						}, style: { textOutline: "none" }, distance: dlDistance, connectorPadding: 6, softConnector: true, connectorWidth: 1, connectorColor: "#cbd5e1", connectorShape: 'crookedLine', allowOverlap: false, crop: false, overflow: "justify", padding: 0
					}, states: { hover: { enabled: true, brightness: 0, halo: { size: 0 } }, inactive: { opacity: 1 } }, allowPointSelect: false
				}, pie: { size: `${pieDiameterPx}px`, center: ["50%", "50%"], slicedOffset: 14, dataLabels: { connectorColor: "#cbd5e1", connectorWidth: 1 } }
			}, colors: ["#ee7623", "#005baa", "#01ce5d"], drilldown: { enabled: false }, responsive: [{ condition: { maxWidth: 900 }, chartOptions: { legend: { layout: "horizontal", align: "center", verticalAlign: "bottom" }, chart: { marginRight: 12 } } }]
		};
		const buildAssetSeries = () => {
			const data = topLevel.map((p, idx) => ({
				name: p.name,
				y: p.y,
				color: ASSET_COLORS[p.name] || ["#ee7623", "#005baa", "#01ce5d"][idx % 3],
				selected: selAsset === p.name,
				sliced: selAsset === p.name,
				events: {
					click: () => {
						setShowLinks(false);
						setLinks({ a2t: null, t2i: null });
						if (selAsset === p.name) {
							try {
								const tumorSeries = buildTumorSeries(p.name);
								const savedTumor = { ...common, plotOptions: { ...common.plotOptions, pie: { ...common.plotOptions.pie, startAngle: tumorSeries.startAngle } }, series: [tumorSeries] };
								setLastTumorOpt(savedTumor);
								setExitTumor(true);
								setRevealTumor(false);
								if (tumorHideTimerRef.current) clearTimeout(tumorHideTimerRef.current);
								tumorHideTimerRef.current = setTimeout(() => { setExitTumor(false); setLastTumorOpt(null); }, HIDE_MS);
								if (selTumor) {
									const savedIndic = { ...common, series: [buildIndicSeries(p.name, selTumor)] };
									setLastIndicOpt(savedIndic);
									setExitIndic(true);
									setRevealIndic(false);
									if (indicHideTimerRef.current) clearTimeout(indicHideTimerRef.current);
									indicHideTimerRef.current = setTimeout(() => { setExitIndic(false); setLastIndicOpt(null); }, HIDE_MS);
								} else {
									setRevealIndic(false);
								}
							} catch { }
							setSelAsset(null);
							setSelTumor(null);
							setRevealTumor(true);
							setRevealIndic(true);
							if (tumorTimerRef.current) { clearTimeout(tumorTimerRef.current); tumorTimerRef.current = null; }
							if (indicTimerRef.current) { clearTimeout(indicTimerRef.current); indicTimerRef.current = null; }
						} else {
							setSelAsset(p.name);
							setSelTumor(null);
							setRevealTumor(false);
							setRevealIndic(false);
							if (tumorTimerRef.current) clearTimeout(tumorTimerRef.current);
							tumorTimerRef.current = setTimeout(() => setRevealTumor(true), LINK_ANIM_MS + 50);
							if (indicTimerRef.current) { clearTimeout(indicTimerRef.current); indicTimerRef.current = null; }
						}
					}
				}
			}));
			// Remove white border (divider) if this series is a single 100% slice
			const total = data.reduce((a, d) => a + (d.y || 0), 0);
			const isSingleFull = data.length === 1 || (data.length > 0 && (data[0].y || 0) >= total * 0.999);
			if (isSingleFull && data[0]) {
				data[0].borderWidth = 0;
				data[0].borderColor = data[0].color;
			}
			const startAngle = computeStartAngleFor(data, selAsset);
			return { name: `Asset Share (${year})`, type: "pie", data, colorByPoint: true, startAngle, borderWidth: isSingleFull ? 0 : 1, borderColor: isSingleFull ? (data[0]?.color || undefined) : '#ffffff' };
		};
		const buildTumorSeries = (asset) => {
			const base = ASSET_COLORS[asset] || "#888888";
			const entries = Object.entries(yrData.tumors[asset] || {});
			const shades = shadeSeq(base, entries.length);
			const data = entries.map(([tumor, y], i) => ({
				name: tumor,
				y,
				color: shades[i] || base,
				selected: selTumor === tumor,
				sliced: selTumor === tumor,
				events: {
					click: () => {
						setShowLinks(false);
						setLinks({ a2t: null, t2i: null });
						if (selTumor === tumor) {
							try {
								const savedIndic = { ...common, series: [buildIndicSeries(asset, tumor)] };
								setLastIndicOpt(savedIndic);
								setExitIndic(true);
								setRevealIndic(false);
								if (indicHideTimerRef.current) clearTimeout(indicHideTimerRef.current);
								indicHideTimerRef.current = setTimeout(() => { setExitIndic(false); setLastIndicOpt(null); }, HIDE_MS);
							} catch { }
							setSelTumor(null);
							if (indicTimerRef.current) { clearTimeout(indicTimerRef.current); indicTimerRef.current = null; }
						} else {
							setSelTumor(tumor);
							setRevealIndic(false);
							if (indicTimerRef.current) clearTimeout(indicTimerRef.current);
							indicTimerRef.current = setTimeout(() => setRevealIndic(true), LINK_ANIM_MS + 50);
						}
					}
				}
			}));
			const total = data.reduce((a, d) => a + (d.y || 0), 0);
			const isSingleFull = data.length === 1 || (data.length > 0 && (data[0].y || 0) >= total * 0.999);
			if (isSingleFull && data[0]) {
				data[0].borderWidth = 0;
				data[0].borderColor = data[0].color;
			}
			const startAngle = computeStartAngleFor(data, selTumor);
			return { name: `${asset} – Tumor (${year})`, type: "pie", data, colorByPoint: true, startAngle, borderWidth: isSingleFull ? 0 : 1, borderColor: isSingleFull ? (data[0]?.color || undefined) : '#ffffff' };
		};
		const buildIndicSeries = (asset, tumor) => { const base = ASSET_COLORS[asset] || "#888888"; const arr = (yrData.indications[asset]?.[tumor] || []); const shades = shadeSeq(base, arr.length); const data = arr.map((i, idx) => ({ name: i.name, y: i.y, color: shades[idx] || base })); const total = data.reduce((a, d) => a + (d.y || 0), 0); const isSingleFull = data.length === 1 || (data.length > 0 && (data[0].y || 0) >= total * 0.999); if (isSingleFull && data[0]) { data[0].borderWidth = 0; data[0].borderColor = data[0].color; } return { name: `${asset} – ${tumor} (${year})`, type: "pie", data, colorByPoint: true, borderWidth: isSingleFull ? 0 : 1, borderColor: isSingleFull ? (data[0]?.color || undefined) : '#ffffff' }; };
		const assetSeries = buildAssetSeries(); const optAsset = { ...common, plotOptions: { ...common.plotOptions, pie: { ...common.plotOptions.pie, startAngle: assetSeries.startAngle } }, series: [assetSeries] };
		let optTumor = null, optIndic = null; if (selAsset) { const tumorSeries = buildTumorSeries(selAsset); optTumor = { ...common, plotOptions: { ...common.plotOptions, pie: { ...common.plotOptions.pie, startAngle: tumorSeries.startAngle } }, series: [tumorSeries] }; if (selTumor) optIndic = { ...common, series: [buildIndicSeries(selAsset, selTumor)] }; }
		return { optAsset, optTumor, optIndic, CAPTION_H, pieAreaH, widthPerPie: equalWidthPerPie };
	}, [BASE_STYLE, year, tokens.color, plotHeight, selAsset, selTumor, showLinks, pieLabelFs, bodySize.w]);

	const options = chartType === "pie" ? pieOptions : lineOptions;

	const [openMap, setOpenMap] = useState({});
	const toggleOpen = (asset) => setOpenMap((m) => ({ ...m, [asset]: !m[asset] }));

	React.useEffect(() => {
		if (chartType !== 'pie' || !bodyRef.current) { setLinks({ a2t: null, t2i: null }); setShowLinks(false); return; }
		const assetOk = !!assetChartRef.current?.chart?.series?.[0]?.points?.length;
		const tumorNeeded = !!selAsset; const tumorOk = !tumorNeeded || (!!tumorChartRef.current?.chart?.series?.[0]?.points?.length && revealTumor);
		const indicNeeded = !!selTumor; const indicOk = !indicNeeded || (!!indicChartRef.current?.chart?.series?.[0]?.points?.length && revealIndic);
		if (!assetOk || !tumorOk || !indicOk) { setLinks({ a2t: null, t2i: null }); setShowLinks(false); return; }
		const bodyRect = bodyRef.current.getBoundingClientRect();
		const getSliceTopBottom = (chart, selectedName) => { if (!chart || !selectedName) return null; const s = chart.series && chart.series[0]; const p = s?.points?.find(pt => pt && pt.name === selectedName); if (!s || !p || !p.shapeArgs) return null; const contRect = chart.container.getBoundingClientRect(); const center = s.center || [chart.plotWidth / 2, chart.plotHeight / 2]; const cx = contRect.left - bodyRect.left + chart.plotLeft + (center[0] || 0); const cy = contRect.top - bodyRect.top + chart.plotTop + (center[1] || 0); let dx = 0, dy = 0; const tfm = p.graphic?.element?.getAttribute?.('transform'); if (typeof tfm === 'string') { const m = /translate\(([-0-9.]+)[ ,]([-0-9.]+)\)/.exec(tfm); if (m) { dx = parseFloat(m[1] || '0') || 0; dy = parseFloat(m[2] || '0') || 0; } } const r = p.shapeArgs.r || s.radius || (Array.isArray(s.center) && s.center[2] ? s.center[2] / 2 : Math.min(chart.plotWidth, chart.plotHeight) / 2); let { start: a0, end: a1 } = p.shapeArgs; if (a1 < a0) { const t = a0; a0 = a1; a1 = t; } const span = a1 - a0, samples = Math.max(12, Math.ceil(span / (Math.PI / 36))); let top = null, bottom = null; for (let i = 0; i <= samples; i++) { const ang = a0 + span * (i / samples); const x = cx + dx + Math.cos(ang) * r; const y = cy + dy + Math.sin(ang) * r; if (!top || y < top.y) top = { x, y }; if (!bottom || y > bottom.y) bottom = { x, y }; } return { top, bottom }; };
		const getPieCenter = (chart) => { if (!chart) return null; const s = chart.series && chart.series[0]; if (!s) return null; const center = s.center || [chart.plotWidth / 2, chart.plotHeight / 2]; const contRect = chart.container.getBoundingClientRect(); const x = contRect.left - bodyRect.left + chart.plotLeft + (center[0] || 0); const y = contRect.top - bodyRect.top + chart.plotTop + (center[1] || 0); const r = (typeof s.radius === 'number') ? s.radius : (Array.isArray(s.center) && typeof s.center[2] === 'number' ? s.center[2] / 2 : Math.min(chart.plotWidth, chart.plotHeight) / 2); return { x, y, r, top: { x, y: y - r }, bottom: { x, y: y + r } }; };
		const compute = () => { const chartA = assetChartRef.current?.chart; const chartT = tumorChartRef.current?.chart; const chartI = indicChartRef.current?.chart; let a2t = null, t2i = null; if (selAsset && chartA && chartT) { const src = getSliceTopBottom(chartA, selAsset), dst = getPieCenter(chartT); if (src && dst) { a2t = { top: { x1: Math.round(src.top.x), y1: Math.round(src.top.y), x2: Math.round(dst.top.x), y2: Math.round(dst.top.y) }, bottom: { x1: Math.round(src.bottom.x), y1: Math.round(src.bottom.y), x2: Math.round(dst.bottom.x), y2: Math.round(dst.bottom.y) }, }; } } if (selTumor && chartT && chartI) { const src = getSliceTopBottom(chartT, selTumor), dst = getPieCenter(chartI); if (src && dst) { t2i = { top: { x1: Math.round(src.top.x), y1: Math.round(src.top.y), x2: Math.round(dst.top.x), y2: Math.round(dst.top.y) }, bottom: { x1: Math.round(src.bottom.x), y1: Math.round(src.bottom.y), x2: Math.round(dst.bottom.x), y2: Math.round(dst.bottom.y) }, }; } } const readyA2T = !selAsset || !!a2t; const readyT2I = !selTumor || !!t2i; if (readyA2T && readyT2I) { setLinks({ a2t: a2t || null, t2i: t2i || null }); requestAnimationFrame(() => setShowLinks(!!(a2t || t2i))); if (recomputeTimerRef.current) clearTimeout(recomputeTimerRef.current); recomputeTimerRef.current = setTimeout(() => setShowLinks((p) => p), 280); } else { setLinks({ a2t: null, t2i: null }); setShowLinks(false); } };
		setShowLinks(false); setLinks({ a2t: null, t2i: null }); const raf = requestAnimationFrame(() => compute()); const t = setTimeout(() => compute(), 120); return () => { cancelAnimationFrame(raf); clearTimeout(t); };
	}, [chartType, selAsset, selTumor, year, plotHeight, bodySize.w, bodySize.h, revealTumor, revealIndic]);

	const cycleLabel = useMemo(() => cycleLabelProp || String(cycleId || ""), [cycleId, cycleLabelProp]);
	const baseTitle = chartType === "pie" ? "Source of Business" : "Ex-Factory Net Revenue";
	const computedTitle = `${baseTitle} | ${cycleLabel}`;

	const renderBody = () => {
		if (loading) {
			const h = plotHeight || 260;
			return (
				<div className="chart__body chart__body--empty" style={{ height: `${h}px`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
					<span className="chart__emptyCapsule" style={{ background: 'transparent', color: tokens.color }}>Loading chart data...</span>
				</div>
			);
		}
		const emptyByCompletion = Array.isArray(allowedAssets) && allowedList.length === 0;
		if (noSubmission || emptyByCompletion) {
			const h = plotHeight || 260;
			return (
				<div className="chart__body chart__body--empty" style={{ height: `${h}px` }}>
					<span className="chart__emptyCapsule" role="status" aria-live="polite">No submission found</span>
				</div>
			);
		}

		// Check if all data is zero (no actual revenue data)
		const hasAnyData = Object.values(dataLine || {}).some(series =>
			Array.isArray(series) && series.some(val => val > 0)
		);

		if (!hasAnyData) {
			const h = plotHeight || 260;
			return (
				<div className="chart__body chart__body--empty" style={{ height: `${h}px` }}>
					<span className="chart__emptyCapsule" role="status" aria-live="polite">No data found...please select another cycle</span>
				</div>
			);
		}
		if (chartType === "table") {
			const yrData = revenueByYear[year] ?? revenueByYear[2025];
			const assetsOrder = (Array.isArray(allowedAssets) ? ALL_ASSETS.filter(a => allowedList.includes(a)) : ALL_ASSETS);
			// Labels for table headers should match the chart's x-axis labels (CY/FY with 2-digit year)
			const headerLabels = categories;
			const hasOpen = Object.values(openMap).some(Boolean);
			return (
				<div className="chart__body chart__body--table" style={plotHeight ? { height: `${plotHeight}px`, flex: `0 0 ${plotHeight}px` } : { minHeight: 240 }}>
					<div
						className={`chart__tableWrap ${hasOpen ? 'has-open' : ''}`}
						data-has-open={hasOpen ? 'true' : 'false'}
						style={plotHeight ? { height: `${plotHeight}px`, boxSizing: "border-box", overflow: "auto" } : { height: "100%", boxSizing: "border-box", overflow: "auto" }}
					>
						<table className="chart__table" role="grid" aria-label="Net Revenue by Asset">
							<colgroup>
								<col style={{ width: "38px" }} />
								{Array.from({ length: YEARS.length + 1 }).map((_, i) => (<col key={i} style={{ width: `${100 / (YEARS.length + 1)}%` }} />))}
							</colgroup>
							<thead>
								<tr>
									<th aria-label="expand" />
									<th>Asset</th>
									{headerLabels.map((lbl, idx) => (<th key={`${lbl}-${idx}`} title={lbl.startsWith('FY') ? 'Fiscal Year' : 'Calendar Year'}>{lbl}</th>))}
								</tr>
							</thead>
							<tbody>
								{assetsOrder.map((asset, ai) => (
									<React.Fragment key={asset}>
										<tr className={`chart__exp ${openMap[asset] ? "is-open" : ""}`} onClick={(e) => { if (e.target.closest("button,a,input,select,textarea,[role='button']")) return; toggleOpen(asset); }} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleOpen(asset); } }} tabIndex={0} aria-expanded={!!openMap[asset]} aria-controls={`row-details-${asset}`}>
											<td className="chart__exp">
												<button type="button" className={`chart__expbtn ${openMap[asset] ? "is-open" : ""}`} onClick={(ev) => { ev.stopPropagation(); toggleOpen(asset); }} aria-expanded={!!openMap[asset]} aria-controls={`row-details-${asset}`} title={openMap[asset] ? "Collapse" : "Expand"}>
													<span className="icon"><FaChevronDown /></span>
												</button>
											</td>
											<td>
												<span className="chart__dot" style={{ backgroundColor: ASSET_COLORS[asset] }} />
												{asset}
											</td>
											{dataTotalsForDetails[asset].map((v, i) => { const yM = (v || 0) / 1e6; const yTxt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(yM); return (<td key={`${asset}-${i}`}>{yTxt}M</td>); })}
										</tr>
										<tr id={`row-details-${asset}`} className={`chart__subrow ${openMap[asset] ? "is-open" : ""}`}>
											<td />
											<td colSpan={YEARS.length + 1} className="chart__subcell">
												<div className="chart__subwrap" aria-hidden={!openMap[asset]}>
													<IndicationSubtable asset={asset} YEARS={YEARS} dataGranular={granularDetails} labels={headerLabels} />
												</div>
											</td>
										</tr>
									</React.Fragment>
								))}
							</tbody>
						</table>
					</div>
				</div>
			);
		}
		if (!chartReady || !plotHeight) return <div className="chart__body" style={{ height: 260 }} />;
		if (chartType !== 'pie') {
			return (
				<div className="chart__body" style={{ height: `${plotHeight}px`, flex: `0 0 ${plotHeight}px` }}>
					<HighchartsReact key={`${chartType}-${fyMode}-${year}-${cycleId}`} ref={chartRef} highcharts={Highcharts} options={options} containerProps={{ style: { width: "100%", height: `${plotHeight}px` } }} />
				</div>
			);
		}
		const { optAsset, optTumor, optIndic, widthPerPie } = options; const piesClass = !selAsset ? 'chart__pies chart__pies--single' : selAsset && !selTumor ? 'chart__pies chart__pies--double' : 'chart__pies chart__pies--triple';
		const captionStyle = { marginTop: 4, fontSize: '12px', lineHeight: 1.2, textAlign: 'center', color: tokens.color, opacity: 0.9 };
		return (
			<div ref={bodyRef} className="chart__body" style={{ height: `${plotHeight}px`, flex: `0 0 ${plotHeight}px` }}>
				<div className={piesClass} style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 20, width: '100%' }}>
					<div className={`chartPie chartPie--asset ${selAsset ? 'is-shifted' : ''}`} style={{ width: widthPerPie ? `${widthPerPie}px` : undefined }}>
						<div className="chartPie__canvas"><HighchartsReact key={`asset-${year}`} ref={assetChartRef} highcharts={Highcharts} options={optAsset} containerProps={{ style: { width: widthPerPie ? `${widthPerPie}px` : 'auto' } }} /></div>
						<div className="chartPie__caption" style={captionStyle} aria-hidden="true">Asset</div>
					</div>
					{optTumor && (
						<div className={`chartPie chartPie--tumor ${revealTumor ? '' : 'is-hidden'} ${exitTumor ? 'is-exit' : ''}`} style={{ width: widthPerPie ? `${widthPerPie}px` : undefined }}>
							{revealTumor && (<div className="chartPie__canvas"><HighchartsReact key={`tumor-${year}-${selAsset}`} ref={tumorChartRef} highcharts={Highcharts} options={optTumor} containerProps={{ style: { width: widthPerPie ? `${widthPerPie}px` : 'auto' } }} /></div>)}
							{!revealTumor && exitTumor && lastTumorOpt && (<div className="chartPie__canvas"><HighchartsReact key={`tumor-exit-${year}-${selAsset}`} highcharts={Highcharts} options={lastTumorOpt} containerProps={{ style: { width: widthPerPie ? `${widthPerPie}px` : 'auto' } }} /></div>)}
							<div className="chartPie__caption" style={captionStyle} aria-hidden="true">Tumor</div>
						</div>
					)}
					{optIndic && (
						<div className={`chartPie chartPie--indic ${revealIndic ? '' : 'is-hidden'} ${exitIndic ? 'is-exit' : ''}`} style={{ width: widthPerPie ? `${widthPerPie}px` : undefined }}>
							{revealIndic && (<div className="chartPie__canvas"><HighchartsReact key={`indic-${year}-${selAsset}-${selTumor}`} ref={indicChartRef} highcharts={Highcharts} options={optIndic} containerProps={{ style: { width: widthPerPie ? `${widthPerPie}px` : 'auto' } }} /></div>)}
							{!revealIndic && exitIndic && lastIndicOpt && (<div className="chartPie__canvas"><HighchartsReact key={`indic-exit-${year}-${selAsset}-${selTumor}`} highcharts={Highcharts} options={lastIndicOpt} containerProps={{ style: { width: widthPerPie ? `${widthPerPie}px` : 'auto' } }} /></div>)}
							<div className="chartPie__caption" style={captionStyle} aria-hidden="true">Indication</div>
						</div>
					)}
				</div>

				{/* Connector overlay — render after pies when available */}
				{showLinks && (links.a2t || links.t2i) && (
					<svg
						className="chart__links is-on chart__links--race chart__links--raceDot"
						width={bodySize.w}
						height={bodySize.h}
						aria-hidden="true"
						style={{ pointerEvents: 'none' }}
					>
						{links.a2t && (
							<>
								<line x1={links.a2t.top.x1} y1={links.a2t.top.y1} x2={links.a2t.top.x2} y2={links.a2t.top.y2} stroke="#94a3b8" strokeWidth="1.5" />
								<circle className="chart__raceDot" cx={links.a2t.top.x1} cy={links.a2t.top.y1} r="3.5" fill="#94a3b8" style={{ "--dx": `${(links.a2t.top.x2 - links.a2t.top.x1)}px`, "--dy": `${(links.a2t.top.y2 - links.a2t.top.y1)}px` }} />
								<line x1={links.a2t.bottom.x1} y1={links.a2t.bottom.y1} x2={links.a2t.bottom.x2} y2={links.a2t.bottom.y2} stroke="#94a3b8" strokeWidth="1.5" />
								<circle className="chart__raceDot" cx={links.a2t.bottom.x1} cy={links.a2t.bottom.y1} r="3.5" fill="#94a3b8" style={{ "--dx": `${(links.a2t.bottom.x2 - links.a2t.bottom.x1)}px`, "--dy": `${(links.a2t.bottom.y2 - links.a2t.bottom.y1)}px` }} />
							</>
						)}
						{links.t2i && (
							<>
								<line x1={links.t2i.top.x1} y1={links.t2i.top.y1} x2={links.t2i.top.x2} y2={links.t2i.top.y2} stroke="#94a3b8" strokeWidth="1.5" />
								<circle className="chart__raceDot" cx={links.t2i.top.x1} cy={links.t2i.top.y1} r="3.5" fill="#94a3b8" style={{ "--dx": `${(links.t2i.top.x2 - links.t2i.top.x1)}px`, "--dy": `${(links.t2i.top.y2 - links.t2i.top.y1)}px` }} />
								<line x1={links.t2i.bottom.x1} y1={links.t2i.bottom.y1} x2={links.t2i.bottom.x2} y2={links.t2i.bottom.y2} stroke="#94a3b8" strokeWidth="1.5" />
								<circle className="chart__raceDot" cx={links.t2i.bottom.x1} cy={links.t2i.bottom.y1} r="3.5" fill="#94a3b8" style={{ "--dx": `${(links.t2i.bottom.x2 - links.t2i.bottom.x1)}px`, "--dy": `${(links.t2i.bottom.y2 - links.t2i.bottom.y1)}px` }} />
							</>
						)}
					</svg>
				)}
			</div>
		);
	};

	return (
		<section ref={sectionRef} className="chart card-surface">
			<div ref={headRef} className="chart__head">
				<div className="chart__top">
					<div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 'calc(var(--chart-head-h) - 8px)' }}>
						<div className="chart__title" style={{ color: tokens.color, fontSize: "var(--chart-title-fs)", whiteSpace: 'nowrap' }}>{computedTitle}</div>
						{chartType === 'pie' && (
							<div style={{ display: 'flex', alignItems: 'center' }}>
								<YearSelect value={year} options={YEARS} onChange={(y) => dispatch(setYear(y))} />
							</div>
						)}
					</div>
					<div className="chart__actions">
						<button className={`chart__btn ${chartType === "line" ? "is-active" : ""}`} title="Line Chart" aria-pressed={chartType === "line"} onClick={() => dispatch(setChartType("line"))}><FaChartLine /></button>
						<button className={`chart__btn ${chartType === "pie" ? "is-active" : ""}`} title="Pie Chart" aria-pressed={chartType === "pie"} onClick={() => dispatch(setChartType("pie"))}><FaChartPie /></button>
						<button className={`chart__btn ${chartType === "table" ? "is-active" : ""}`} title="Table" aria-pressed={chartType === "table"} onClick={() => dispatch(setChartType("table"))}><FaFileInvoice /></button>
					</div>
				</div>
				<div className="chart__bottom" style={{ justifyContent: 'flex-start', marginTop: 6 }}>
					<div className="chart__pill pill_shell" role="group" aria-label="Year mode" data-active={fyMode}>
						<button type="button" className={`chart__pillBtn pillbtn ${fyMode === 'CY' ? 'is-active' : ''}`} aria-pressed={fyMode === 'CY'} onClick={() => dispatch(setFyMode('CY'))} title="Calendar Year">CY</button>
						<button type="button" className={`chart__pillBtn pillbtn ${fyMode === 'FY' ? 'is-active' : ''}`} aria-pressed={fyMode === 'FY'} onClick={() => dispatch(setFyMode('FY'))} title="Fiscal Year">FY</button>
					</div>
					{chartType === 'line' && (
						<div className="chart__legendKey" role="group" aria-label="Line style legend">
							<span className="chart__kItem"><span className="chart__kSwatch chart__kSwatch--solid" aria-hidden="true" /><span className="chart__kLabel">Actuals</span></span>
							<span className="chart__kItem"><span className="chart__kSwatch chart__kSwatch--dash" aria-hidden="true" /><span className="chart__kLabel">Forecasted</span></span>
						</div>
					)}
				</div>
			</div>
			{renderBody()}
		</section>
	);
}
