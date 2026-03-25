import React, { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { getCurrentUser } from "aws-amplify/auth";
import { setAuthenticated } from "../store/authSlice";
import FeatureAccessBootstrap from "../components/FeatureAccessBootstrap";

export default function ProtectedRoute({ children }) {
  const dispatch = useDispatch();
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const [isVerified, setIsVerified] = useState(false); // Local state for async check

  useEffect(() => {
    (async () => {
      try {
        const u = await getCurrentUser();
        if (u) {
          dispatch(setAuthenticated(true));
          setIsVerified(true);
        } else {
          dispatch(setAuthenticated(false));
          setIsVerified(false);
        }
      } catch {
        dispatch(setAuthenticated(false));
        setIsVerified(false);
      }
    })();
  }, [dispatch]);

  // If optimistically authenticated, render immediately
  if (isAuthenticated) return <><FeatureAccessBootstrap />{children}</>;

  // If not yet authenticated and verification is done (and failed), redirect
  // Note: We check !isAuthenticated here because if it were true, we'd have returned above.
  // We need to wait for verification to finish before redirecting to avoid premature redirects on reload.
  // However, on initial load (refresh), isAuthenticated is false. We must wait for useEffect.
  // So we need a way to know if "loading" is done.
  // Actually, if we are here, isAuthenticated is false.

  // If we have verified and still not authenticated, then redirect.
  // We need a separate "loading" state for the initial check if not optimistic.
  // But wait, if we just logged in, isAuthenticated is true, so we returned children.
  // If we refreshed, isAuthenticated is false (Redux reset). We wait for useEffect.

  // Let's use a local loading state that starts true.
  // If isAuthenticated is true, we ignore loading and return children.

  return <ProtectedRouteInner children={children} />;
}

function ProtectedRouteInner({ children }) {
  const dispatch = useDispatch();
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const [loading, setLoading] = useState(!isAuthenticated);

  useEffect(() => {
    if (isAuthenticated) {
      setLoading(false);
      return;
    }

    (async () => {
      try {
        const u = await getCurrentUser();
        if (u) {
          dispatch(setAuthenticated(true));
        } else {
          // Not logged in
        }
      } catch {
        // Error
      } finally {
        setLoading(false);
      }
    })();
  }, [isAuthenticated, dispatch]);

  if (isAuthenticated) return <><FeatureAccessBootstrap />{children}</>;
  if (loading) return null; // Or a spinner
  return <Navigate to="/login" replace state={{ error: "not-logged-in" }} />;
}
