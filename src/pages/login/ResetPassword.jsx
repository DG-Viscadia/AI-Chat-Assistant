// ResetPassword.jsx
// Purpose: Initiates the password reset flow by requesting an OTP
// through centralized API in `src/api/authReset.js`. Keeps UI here,
// defers Cognito logic to the API module. On success, navigates to
// `NewPassword` for OTP + new password confirmation.
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "../../styles/Login.css";
import LandingParent from "../../components/LandingParent";
// Centralized API call: `startForgotPassword(email)` sends OTP via Amplify.
import { startForgotPassword } from "../../api/authReset"; // real API

const ResetPassword = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);

  // Submit: validate email, call centralized API to start reset,
  // store email for next step, navigate to NewPassword.
  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true); setError(null); setMsg(null);

    const addr = email.trim();
    if (!addr) { setError("Please enter your email address."); setLoading(false); return; }

    try {
      await startForgotPassword(addr);          // send OTP via API layer
      sessionStorage.setItem("fp_email", addr); // pass email to next step
      setMsg("If an account exists, an OTP has been sent to your registered email.");
      navigate("/new-password", { state: { email: addr } });
    } catch (err) {
      // Surface a friendly message; detailed mapping can live in API layer
      setError(err?.message || "Failed to send OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <LandingParent>
      {/* Loading overlay same as Login screen */}
      {loading && (
        <div className="loading-cover" role="alert" aria-live="assertive">
          <div className="loading-card">
            <span className="spinner" aria-hidden="true" />
            <span>Sending OTP…</span>
          </div>
        </div>
      )}

      <form className="auth-form" onSubmit={handleSubmit} aria-busy={loading}>
        <p className="form-heading">Reset your password</p>

        <input
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={loading}
        />

        {/* Two-button row like NewPassword */}
        <div className="form-actions two">
          <button
            type="submit"
            className={`btn-primary ${loading ? "is-loading" : ""}`}
            disabled={loading}
            aria-live="polite"
          >
            {loading ? "Sending OTP…" : "Submit"}
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => navigate("/login")}
            disabled={loading}
          >
            Cancel
          </button>
        </div>

        {msg && <p className="hint success">{msg}</p>}
        {error && <p className="hint error">{error}</p>}
      </form>
    </LandingParent>
  );
};

export default ResetPassword;
