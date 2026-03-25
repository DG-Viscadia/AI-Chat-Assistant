// src/routes/FeatureGatedRoute.jsx
/**
 * Route-level guard that checks the current user's feature access.
 * If the user lacks the required feature(s), redirects to /home.
 *
 * Props:
 *  - requiredFeatures: number[] — API feature keys needed
 *  - anyOf: boolean (default false) — true = need ANY; false = need ALL
 *  - adminOnly: boolean (default false) — true = only Admin users allowed
 *  - children: ReactNode
 *
 * Graceful degradation: if the access slice hasn't loaded yet,
 * the route renders nothing (blocks until bootstrap loads access data).
 */
import React from "react";
import { Navigate } from "react-router-dom";
import { useGlobalFeatureAccess } from "../hooks/useGlobalFeatureAccess";

export default function FeatureGatedRoute({
  requiredFeatures = [],
  anyOf = false,
  adminOnly = false,
  children,
}) {
  const { isAdmin, loaded, featuresByKey } = useGlobalFeatureAccess();




  // Not loaded yet — BLOCK rendering until access data arrives.
  // FeatureAccessBootstrap (in ProtectedRoute) is fetching the data.
  if (!loaded) {

    return null; // renders nothing while bootstrap fetches access data
  }

  // Admin-only route: only admins can access
  if (adminOnly) {
    if (isAdmin) {

      return children;
    }

    return <Navigate to="/home" replace />;
  }

  // Admins always pass
  if (isAdmin) {

    return children;
  }

  // No feature requirements specified — allow through
  if (!requiredFeatures || requiredFeatures.length === 0) return children;

  const hasAccess = anyOf
    ? requiredFeatures.some((k) => !!featuresByKey[String(k)])
    : requiredFeatures.every((k) => !!featuresByKey[String(k)]);



  if (!hasAccess) {
    return <Navigate to="/home" replace />;
  }

  return children;
}
