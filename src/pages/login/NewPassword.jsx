// NewPassword.jsx
// Purpose: Completes the reset flow. Accepts OTP + new password and
// confirms reset via centralized API functions in `src/api/authReset.js`.
// UI/UX logic (popover placement, validation) stays here; Cognito calls
// are delegated to the API module.
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";

import LandingParent from "../../components/LandingParent";
import PasswordInput from "../../components/PasswordInput";
// Centralized API calls from `src/api/authReset.js`:
// - `startForgotPassword(email)` to resend OTP
// - `completeForgotPassword(email, code, newPassword)` to finish reset
import { completeForgotPassword, startForgotPassword } from "../../api/authReset";

const OTP_LEN = 6;
const SPECIAL_RE = /[!@#$%^&*()[\]{}\-_=+\\|;:'",.<>\/?`~]/;

const NewPassword = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState(Array(OTP_LEN).fill(""));
  const otpRefs = useRef([...Array(OTP_LEN)].map(() => React.createRef()));

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  const [showReq, setShowReq] = useState(false);
  const [reqDismissed, setReqDismissed] = useState(false);

  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [msg, setMsg] = useState(null);
  const [otpMsg, setOtpMsg] = useState(null);
  const [error, setError] = useState(null);

  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    const html = document.documentElement;  // <html>
    if (showSuccess) html.classList.add("modal-open");
    else             html.classList.remove("modal-open");
    return () => html.classList.remove("modal-open");
  }, [showSuccess]);

  // ---- Refs for placement ----
  const otpGridRef = useRef(null);
  const anchorRef = useRef(null);    // wraps the toggle + icon
  const iconRef = useRef(null);      // the little "i"
  const popoverRef = useRef(null);

  // Inline styles + mode class
  const [popoverStyle, setPopoverStyle] = useState({});
  const [popoverMode, setPopoverMode] = useState("right-pinned"); // or "beside-otp"

  // -------- Email bootstrap --------
  useEffect(() => {
    const fromState = location.state?.email;
    const fromSession = sessionStorage.getItem("fp_email");
    const e = (fromState || fromSession || "").trim();
    if (!e) navigate("/reset-password");
    else setEmail(e);
  }, [location, navigate]);

  // -------- OTP handlers --------
  const handleOtpChange = (i, val) => {
    const ch = val.replace(/\D/g, "").slice(0, 1);
    const next = [...otp];
    next[i] = ch;
    setOtp(next);
    if (ch && i < OTP_LEN - 1) otpRefs.current[i + 1].current?.focus();
  };
  const handleOtpKeyDown = (i, e) => {
    if (e.key === "Backspace" && otp[i] === "" && i > 0)
      otpRefs.current[i - 1].current?.focus();
    if (e.key === "ArrowLeft" && i > 0)
      otpRefs.current[i - 1].current?.focus();
    if (e.key === "ArrowRight" && i < OTP_LEN - 1)
      otpRefs.current[i + 1].current?.focus();
  };

  // -------- Resend OTP --------
  // Resend OTP using centralized API; keep UI state handling local.
  const handleResend = async () => {
    if (!email) return;
    setResending(true);
    setError(null);
    setMsg(null);
    setOtpMsg(null);
    try {
      await startForgotPassword(email);
      setOtpMsg("OTP resent to your registered email.");
    } catch {
      setError("Could not resend OTP. Try again later.");
    } finally {
      setResending(false);
    }
  };

  // -------- Password checks --------
  const hasLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = SPECIAL_RE.test(password);
  const hasNoSpace = !/\s/.test(password);

  const firstValid =
    hasLength && hasUpper && hasLower && hasNumber && hasSpecial && hasNoSpace;
  const confirmValid = firstValid && confirm.length > 0 && confirm === password;

  // Auto show/hide requirements while typing (unless hard-dismissed)
  useEffect(() => {
    if (password.length === 0) {
      setShowReq(false);
      setReqDismissed(false);
    } else if (!reqDismissed) {
      setShowReq(true);
    }
  }, [password, reqDismissed]);

  const toggleRequirements = () => {
    if (showReq) {
      setShowReq(false);
      setReqDismissed(true); // hard hide
    } else {
      setShowReq(true);
      setReqDismissed(false);
    }
  };

  // -------- Popover placement (and arrow) --------
  const cssPx = (name, fallback) => {
    const raw = getComputedStyle(document.documentElement)
      .getPropertyValue(name)
      .trim();
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : fallback;
  };
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  const placePopover = useCallback(() => {
    if (!showReq) return;

    const pop = popoverRef.current;
    const otpEl = otpGridRef.current;
    const anchor = anchorRef.current;
    const icon = iconRef.current;
    if (!pop || !otpEl || !anchor) return;

    // margins from CSS variables
    const marginL = cssPx("--req-popover-margin-left", 12); // space from OTP right edge
    const marginR = cssPx("--req-popover-margin-right", 12); // space from page right

    const gapY = 10; // vertical gap above the label row
    const vw = window.innerWidth;

    // Measurements
    const popW = pop.offsetWidth;
    const popH = pop.offsetHeight;
    const otpRect = otpEl.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();

    // Prefer placing BESIDE the OTP (to its right)
    const desiredLeft = Math.round(otpRect.right + marginL);
    const fitsBeside = desiredLeft + popW + marginR <= vw;

    // Top: sit above the "New password" row
    let top = Math.round(anchorRect.top - popH - gapY);
    top = Math.max(8, top);

    if (fitsBeside) {
      // Beside OTP → no arrow
      setPopoverMode("beside-otp");
      setPopoverStyle({
        position: "fixed",
        left: `${desiredLeft}px`,
        right: "auto",
        top: `${top}px`,
        ["--arrow-x"]: `0px`,
      });
    } else {
      // Over OTP (pinned to right) → arrow should point to the "i" icon center
      const iconRect = (icon || anchor).getBoundingClientRect();
      const popLeft = vw - marginR - popW; // fixed left edge when right-pinned
      const iconCenterX = iconRect.left + iconRect.width / 2;
      const rawArrowX = iconCenterX - popLeft;
      const arrowX = Math.round(clamp(rawArrowX, 12, popW - 12)); // keep inside box

      setPopoverMode("right-pinned");
      setPopoverStyle({
        position: "fixed",
        right: `${marginR}px`,
        left: "auto",
        top: `${top}px`,
        ["--arrow-x"]: `${arrowX}px`, // consumed by CSS
      });
    }
  }, [showReq]);

  useLayoutEffect(() => {
    if (!showReq) return;
    placePopover();
    const onResize = () => placePopover();
    const onScroll = () => placePopover();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [showReq, placePopover]);

  // Close popover on outside click (soft hide)
  useEffect(() => {
    if (!showReq) return;
    const onDown = (e) => {
      const el = anchorRef.current;
      if (el && !el.contains(e.target)) setShowReq(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [showReq]);

  // -------- Submit helpers --------
  const listPasswordIssues = () => {
    const issues = [];
    if (!hasLength) issues.push("at least 8 characters");
    if (!hasUpper) issues.push("an uppercase letter (A–Z)");
    if (!hasLower) issues.push("a lowercase letter (a–z)");
    if (!hasNumber) issues.push("a number (0–9)");
    if (!hasSpecial) issues.push("a special character (e.g., ! @ # $ % ^ & *)");
    if (!hasNoSpace) issues.push("no spaces");
    if (!issues.length) return "";
    if (issues.length === 1) return issues[0];
    return issues.slice(0, -1).join(", ") + ", and " + issues.slice(-1);
  };

  const mapResetError = (err) => {
    const code = err?.code || err?.name || "";
    switch (code) {
      case "CodeMismatchException":
        return "The verification code is incorrect. Please re-enter the 6-digit code.";
      case "ExpiredCodeException":
        return "The verification code has expired. Please request a new code.";
      case "InvalidPasswordException":
        return "Your new password does not meet the requirements. Please update it and try again.";
      case "LimitExceededException":
      case "TooManyRequestsException":
        return "Too many attempts. Please wait a moment and try again.";
      case "UserNotFoundException":
        return "We couldn’t find an account for this email address.";
      case "NotAuthorizedException":
        return "We couldn’t complete the request. Please verify the details and try again.";
      default:
        return "We couldn’t reset your password at the moment. Please try again in a little while.";
    }
  };

  // Submit: validate fields, then call centralized API to complete reset.
  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMsg(null);

    const otpCode = otp.join("").trim();
    if (!password.trim()) {
      setError("Please enter a new password.");
      setSubmitting(false);
      return;
    }
    if (!confirm.trim()) {
      setError("Please re-enter your new password to confirm.");
      setSubmitting(false);
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      setSubmitting(false);
      return;
    }
    if (!firstValid) {
      const issues = listPasswordIssues();
      setShowReq(true);
      setReqDismissed(false);
      setError(
        issues
          ? `Your password does not meet the requirements. It must include ${issues}.`
          : "Your password does not meet the requirements."
      );
      setSubmitting(false);
      return;
    }
    if (!/^\d{6}$/.test(otpCode)) {
      setError("Please enter the 6-digit verification code.");
      setSubmitting(false);
      return;
    }

    try {
      await completeForgotPassword(email, otpCode, password);
      sessionStorage.removeItem("fp_email");
      setShowSuccess(true);
    } catch (err) {
      setError(mapResetError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <LandingParent dimRight={showSuccess}>
        {showSuccess && (
          <div
            className="modal-backdrop"                // <-- overlay wrapper
            role="dialog"
            aria-modal="true"
            aria-labelledby="np-success-title"
          >
            <div className="modal-card">
              <h3 id="np-success-title">Password updated</h3>
              <p>Your password has been changed successfully.</p>
              <div className="modal-actions one">     {/* <-- center single button */}
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => navigate("/login")}
                >
                  Back to Login
                </button>
              </div>
            </div>
          </div>
        )}
      <div className="np-pane">
        <form className="auth-form np-form" onSubmit={onSubmit}>
          <p className="form-heading">Reset your password</p>

          {/* OTP */}
          <p className="otp-subtitle">
            Enter the code sent to <strong>{email}</strong> to reset your
            password
          </p>

          <div className="otp-grid" ref={otpGridRef}>
            {otp.map((v, i) => (
              <input
                key={i}
                ref={otpRefs.current[i]}
                className="otp-box"
                inputMode="numeric"
                maxLength={1}
                value={v}
                onChange={(e) => handleOtpChange(i, e.target.value)}
                onKeyDown={(e) => handleOtpKeyDown(i, e)}
              />
            ))}
          </div>

          <div className="otp-actions">
            <button
              type="button"
              className="text-link"
              onClick={handleResend}
              disabled={resending}
            >
              {resending ? "Resending…" : "Resend OTP"}
            </button>
            {otpMsg && <span className="otp-subtitle otp-resend error">{otpMsg}</span>}
          </div>

          <hr className="section-divider" />

          {/* Password + Requirements */}
          <div className="pw-label-row">
            <span className="field-label">New password</span>

            <span className="req-anchor" ref={anchorRef}>
              <button
                type="button"
                className="req-toggle"
                onClick={toggleRequirements}
                aria-expanded={showReq}
                aria-controls="pw-req-popover"
              >
                <span className="req-icon" ref={iconRef}>
                  i
                </span>
                Requirements
              </button>

              {showReq && (
                <div
                  id="pw-req-popover"
                  ref={popoverRef}
                  className={`req-popover ${
                    popoverMode === "beside-otp" ? "beside-otp" : "right-pinned"
                  }`}
                  role="dialog"
                  aria-label="Password requirements"
                  style={popoverStyle}
                >
                  <div className="req-title">Password Requirements</div>
                  <ul className="req-list">
                    <li
                      className={`req-item ${hasLength ? "valid" : "invalid"}`}
                    >
                      <span className="icon">{hasLength ? "✓" : "×"}</span>
                      Minimum 8 characters
                    </li>
                    <li
                      className={`req-item ${hasUpper ? "valid" : "invalid"}`}
                    >
                      <span className="icon">{hasUpper ? "✓" : "×"}</span>
                      At least 1 uppercase letter (A–Z)
                    </li>
                    <li
                      className={`req-item ${hasLower ? "valid" : "invalid"}`}
                    >
                      <span className="icon">{hasLower ? "✓" : "×"}</span>
                      At least 1 lowercase letter (a–z)
                    </li>
                    <li
                      className={`req-item ${hasNumber ? "valid" : "invalid"}`}
                    >
                      <span className="icon">{hasNumber ? "✓" : "×"}</span>
                      At least 1 number (0–9)
                    </li>
                    <li
                      className={`req-item ${hasSpecial ? "valid" : "invalid"}`}
                    >
                      <span className="icon">{hasSpecial ? "✓" : "×"}</span>
                      At least 1 special character (e.g., ! @ # $ % ^ & *)
                    </li>
                    <li
                      className={`req-item ${hasNoSpace ? "valid" : "invalid"}`}
                    >
                      <span className="icon">{hasNoSpace ? "✓" : "×"}</span>
                      No spaces allowed
                    </li>
                  </ul>
                </div>
              )}
            </span>
          </div>

          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter new password"
            showEye
            showValidation
            isValid={firstValid}
          />
          <PasswordInput
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Re-enter new password"
            showEye
            showValidation
            isValid={confirmValid}
          />

          {msg && <p className="hint success">{msg}</p>}
          {error && <p className="hint error">{error}</p>}

          <div className="form-actions two">
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => navigate("/login")}
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </LandingParent>
  );
};

export default NewPassword;
