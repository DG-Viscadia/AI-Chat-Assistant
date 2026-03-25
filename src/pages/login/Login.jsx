// Login.jsx
// Purpose: Handles user sign-in via Cognito (Amplify) using centralized
// API functions from `src/api/auth.js`. Keeps UI concerns here and defers
// all authentication logic to the API layer. On success, updates auth state
// and navigates to Home, where user attributes rehydrate.
import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useDispatch } from "react-redux";
import { fetchUsers } from "../../store/users.store";
import { setAuthenticated, markAttributesRefreshNeeded, startLoadingAttributes, clearProfilePicUrl, setUserAttributes as setReduxUserAttributes, clearUserAttributes } from "../../store/authSlice";
// Note: All auth-related calls are centralized in `src/api/auth.js`.
// `login` performs SRP sign-in via Amplify; `currentUser` fetches the
// signed-in user. `getAccessToken` obtains the JWT for protected APIs.
import { getAccessToken } from "../../api/auth";
import "../../styles/Login.css";
import PasswordInput from "../../components/PasswordInput";
import { login, currentUser, getUserAttributes } from "../../api/auth";

import LandingParent from "../../components/LandingParent";

const Login = () => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const USERS_ENDPOINT = import.meta?.env?.VITE_USERS_ENDPOINT || "https://fofrwnzuv3.execute-api.us-east-1.amazonaws.com/default";

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  // Submit handler: validates form, invokes centralized `login`,
  // then marks app as authenticated and routes to Home.
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const user = username.trim();
    const pass = password.trim();
    if (!user) return setError("Please enter your username or email.");
    if (!pass) return setError("Please enter your password.");

    try {
      setIsLoading(true);
      // Centralized API call: SRP sign-in via Amplify
      await login(user, pass);

      // Mark authenticated
      // Mark authenticated
      dispatch(setAuthenticated(true));
      dispatch(startLoadingAttributes());

      // Clear any stale profile picture and user attributes to prevent flash
      dispatch(clearProfilePicUrl());
      dispatch(clearUserAttributes());

      // Fire-and-forget fetch to allow immediate navigation
      getUserAttributes().then((attrs) => {
        if (attrs) {
          dispatch(setReduxUserAttributes(attrs));
        }
      });

      // Navigate to home immediately
      navigate("/home");
      // Signal Home to refresh attributes immediately for this new session
      dispatch(markAttributesRefreshNeeded());

      // Do not refresh Redux here; Home will rehydrate via its effects

    } catch (err) {
      setIsLoading(false);
      // Map error generically; specific Amplify codes can be handled
      // in the API module if needed.
      setError("Login failed: " + (err?.message || "Please try again."));
    }
  };

  return (
    <LandingParent>
      {/* Optional light overlay to block double-submit */}
      {isLoading && (
        <div className="loading-cover" role="alert" aria-live="assertive">
          <div className="loading-card">
            <span className="spinner" aria-hidden="true" />
            <span>Logging in…</span>
          </div>
        </div>
      )}

      <form className="login-form" onSubmit={handleSubmit} aria-busy={isLoading}>
        <p className="form-heading">Please enter your login details</p>

        <input
          type="text"
          name="username"
          placeholder="Username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          disabled={isLoading}
        />

        <PasswordInput
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          showValidation={false}
          autoComplete="current-password"
          disabled={isLoading}
        />

        <div className="form-extra">
          <Link to="/reset-password" className="forgot-link">Forgot Password?</Link>
          <label className="checkbox-label">
            <input type="checkbox" disabled={isLoading} />
            <span className="custom-checkbox" />
            Remember me
          </label>
        </div>

        {error && <p className="hint error">{error}</p>}

        <button
          type="submit"
          className={`btn-primary ${isLoading ? "is-loading" : ""}`}
          disabled={isLoading}
          aria-live="polite"
        >
          {isLoading ? "Logging in…" : "Login"}
        </button>

        <Link to="/contact-us" className="support-link">Contact Support</Link>
      </form>
    </LandingParent>
  );
};

export default Login;