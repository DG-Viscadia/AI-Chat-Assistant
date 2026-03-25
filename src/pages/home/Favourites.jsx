import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { FaRegEdit } from "react-icons/fa";
import { FaBookOpen, FaChartLine, FaChartPie, FaFileInvoice, FaProjectDiagram, FaSitemap, FaUserShield, FaUsers, FaClipboardList, FaFolderOpen, FaPlusCircle, FaFileExcel, FaFilePowerpoint } from "react-icons/fa";
import ripple from "../../assets/Group120274.png";
import { setFavKeys as setFavKeysAction } from "./slice";
// Removed request logging dependencies

export default function Favourites({ onUpdateFavourites }) {
	const navigate = useNavigate();
	const dispatch = useDispatch();
	const favKeys = useSelector((s) => s.home.favKeys);
    const userEmail = useSelector((s) => s?.auth?.userAttributes?.email);

	const ICON_MAP = {
		um: FaUsers,               // User Management
		am: FaUserShield,          // Access Management
		fg: FaProjectDiagram,      // Forecast Governance
		st: FaClipboardList,       // Submission Tracking
		ml: FaFolderOpen,          // Mode (Model) Library
		cnm: FaPlusCircle,         // Create New Model
		kh: FaBookOpen,            // Knowledge Hub
		pbi: FaChartPie,           // Power BI Storyboards
		ppt: FaFilePowerpoint,     // PowerPoint Storyboards
	};

	const allFeatures = useMemo(
		() => [
			{ key: "um", title: "User Management", to: "/user-management" },
			{ key: "am", title: "Access Management", to: "/access-management" },
			{ key: "fg", title: "Cycle Management", to: "/cycle-management" },
			{ key: "st", title: "Submission Tracking", to: "/submission-tracking" },
			{ key: "ml", title: "Model Library", to: "/model-management" },
			{ key: "cnm", title: "Create New Model", to: "/models/create-wizard" },
			{ key: "kh", title: "Knowledge Hub", to: "/knowledge-hub" },
			{ key: "pbi", title: "Power BI Storyboards", to: "/powerbi-storyboards" },
			{ key: "ppt", title: "PowerPoint Storyboards", to: "/report-automation" },
		],
		[]
	);

    // Backend page_key slugs expected by the API
    const PAGE_KEY_MAP = {
        um: "user-management",
        am: "access-management",
        fg: "cycle-management",
        st: "submission-tracking",
        ml: "model-management",
        cnm: "create-new-model",
        kh: "knowledge-hub",
        pbi: "powerbi-storyboards",
        ppt: "report-automation",
    };

	const favItems = allFeatures.filter((f) => favKeys.includes(f.key));

	const [open, setOpen] = useState(false);
	const [saving, setSaving] = useState(false);
	const [tempSet, setTempSet] = useState(new Set(favKeys));
	const MAX = 3;

	const openPopup = () => {
		// Initialize temp selection from current favourites
		const nextSet = new Set(favKeys);
		setTempSet(nextSet);
		setOpen(true);

		// No logs on edit as requested
	};
	const closePopup = () => setOpen(false);

	const handleToggle = (key, makeYes) => {
		setTempSet((prev) => {
			const next = new Set(prev);
			if (makeYes) {
				if (next.has(key) || next.size >= MAX) return next;
				next.add(key);
			} else {
				next.delete(key);
			}
			return next;
		});
	};

	const canConfirm = tempSet.size === MAX;
	const toApiSlug = (k, to) => PAGE_KEY_MAP[k] || (to || "").replace(/^\//, "").replaceAll("/", "-") || k;
	const confirm = async () => {
		if (!canConfirm) return;

		// Determine final order as the order of keys we store
		const chosenKeys = Array.from(tempSet).slice(0, MAX);
		dispatch(setFavKeysAction(chosenKeys));

		// Build API payload: exactly 3 favourites
		const lookup = Object.fromEntries(allFeatures.map(f => [f.key, f]));
		const favouritesPayload = chosenKeys.map((k, idx) => {
			const f = lookup[k] || {};
			return {
				page_key: toApiSlug(k, f.to),
				display_name: f.title || k,
				sort_order: idx + 1,
			};
		});

		try {
			setSaving(true);
			if (typeof onUpdateFavourites === 'function') {
				await onUpdateFavourites(favouritesPayload);
			}
			setOpen(false);
		} catch (e) {
			console.error('[Favourites] Update failed:', e);
		} finally {
			setSaving(false);
		}
	};

	React.useEffect(() => {
		if (!open) return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const onKey = (e) => { if (e.key === "Escape") closePopup(); };
		window.addEventListener("keydown", onKey);
		return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
	}, [open]);

	return (
		<>
			<section className="favcards card-surface">
				<button type="button" className="favcards__edit" onClick={openPopup} aria-label="Edit favourites" aria-haspopup="dialog">
					<FaRegEdit />
				</button>

				<div className="favcards__head">Your Favourites</div>

				<div className="favcards__grid">
					{favItems.map(({ key, title, to }) => {
						const Icon = ICON_MAP[key] ?? FaProjectDiagram;
						return (
							<button key={key} type="button" className="favcard" style={{ "--fav-ripple": `url(${ripple})` }} onClick={() => navigate(to)} aria-label={title}>
								<div className="favcard__title">{title}</div>
								<div className="favcard__icon"><Icon /></div>
							</button>
						);
					})}
				</div>
			</section>

			{open && (
				<div className="favmodal" role="dialog" aria-modal="true" aria-labelledby="favmodal-title">
					<button className="favmodal__backdrop" onClick={closePopup} aria-label="Close" />
					<div className="favmodal__panel">
						<div className="favmodal__header">
							<h3 id="favmodal-title">Choose your favourite pages</h3>
							<button className="favmodal__x" onClick={closePopup} aria-label="Close">×</button>
						</div>
						<div className="favmodal__hint">Choose 3 favorites (<b>{tempSet.size}</b> selected).</div>
						<div className="favmodal__list">
							{allFeatures.map((f, idx) => {
								const selected = tempSet.has(f.key);
								const atMax = tempSet.size >= MAX;
								const disableYes = !selected && atMax;
								return (
									<div key={f.key} className="favmodal__row">
										<div className="favmodal__num">{idx + 1}</div>
										<div className={`favmodal__name ${selected ? "is-yes" : "is-no"}`}>{f.title}</div>
										<div className="favtoggle" role="group" aria-label={`${f.title} toggle`}>
											<button type="button" className={`favtoggle__btn favtoggle__btn--yes ${selected ? "is-on" : ""}`} onClick={() => handleToggle(f.key, true)} disabled={disableYes}>Yes</button>
											<button type="button" className={`favtoggle__btn favtoggle__btn--no ${!selected ? "is-on" : ""}`} onClick={() => handleToggle(f.key, false)}>No</button>
										</div>
									</div>
								);
							})}
						</div>
						<div className="favmodal__actions">
							<button className="favmodal__btn" onClick={closePopup} disabled={saving}>Cancel</button>
							<button className="favmodal__btn favmodal__btn--primary" disabled={!canConfirm || saving} onClick={confirm}>{saving ? 'Saving…' : 'Confirm (3)'}</button>
						</div>
					</div>
				</div>
			)}
		</>
	);
}
