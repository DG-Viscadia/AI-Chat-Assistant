import { createSlice } from "@reduxjs/toolkit";

const authSlice = createSlice({
    name: "auth",
    initialState: {
        isAuthenticated: false, // Optimistic auth flag
        userAttributes: {},
        loadingAttributes: false,
        attributesError: null,
        // Optimization / sync flags
        needsAttributesRefresh: false, // set true when another page mutates current user
        lastAttributesFetch: 0, // ms epoch of last successful fetch
        attributesStaleAfterMs: 5 * 60 * 1000, // TTL window (5 minutes)
        // Profile picture cache (current user)
        profilePicUrl: null,
        profilePicLastFetch: 0,
        profilePicTTL: 30 * 60 * 1000, // 30 minutes cache
        // Multi-user profile pictures cache (keyed by user sub)
        profilePicsByUserId: {}, // { [sub]: { url, lastFetch } }
        profilePicsByUserIdTTL: 30 * 60 * 1000, // 30 minutes cache
    },
    reducers: {
        setAuthenticated(state, action) {
            state.isAuthenticated = !!action.payload;
        },
        startLoadingAttributes(state) {
            state.loadingAttributes = true;
            state.attributesError = null;
        },
        setUserAttributes(state, action) {
            state.userAttributes = action.payload || {};
            state.loadingAttributes = false;
            state.needsAttributesRefresh = false; // consumed
            state.lastAttributesFetch = Date.now();
        },
        setAttributesError(state, action) {
            state.attributesError = action.payload;
            state.loadingAttributes = false;
        },
        clearUserAttributes(state) {
            state.userAttributes = {};
            state.loadingAttributes = false;
            state.attributesError = null;
        },
        markAttributesRefreshNeeded(state) {
            state.needsAttributesRefresh = true;
        },
        setAttributesTTL(state, action) {
            const ms = action.payload;
            if (typeof ms === 'number' && ms > 0) state.attributesStaleAfterMs = ms;
        },
        setProfilePicUrl(state, action) {
            state.profilePicUrl = action.payload;
            state.profilePicLastFetch = Date.now();
        },
        clearProfilePicUrl(state) {
            state.profilePicUrl = null;
            state.profilePicLastFetch = 0;
        },
        setUserProfilePic(state, action) {
            const { userId, url } = action.payload;
            if (!state.profilePicsByUserId) state.profilePicsByUserId = {};
            state.profilePicsByUserId[userId] = {
                url,
                lastFetch: Date.now()
            };
        },
        clearUserProfilePic(state, action) {
            const userId = action.payload;
            if (state.profilePicsByUserId && state.profilePicsByUserId[userId]) {
                delete state.profilePicsByUserId[userId];
            }
        },
        clearAllUserProfilePics(state) {
            state.profilePicsByUserId = {};
        }
    },
});

export const {
    setAuthenticated,
    startLoadingAttributes,
    setUserAttributes,
    setAttributesError,
    clearUserAttributes,
    markAttributesRefreshNeeded,
    setAttributesTTL,
    setProfilePicUrl,
    clearProfilePicUrl,
    setUserProfilePic,
    clearUserProfilePic,
    clearAllUserProfilePics,
} = authSlice.actions;

export default authSlice.reducer;
