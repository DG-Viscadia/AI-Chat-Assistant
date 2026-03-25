import React, { useMemo, useState, useCallback } from "react";
import ReactDOM from "react-dom";
import { IoChevronDown, IoChevronDownOutline, IoChevronUpOutline } from "react-icons/io5";

function formatDue(dateStr) {
	try {
		const d = new Date(dateStr);
		if (isNaN(d.getTime())) return dateStr || "";
		const mo = d.toLocaleString(undefined, { month: "long" });
		const day = d.toLocaleString(undefined, { day: "2-digit" });
		const year = d.getFullYear();
		return `${mo} ${day}, ${year}`;
	} catch { return dateStr || ""; }
}

export default function CycleSummary({ cycles = [], value, onChange, pageSize = 3 }) {
	// console.log("CycleSummary Raw Data:", cycles);
	const [selId, setSelId] = useState(value ?? cycles[0]?.id);
	const [open, setOpen] = useState(false);
	const wrapRef = React.useRef(null);
	const [menuPos, setMenuPos] = useState(null);

	const sel = useMemo(() => cycles.find((c) => c.id === selId) || cycles[0], [cycles, selId]);

	const [start, setStart] = useState(0);
	const rows = useMemo(() => {
		const list = sel?.rows || [];
		return list.filter(r => {
			const parts = String(r.sub || "0/0").split("/");
			const den = parseInt(parts[1], 10) || 0;
			return den > 0;
		});
	}, [sel]);
	const maxStart = Math.max(0, rows.length - pageSize);
	const visible = rows.slice(start, start + pageSize);
	const canPage = rows.length > pageSize;

	const totals = React.useMemo(() => {
		let submitted = 0; let total = 0;
		for (const r of rows) {
			const [a, b] = String(r?.sub || "0/0").split("/").map((n) => parseInt(n, 10) || 0);
			submitted += a; total += b;
		}
		return { submitted, total };
	}, [rows]);

	const pct = Math.max(0, Math.min(100, totals.total ? Math.round((totals.submitted / totals.total) * 100) : 0));
	const headline = `${totals.submitted}/${totals.total} forecasts submitted`;

	// Determine progress bar color per requirements:
	// 1. Complete (submitted === total) => green (regardless of due date; spec mentions due passed)
	// 2. Incomplete & before due date => yellow
	// 3. Incomplete & after due date => red
	// 4. Not started (0/total) & before due date => gray
	// If due date missing/invalid, fall back to yellow unless complete.
	let progressColor = undefined;
	const now = new Date();
	const dueDate = sel?.due ? new Date(sel.due) : null;
	const hasDue = dueDate && !isNaN(dueDate.getTime());
	const submittedAll = totals.total > 0 && totals.submitted >= totals.total;
	const notStarted = totals.total > 0 && totals.submitted === 0;
	const pastDue = hasDue ? now > dueDate : false;

	if (submittedAll) {
		progressColor = '#2cb34b'; // green
	} else if (notStarted && hasDue && !pastDue) {
		progressColor = '#9e9e9e'; // gray
	} else if (!submittedAll && hasDue && pastDue) {
		progressColor = '#c62828'; // red
	} else if (!submittedAll) {
		progressColor = '#f9a825'; // yellow
	}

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

	// Position menu within the card and keep it fully visible, like YearSelect
	const recalcPosition = useCallback(() => {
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

	const choose = (id) => { setSelId(id); onChange && onChange(id); setOpen(false); setStart(0); };
	const moveUp = () => setStart((s) => Math.max(0, s - 1));
	const moveDown = () => setStart((s) => Math.min(maxStart, s + 1));

	return (
		<section className="cs cs--plain card-surface">
			<div className="cs__grid cs__cap" ref={wrapRef}>
				<div className="cs__label">Select Cycle:</div>

				<div className="cs__select">
					<button type="button" className={`csdd__head ${open ? "is-open" : ""}`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Select Cycle">
						<span className="csdd__value">{sel?.label}</span>
						<IoChevronDown className="csdd__chev" aria-hidden="true" />
					</button>

					{open &&
						ReactDOM.createPortal(
							<>
								<button className="csdd__backdrop" onClick={() => setOpen(false)} />
								<div
									className="csdd__menu"
									role="listbox"
									aria-label="Cycles"
									style={{
										position: "fixed",
										top: menuPos?.top ?? 0,
										left: menuPos?.left ?? 0,
										minWidth: menuPos?.minWidth ?? 180,
										maxHeight: menuPos?.maxHeight ?? 280,
									}}
								>
									{[...cycles].sort((a, b) => {
										// Sort by start date descending (latest first)
										const startA = a.startDate ? new Date(a.startDate).getTime() : 0;
										const startB = b.startDate ? new Date(b.startDate).getTime() : 0;
										if (startB !== startA) return startB - startA;

										// Fallback to due date descending if start dates are equal
										const dateA = a.due ? new Date(a.due).getTime() : 0;
										const dateB = b.due ? new Date(b.due).getTime() : 0;
										if (dateB !== dateA) return dateB - dateA;

										// Fallback to uid descending
										return (b.uid ?? 0) - (a.uid ?? 0);
									}).map((c) => (
										<button key={c.id} role="option" aria-selected={c.id === selId} className="csdd__option" onClick={() => choose(c.id)}>
											{c.label}
										</button>
									))}
								</div>
							</>,
							document.body
						)}
				</div>

				<div className="cs__dueWrap">
					<span className="cs__cap-label">Due Date:&nbsp;</span>
					<time className="cs__cap-date cs__cap-date--accent" dateTime={sel?.due || ""}>{formatDue(sel?.due)}</time>
				</div>
			</div>

			<div className="cs__progress" aria-hidden="true">
				<div className="cs__progress-fill" style={{ ['--cs-p']: pct / 100, backgroundColor: progressColor }} />
			</div>

			<div className="cs__headline">{headline}</div>

			<div className="cs__tableWrap">
				<div className="cs__table">
					<div className="cs__grid cs__thead">
						<div className="cs__th cs__th--left">Assets</div>
						<div className="cs__th cs__th--center">Submissions</div>
					</div>
					<div className="cs__tbody">
						{visible.map((r, i) => (
							<div key={`${start}-${i}`} className="cs__grid cs__tr">
								<div className="cs__td cs__td--asset">{r.asset}</div>
								<div className="cs__td cs__td--value">{r.sub}</div>
							</div>
						))}
					</div>
				</div>

				{canPage && (
					<div className="cs__pager" role="group" aria-label="Row pager">
						<button className="cs__pagerBtn" onClick={moveUp} disabled={start === 0} aria-label="Previous row" title="Previous row"><IoChevronUpOutline /></button>
						<button className="cs__pagerBtn" onClick={moveDown} disabled={start === maxStart} aria-label="Next row" title="Next row"><IoChevronDownOutline /></button>
					</div>
				)}
			</div>
		</section>
	);
}
