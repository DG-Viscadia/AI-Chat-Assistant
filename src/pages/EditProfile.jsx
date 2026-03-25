import React, { useRef, useState, useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { store as appStore } from "../store";
import { fetchUsers } from "../store/users.store";
import { setUserAttributes } from "../store/authSlice";
import { getAccessToken, currentUser, setCognitoUserAttributes, getUserAttributes } from "../api/auth";
import { fetchAndCacheSubmissionTracking, fetchAndCacheUsers, fetchAndCacheUserAccess } from "../services/homeCacheService";
import LoadingOverlay from "../components/LoadingOverlay";

import LoggedInParent from "../components/LoggedInParent";
import Avatar from "../components/Avatar";
import ProfileUpload from "../components/ProfileUpload";
import "../styles/UserManagement.css";   // reuses advselect + popup styles
import "../styles/EditProfile.css";

/* Track anchor rect while popup is open (same pattern as UserManagement) */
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

/* Popup placement (mirrors logic from UserManagement) */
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

export default function EditProfile() {
  const navigate = useNavigate();

  // Pull user attributes from global Redux
  const attrs = useSelector((s) => s.auth?.userAttributes || {});
  const org = attrs["custom:organization"] || attrs.organization || "";
  const title = attrs["custom:title"] || attrs.title || "";
  const bu = attrs["custom:business_unit"] || attrs.business_unit || "";
  const email = attrs.email || "";
  const derivedName =
    attrs.name || [attrs.given_name, attrs.family_name].filter(Boolean).join(" ");

  // Quick facts (read-only chips)
  // Now derived from Redux attributes above

  // Form state
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [orgName, setOrgName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [city, setCity] = useState("");
  const [stateName, setStateName] = useState("");
  const [zip, setZip] = useState("");
  const [country, setCountry] = useState("");

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [attrsLoading, setAttrsLoading] = useState(false);

  // Success modal (same pattern as NewPassword)
  const [showSuccess, setShowSuccess] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    if (showSuccess) html.classList.add("modal-open");
    else html.classList.remove("modal-open");
    return () => html.classList.remove("modal-open");
  }, [showSuccess]);

  // Initialize form fields from Redux attributes when available
  useEffect(() => {
    if (!fullName && derivedName) setFullName(derivedName);
    if (!phone && (attrs.phone_number || attrs["phone_number"])) {
      setPhone(attrs.phone_number || attrs["phone_number"] || "");
    }
    if (!orgName && (attrs["custom:organization"] || attrs.organization)) {
      setOrgName(attrs["custom:organization"] || attrs.organization || "");
    }
    if (!jobTitle && (attrs["custom:title"] || attrs.title)) {
      setJobTitle(attrs["custom:title"] || attrs.title || "");
    }
    if (!city && (attrs["custom:city"] || attrs.city)) {
      setCity(attrs["custom:city"] || attrs.city || "");
    }
    if (!stateName && (attrs["custom:state"] || attrs.state)) {
      setStateName(attrs["custom:state"] || attrs.state || "");
    }
    if (!zip && (attrs["custom:zip_code"] || attrs.zip_code)) {
      setZip(attrs["custom:zip_code"] || attrs.zip_code || "");
    }
    if (!country && (attrs["custom:geography"] || attrs.geography)) {
      setCountry(attrs["custom:geography"] || attrs.geography || "");
    }
  }, [derivedName, attrs]);

  // Rehydrate attributes on hard refresh if empty
  useEffect(() => {
    const rehydrate = async () => {
      const current = appStore.getState()?.auth?.userAttributes || {};
      if (current && Object.keys(current).length > 0) return;
      setAttrsLoading(true);
      try {
        const token = await getAccessToken();
        if (!token) return;
        const USERS_ENDPOINT = import.meta?.env?.VITE_USERS_ENDPOINT ||
          "https://fofrwnzuv3.execute-api.us-east-1.amazonaws.com/default";
        const fetchResult = await appStore.dispatch(fetchUsers(USERS_ENDPOINT, token));
        const userSession = await currentUser();
        const userList = fetchResult?.raw || [];
        const foundUser = userList.find((u) => u.Username === userSession?.username);
        if (foundUser && foundUser.Attributes) {
          const attributes = {};
          foundUser.Attributes.forEach((a) => {
            if (a.Name) attributes[a.Name] = a.Value;
          });
          appStore.dispatch(setUserAttributes(attributes));
        }
      } catch (e) {
        console.warn("EditProfile: attribute rehydration failed", e);
      } finally {
        setAttrsLoading(false);
      }
    };
    rehydrate();
  }, []);

  // Avatar upload preview
  const fileRef = useRef(null);
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarURL, setAvatarURL] = useState(null);

  // Ref for ProfileUpload component
  const profileUploadRef = useRef(null);

  useEffect(() => {
    if (!avatarFile) return;
    const url = URL.createObjectURL(avatarFile);
    setAvatarURL(url);
    return () => URL.revokeObjectURL(url);
  }, [avatarFile]);

  const onPickAvatar = () => fileRef.current?.click();
  const onAvatarChange = (e) => {
    const f = e.target.files?.[0];
    if (f) setAvatarFile(f);
  };

  const onCancel = () => {
    // Navigate straight to Home (no reset needed)
    navigate("/");
  };

  const onSave = async () => {
    setSaving(true);
    try {
      setErrorMsg("");

      // First, upload profile picture if there's a new one
      if (profileUploadRef.current) {
        const uploadResult = await profileUploadRef.current.uploadProfilePicture();
        if (!uploadResult.success) {
          throw new Error(uploadResult.error || "Profile picture upload failed");
        }
      }

      const normalizePhone = (raw) => {
        const s = String(raw || "").trim();
        if (!s) return "";
        // Remove spaces, dashes, parentheses
        const digits = s.replace(/[^0-9+]/g, "");
        // Ensure starts with '+' and has at least country code + subscriber number
        if (digits.startsWith("+")) return digits;
        // If it looks like a 10-digit US number, prepend +1
        if (/^\d{10}$/.test(digits)) return "+1" + digits;
        // If it already has country code (11-15 digits), prepend '+'
        if (/^\d{11,15}$/.test(digits)) return "+" + digits;
        return ""; // invalid; skip sending to Cognito
      };
      const phoneNormalized = normalizePhone(phone);
      // Build attributes payload for Cognito
      const basePayload = {
        name: fullName || "",
        email: email || "", // usually read-only; included for completeness
        "custom:city": city || "",
        "custom:state": stateName || "",
        "custom:zip_code": zip || "",
        "custom:geography": country || "",
        "custom:country": country || "",
        "custom:organization": orgName || org || "",
        "custom:title": jobTitle || title || "",
        "custom:business_unit": bu || "",
      };
      const payload = { ...basePayload };
      // Only include phone_number if valid E.164; otherwise omit to avoid 400
      if (phoneNormalized) payload.phone_number = phoneNormalized; else if (!phone) {/* omit */ }

      console.log("EditProfile: Updating Cognito user attributes payload:", payload);

      const { success, error } = await setCognitoUserAttributes(payload);
      if (!success) throw new Error(error || "Failed to update user attributes");

      // Optimistically refresh Redux with saved values
      appStore.dispatch(setUserAttributes({ ...(appStore.getState()?.auth?.userAttributes || {}), ...payload }));

      // Refresh home page cache data for submission tracking
      try {
        const token = await getAccessToken();
        const attrs = await getUserAttributes();
        const email = attrs?.email;

        if (token && email) {
          // Refresh all caches in parallel for better performance
          await Promise.allSettled([
            // Home page cache: submission tracking and cycles
            fetchAndCacheSubmissionTracking(token, email),

            // User Management cache: users list (includes your updated profile)
            fetchAndCacheUsers(token),

            // User Management cache: user access/features
            fetchAndCacheUserAccess(token),
          ]);

          console.log('[EditProfile] Successfully refreshed all caches');
        }
      } catch (cacheError) {
        // Non-critical error - don't block success message
        console.error('[EditProfile] Failed to refresh home cache:', cacheError);
      }

      setShowSuccess(true);
    } catch (e) {
      setErrorMsg(e?.message || "Update failed");
      console.error("EditProfile: Save failed:", e);
    } finally {
      setSaving(false);
    }
  };

  /* Country dropdown (advanced select like Business Unit in UM) */
  const countries = [
    "India", "United States", "Japan", "United Kingdom", "Germany", "France", "Singapore"
  ];
  const countryBtnRef = useRef(null);
  const [countryOpen, setCountryOpen] = useState(false);
  const countryRect = useAnchorRect(countryOpen, countryBtnRef);
  const countryPos = placePopup(countryRect, countries.length);

  // Organization dropdown (same options as UserManagement)
  const orgBtnRef = useRef(null);
  const [orgOpen, setOrgOpen] = useState(false);
  const orgOptions = ["Viscadia", "Daiichi Sankyo"];
  const orgRect = useAnchorRect(orgOpen, orgBtnRef);
  const orgPos = placePopup(orgRect, Math.max(1, orgOptions.length));

  return (
    <LoggedInParent>
      {/* Success modal (global .modal-backdrop / .modal-card styles from Login.css) */}
      {showSuccess && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ep-success-title"
        >
          <div className="modal-card">
            <h3 id="ep-success-title">Profile updated</h3>
            <p>Your changes have been saved successfully.</p>
            <div className="modal-actions one">
              <button
                type="button"
                className="btn-primary"
                onClick={() => navigate("/")}
              >
                Back to Home
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowSuccess(false)}
              >
                Continue on this page
              </button>
            </div>
          </div>
        </div>
      )}

      {!attrsLoading && (
        <div className="profile-shell fill-app-viewport" aria-busy={attrsLoading} aria-hidden={attrsLoading}>
          <div className="ep-card">
            {/* centered title with double gradient */}
            <div className="ep-title" role="heading" aria-level={1}>Edit Profile</div>

            {/* avatar centered, chips on the next line centered */}
            <div className="ep-top">
              <div className="ep-avatar-box">
                <ProfileUpload ref={profileUploadRef} />
              </div>

              <div className="ep-facts ep-facts--center">
                <span className="ep-chip"><strong>Organization</strong> {org}</span>
                <span className="ep-chip"><strong>Title</strong> {title}</span>
                <span className="ep-chip"><strong>Business Function</strong> {bu}</span>
              </div>
            </div>

            <form
              className="ep-form"
              onSubmit={(e) => { e.preventDefault(); onSave(); }}
            >
              {errorMsg && (
                <div className="hint error" role="alert">{errorMsg}</div>
              )}
              <div className="ep-row">
                <label className="ep-label">Full Name</label>
                <input
                  className="um-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                />
              </div>

              <div className="ep-row">
                <label className="ep-label">Email</label>
                <div className="ep-control ep-control--withcheck">
                  <input className="um-input is-readonly" value={email} readOnly />
                  <span className="ep-ok" aria-hidden="true">✓</span>
                </div>
              </div>

              <div className="ep-row">
                <label className="ep-label">Phone</label>
                <input
                  className="um-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g., +1 555-555-1234"
                />
              </div>

              <div className="ep-grid">
                <div className="ep-col">
                  <label className="ep-label">Organization</label>
                  <div className="um-advselect">
                    <button
                      type="button"
                      ref={orgBtnRef}
                      className={`um-advselect__head ${!orgName ? "is-placeholder" : ""}`}
                      onClick={() => setOrgOpen(v => !v)}
                    >
                      <span>{orgName || "Organization"}</span>
                      <ChevronDown size={16} />
                    </button>
                  </div>
                </div>
                <div className="ep-col">
                  <label className="ep-label">Title</label>
                  <input
                    className="um-input"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Title"
                  />
                </div>
              </div>

              <div className="ep-grid">
                <div className="ep-col">
                  <label className="ep-label">City</label>
                  <input
                    className="um-input"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                  />
                </div>
                <div className="ep-col">
                  <label className="ep-label">State</label>
                  <input
                    className="um-input"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    placeholder="State"
                  />
                </div>
              </div>

              <div className="ep-grid">
                <div className="ep-col">
                  <label className="ep-label">ZIP Code</label>
                  <input
                    className="um-input"
                    value={zip}
                    onChange={(e) => setZip(e.target.value)}
                    placeholder="ZIP / Postal"
                  />
                </div>

                {/* Geography — advanced select head to match UM */}
                <div className="ep-col">
                  <label className="ep-label">Geography</label>
                  <div className="um-advselect">
                    <button
                      type="button"
                      ref={countryBtnRef}
                      className={`um-advselect__head ${!country ? "is-placeholder" : ""}`}
                      onClick={() => setCountryOpen(v => !v)}
                    >
                      <span>{country || "Geography"}</span>
                      <ChevronDown size={16} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="ep-actions">
                <button type="button" className="ep-btn ep-btn--ghost" onClick={onCancel}>
                  Cancel
                </button>
                <button type="submit" className="ep-btn ep-btn--primary" disabled={saving}>
                  {saving ? "Saving…" : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {attrsLoading && createPortal(<LoadingOverlay message="Loading profile..." />, document.body)}

      {/* Geography popup (portal) */}
      {countryOpen && countryRect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setCountryOpen(false)} />
          <div
            className="popup-menu"
            style={{ top: countryPos.top, left: countryPos.left, width: countryPos.width, maxHeight: countryPos.maxH }}
          >
            {countries.map((c) => (
              <button
                key={c}
                className="popup-option"
                aria-selected={country === c}
                onClick={() => { setCountry(c); setCountryOpen(false); }}
              >
                {c}
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}

      {/* Organization popup (portal) */}
      {orgOpen && orgRect && createPortal(
        <div className="popup-layer">
          <button className="popup-backdrop" aria-label="Close" onClick={() => setOrgOpen(false)} />
          <div
            className="popup-menu"
            style={{ top: orgPos.top, left: orgPos.left, width: orgPos.width, maxHeight: orgPos.maxH }}
          >
            {orgOptions.map((opt) => (
              <button
                key={opt}
                className="popup-option"
                aria-selected={orgName === opt}
                onClick={() => { setOrgName(prev => (prev === opt ? "" : opt)); setOrgOpen(false); }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}
    </LoggedInParent>
  );
}
