import { configureStore } from "@reduxjs/toolkit";
import { persistStore, persistReducer } from "redux-persist";
import storage from "redux-persist/lib/storage"; // defaults to localStorage for web
import usersReducer from "./users.store";
import khReducer from "./knowledgeHubSlice";
import authReducer from "./authSlice";
import currentUserAccessReducer from "./currentUserAccessSlice";

// Persist configuration for auth slice
const authPersistConfig = {
  key: "auth",
  storage,
  // Only persist these fields from auth slice
  whitelist: [
    "userAttributes",
    "profilePicUrl",
    "profilePicLastFetch",
    "profilePicsByUserId",
    "lastAttributesFetch",
  ],
};

// Persist configuration for knowledge hub slice
const khPersistConfig = {
  key: "kh",
  storage,
  // Persist filter properties so they survive hard refreshes
  whitelist: [
    "cyclesDraft",
    "assetDraft",
    "indDraft",
    "selectedCycles",
    "assetSelected",
    "indSelected",
    "filteredScenarios",
    "statusSelected",
    "view",
    "leftCollapsed",
    "timelineType",
    "selectedYear",
    "timelineLeftWidth",
    "detailedLeftWidth",
    "selScenarioId",
    "cmpScenarioId",
    "cmpCycle"
  ]
};

// Create persisted reducers
const persistedAuthReducer = persistReducer(authPersistConfig, authReducer);
const persistedKhReducer = persistReducer(khPersistConfig, khReducer);

// Configure store with persistence
export const store = configureStore({
  reducer: {
    users: usersReducer,
    kh: persistedKhReducer,
    auth: persistedAuthReducer,
    currentUserAccess: currentUserAccessReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        // Ignore these action types from redux-persist
        ignoredActions: ["persist/PERSIST", "persist/REHYDRATE"],
      },
    }),
});

// Create persistor
export const persistor = persistStore(store);

export default store;
