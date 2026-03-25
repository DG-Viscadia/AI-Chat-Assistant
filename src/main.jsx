// main.jsx
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import store, { persistor } from "./store";
import AppRoutes from "./routes/AppRoutes"; // Import AppRoutes

import "./styles/tailwind.css";  // Your Tailwind CSS
import "./api/amplifyConfig";  // Your Amplify configuration
import { refreshAllHomeCaches, pruneUnusedLocalStorage } from "./lib/localstorage/localStorageService";

ReactDOM.createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <PersistGate loading={null} persistor={persistor}>
      <BrowserRouter>
        <AppRoutes />  {/* Your routes handling */}
      </BrowserRouter>
    </PersistGate>
  </Provider>
);

// On app bootstrap (including hard reload), prune unused legacy keys
// and refresh all Home caches irrespective of current route.
try {
  pruneUnusedLocalStorage();
  // Optionally pass minimal context if available; using empty for neutrality
  refreshAllHomeCaches({});
} catch { }