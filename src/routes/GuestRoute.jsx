import React, { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { getCurrentUser } from "aws-amplify/auth";

export default function GuestRoute({ children }) {
  const [loggedIn, setLoggedIn] = useState(undefined);
  useEffect(() => {
    (async () => {
      try {
        await getCurrentUser();
        setLoggedIn(true);
      } catch {
        setLoggedIn(false);
      }
    })();
  }, []);
  if (loggedIn === undefined) return null;
  return loggedIn ? <Navigate to="/home" replace /> : children;
}
