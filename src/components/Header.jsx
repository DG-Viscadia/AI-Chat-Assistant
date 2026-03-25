// src/components/Header.jsx
import React, { useState, useRef, useEffect, useMemo } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import "../styles/PageFX.css"; // ensure page-fx classes available for header-triggered transitions
import { createPortal } from "react-dom";
import { logout } from "../api/auth";
import "../styles/HeaderFooter.css";
import "../styles/Login.css"; // reuse loading-cover overlay styles for logout

import brandLockup from "../assets/Logo-Placeholder.png";
import { UserCog, HelpCircle, LogOut, ChevronDown, Bell } from "lucide-react";

import Avatar from "./Avatar";
import { useProfilePicture } from "../hooks/useProfilePicture";
import { useDispatch, useSelector } from "react-redux";
import { clearUserAttributes, clearProfilePicUrl, clearAllUserProfilePics, setAuthenticated } from "../store/authSlice";
import { clearAllCachedProfilePics } from "../utils/profilePicCache";
import { resetUsersState } from "../store/users.store";
import { resetKnowledgeHubState } from "../store/knowledgeHubSlice";
import { clearCurrentUserAccess } from "../store/currentUserAccessSlice";
import { useGlobalFeatureAccess, useHasFeature, useHasAnyFeature } from "../hooks/useGlobalFeatureAccess";
import { HEADER_ACCESS_MAP, HEADER_LABELS, REPORTING_SUBMENU_ACCESS } from "../config/headerAccessConfig";

export default function Header({ active = "" }) {
  const dispatch = useDispatch();
  const { profilePicUrl, initials } = useProfilePicture();

  // Memoized selectors to prevent unnecessary re-renders
  const userName = useSelector((state) => {
    const attrs = state.auth?.userAttributes || {};
    return attrs.name || [attrs.given_name, attrs.family_name].filter(Boolean).join(" ") || "User";
  });
  const userEmail = useSelector((state) => state.auth?.userAttributes?.email || "");

  // --- Access gating (reads GLOBAL store, not Home's local store) ---
  const { isAdmin, loaded: accessLoaded, featuresByKey } = useGlobalFeatureAccess();
  const canCycles = useHasFeature(8);
  const canModels = useHasFeature(9);
  const canOutlooks = useHasFeature(10);
  const canAnyReport = useHasAnyFeature([5, 6, 7, 11, 12]);
  const canPBI = useHasAnyFeature([5, 6, 7]);
  const canPPT = useHasFeature(11);



  /** Check if a header key is disabled for the current user */
  const isTabDisabled = (key) => {
    if (!accessLoaded) return true; // not loaded yet — disable tabs (secure by default)
    const rule = HEADER_ACCESS_MAP[key];
    if (!rule || rule.alwaysVisible) return false;
    if (isAdmin) return false;
    // Use pre-computed booleans
    switch (key) {
      case 'user': return !canCycles;    // Users page requires Platform Governance (feature 8)
      case 'forecast': return !canCycles;
      case 'model': return false;  // Model Management is open to all users
      case 'knowledge': return !canOutlooks;
      case 'report': return !canAnyReport;
      default: return false;
    }
  };

  const [showMenu, setShowMenu] = useState(false);
  const triggerRef = useRef(null);
  const menuCardRef = useRef(null);
  const [menuPos, setMenuPos] = useState({ top: 0, right: 0 });
  const [loggingOut, setLoggingOut] = useState(false);

  // Forecast Reporting dropdown
  const [showReportMenu, setShowReportMenu] = useState(false);
  const reportTriggerRef = useRef(null);
  const reportMenuRef = useRef(null);
  const [reportPos, setReportPos] = useState({ top: 0, left: 0, width: 0 });

  // Model Management dropdown
  const [showModelMenu, setShowModelMenu] = useState(false);
  const modelTriggerRef = useRef(null);
  const modelMenuRef = useRef(null);
  const [modelPos, setModelPos] = useState({ top: 0, left: 0, width: 0 });

  const navigate = useNavigate();
  const location = useLocation();

  // Any route under Reporting section should highlight the Reporting tab.
  // Includes Power BI Storyboards, Report Automation (Excel), PowerPoint Storyboards variants.
  const reportingRouteRegex = /^(?:\/powerbi-storyboards|\/report-automation|\/powerpoint-storyboards)/i;
  const isReportingActive = reportingRouteRegex.test(location.pathname);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      // Flip auth flag immediately
      dispatch(setAuthenticated(false));
      // Proactively clear Redux-held user details and cached avatars
      dispatch(clearUserAttributes());
      dispatch(clearProfilePicUrl());
      dispatch(clearAllUserProfilePics());
      // Clear persisted avatar cache as well
      try {
        clearAllCachedProfilePics();

        // Clear all API caches on logout
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i) || "";
          // Clear both api_cache and persist:auth (redux-persist)
          if (k.startsWith("api_cache:") || k.startsWith("persist:")) {
            keysToRemove.push(k);
          }
        }
        keysToRemove.forEach(k => localStorage.removeItem(k));
      } catch { }
      // Also clear users slice data to avoid any residual UI
      dispatch(resetUsersState());
      dispatch(resetKnowledgeHubState());
      dispatch(clearCurrentUserAccess());
      navigate("/login"); // route away; overlay stays until new screen
    } catch (error) {
      console.error("Logout failed:", error);
      setLoggingOut(false); // allow retry
    }
  };

  const placeMenu = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    setMenuPos({
      top: r.bottom + window.innerHeight * 0.01,
      right: Math.max(0, window.innerWidth - r.right),
    });
  };

  const placeReportMenu = () => {
    const btn = reportTriggerRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const margin = 8;
    const vw = window.innerWidth;
    // Make the dropdown wider than its trigger while respecting viewport margins
    const WIDE_MENU = 200; // px; adjust if you want a different width
    const desiredWidth = Math.min(WIDE_MENU, vw - margin * 2);
    const left = Math.min(Math.max(margin, r.left), vw - desiredWidth - margin);
    setReportPos({
      top: r.bottom + window.innerHeight * 0.01,
      left,
      width: desiredWidth,
    });
  };

  const placeModelMenu = () => {
    const btn = modelTriggerRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const margin = 8;
    const vw = window.innerWidth;
    // Make the dropdown wider than its trigger while respecting viewport margins
    const WIDE_MENU = 200; // px; adjust if you want a different width
    const desiredWidth = Math.min(WIDE_MENU, vw - margin * 2);
    const left = Math.min(Math.max(margin, r.left), vw - desiredWidth - margin);
    setModelPos({
      top: r.bottom + window.innerHeight * 0.01,
      left,
      width: desiredWidth,
    });
  };

  useEffect(() => {
    if (!showMenu) return;
    placeMenu();
    const onResize = () => placeMenu();
    const onScroll = () => placeMenu();
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, true);
    window.visualViewport?.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [showMenu]);

  useEffect(() => {
    if (!showReportMenu) return;
    placeReportMenu();
    const onResize = () => placeReportMenu();
    const onScroll = () => placeReportMenu();
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, true);
    window.visualViewport?.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [showReportMenu]);

  useEffect(() => {
    if (!showModelMenu) return;
    placeModelMenu();
    const onResize = () => placeModelMenu();
    const onScroll = () => placeModelMenu();
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("scroll", onScroll, true);
    window.visualViewport?.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, [showModelMenu]);

  useEffect(() => {
    if (!showMenu) return;
    const onDocDown = (e) => {
      const t = e.target;
      if (triggerRef.current?.contains(t)) return;
      if (menuCardRef.current?.contains(t)) {
        if (!t.closest(".menu-item")) setShowMenu(false);
        return;
      }
      setShowMenu(false);
    };
    const onKey = (e) => e.key === "Escape" && setShowMenu(false);
    document.addEventListener("mousedown", onDocDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [showMenu]);

  useEffect(() => {
    if (!showReportMenu) return;
    const onDocDown = (e) => {
      const t = e.target;
      if (reportTriggerRef.current?.contains(t)) return;
      if (reportMenuRef.current?.contains(t)) return; // clicks inside menu should not close automatically
      setShowReportMenu(false);
    };
    const onKey = (e) => e.key === "Escape" && setShowReportMenu(false);
    document.addEventListener("mousedown", onDocDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [showReportMenu]);

  useEffect(() => {
    if (!showModelMenu) return;
    const onDocDown = (e) => {
      const t = e.target;
      if (modelTriggerRef.current?.contains(t)) return;
      if (modelMenuRef.current?.contains(t)) return; // clicks inside menu should not close automatically
      setShowModelMenu(false);
    };
    const onKey = (e) => e.key === "Escape" && setShowModelMenu(false);
    document.addEventListener("mousedown", onDocDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [showModelMenu]);

  const items = [
    { to: "/home", label: HEADER_LABELS.home, key: "home" },
    { to: "/user-management", label: HEADER_LABELS.user, key: "user" },
    { to: "/cycle-management", label: HEADER_LABELS.forecast, key: "forecast" },
    { to: "/model-management", label: HEADER_LABELS.model, key: "model" },
    { to: "/knowledge-hub", label: HEADER_LABELS.knowledge, key: "knowledge" },
    { to: "/report-automation", label: HEADER_LABELS.report, key: "report" },
  ];

  // helper: animate current shell before navigating
  const animateAndNav = (to) => {
    try {
      const shell = document.querySelector('.um-shell, .home-shell, .kh-page');
      if (shell) {
        shell.classList.remove('page-fx-enter');
        shell.classList.add('page-fx-exit');
      }
    } catch { }
    setTimeout(() => navigate(to), 200);
  };

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner">
          <div className="brand-row">
            <div className="brand">
              {/* Make the logo clickable and route to /home */}
              <NavLink to="/home" className="brand-link" title="Go to Home" end>
                <img src={brandLockup} alt="DSI lockup" className="brand-lockup" />
              </NavLink>
            </div>

            <div className="chrome-actions">
              {/* Avatar trigger */}
              <button
                type="button"
                ref={triggerRef}
                className="avatar avatar--icon"
                aria-haspopup="menu"
                aria-expanded={showMenu}
                onClick={(e) => {
                  e.stopPropagation();
                  setShowMenu((v) => !v);
                }}
              >
                {profilePicUrl ? (
                  <img src={profilePicUrl} alt={userName} />
                ) : (
                  <div className="avatar-fallback">
                    {initials || userName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || 'U'}
                  </div>
                )}
              </button>
            </div>
          </div>

          <nav className="site-tabs" aria-label="Main sections">
            {items.map((it) => {
              const disabled = isTabDisabled(it.key);

              // Handle regular navigation items
              if (it.key !== "report" && it.key !== "model") {
                return (
                  <button
                    key={it.key}
                    type="button"
                    className={`site-tab ${(active === it.key || location.pathname === it.to) ? "is-active" : ""}${disabled ? " site-tab--disabled" : ""}`}
                    title={disabled ? "Access restricted" : it.label}
                    disabled={disabled}
                    onClick={(e) => {
                      e.preventDefault();
                      if (disabled) return;
                      if (location.pathname === it.to) return; // no animation if already there
                      animateAndNav(it.to);
                    }}
                  >
                    {it.label}
                  </button>
                );
              }

              // Handle Model Management – simple nav button (no dropdown)
              if (it.key === "model") {
                return (
                  <button
                    key={it.key}
                    type="button"
                    className={`site-tab ${active === it.key || location.pathname === it.to ? "is-active" : ""}${disabled ? " site-tab--disabled" : ""}`}
                    title={disabled ? "Access restricted" : it.label}
                    disabled={disabled}
                    onClick={(e) => {
                      e.preventDefault();
                      if (disabled) return;
                      if (location.pathname === it.to) return;
                      animateAndNav(it.to);
                    }}
                  >
                    {it.label}
                  </button>
                );
              }

              // Handle Insights (Reporting) dropdown
              return (
                <button
                  key={it.key}
                  type="button"
                  ref={disabled ? undefined : reportTriggerRef}
                  className={`site-tab ${(showReportMenu || isReportingActive) ? "is-active" : ""}${disabled ? " site-tab--disabled" : ""}`}
                  aria-haspopup="menu"
                  aria-expanded={showReportMenu}
                  title={disabled ? "Access restricted" : it.label}
                  disabled={disabled}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (disabled) return;
                    setShowReportMenu((v) => !v);
                  }}
                >
                  {it.label}
                  <ChevronDown size={16} className="tab-caret" aria-hidden="true" />
                </button>
              );
            })}
          </nav>
        </div>
        <div className="nav-shadow" />

        {showMenu &&
          createPortal(
            <div
              className="menu-card"
              ref={menuCardRef}
              role="menu"
              aria-label="Profile menu"
              style={{ position: "fixed", top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            >
              <button
                className="menu-item"
                role="menuitem"
                onClick={() => {
                  setShowMenu(false);
                  animateAndNav("/edit-profile");
                }}
              >
                <span className="menu-icon"><UserCog /></span>
                Edit Profile
              </button>

              <button
                className="menu-item"
                role="menuitem"
                onClick={() => {
                  setShowMenu(false);
                  animateAndNav("/contact-support");
                }}
              >
                <span className="menu-icon"><HelpCircle /></span>
                Contact Support
              </button>

              <div className="menu-sep" />

              <button className="menu-item" role="menuitem" onClick={handleLogout} disabled={loggingOut}>
                <span className="menu-icon"><LogOut /></span>
                Logout
              </button>
            </div>,
            document.body
          )}

        {showReportMenu &&
          createPortal(
            <div className="popup-layer" role="presentation">
              <button className="popup-backdrop" aria-label="Close menu" onClick={() => setShowReportMenu(false)} />
              <div
                className="popup-menu header-report-menu"
                ref={reportMenuRef}
                role="menu"
                aria-label="Insights"
                style={{ top: `${reportPos.top}px`, left: `${reportPos.left}px`, width: `${reportPos.width}px` }}
              >
                <button
                  className={`popup-option${!canPBI ? ' popup-option--disabled' : ''}`}
                  role="menuitem"
                  disabled={!canPBI}
                  title={!canPBI ? 'Access restricted' : 'Power BI Storyboards'}
                  onClick={() => {
                    if (!canPBI) return;
                    setShowReportMenu(false);
                    animateAndNav("/powerbi-storyboards");
                  }}
                >
                  Power BI Storyboards
                </button>

                {/** Custom Excel Reports temporarily disabled */}
                {/**
              <button
                className="popup-option"
                role="menuitem"
                onClick={() => {
                  setShowReportMenu(false);
                  navigate("/report-automation");
                }}
              >
                Custom Excel Reports
              </button>
              */}

                <button
                  className={`popup-option${!canPPT ? ' popup-option--disabled' : ''}`}
                  role="menuitem"
                  disabled={!canPPT}
                  title={!canPPT ? 'Access restricted' : 'PowerPoint Storyboards'}
                  onClick={() => {
                    if (!canPPT) return;
                    setShowReportMenu(false);
                    animateAndNav("/report-automation?ppt=1");
                  }}
                >
                  PowerPoint Storyboards
                </button>
              </div>
            </div>,
            document.body
          )}

      </header>
      {loggingOut && createPortal(
        <div className="loading-cover" role="alert" aria-live="assertive">
          <div className="loading-card">
            <span className="spinner" aria-hidden="true" />
            <span>Logging out…</span>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
