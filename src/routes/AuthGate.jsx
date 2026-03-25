import React, { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { currentUser } from "../api/auth";

export default function AuthGate() {
  const [loggedIn, setLoggedIn] = useState(undefined);
  useEffect(() => {
    (async () => {
      const user = await currentUser();
      setLoggedIn(!!user);
    })();
  }, []);
  if (loggedIn === undefined) return null;
  return loggedIn ? <Navigate to="/home" replace /> : <Navigate to="/login" replace />;
}
