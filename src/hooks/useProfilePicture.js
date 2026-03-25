import { useState, useEffect, useMemo } from 'react';
import { getUrl } from 'aws-amplify/storage';
import { Hub } from 'aws-amplify/utils';
import { getUserSub } from '../api/auth';
import { store as appStore } from '../store';
import { setProfilePicUrl, clearProfilePicUrl } from '../store/authSlice';
import { getCachedProfilePic, setCachedProfilePic } from '../utils/profilePicCache';
import { fetchWithRetry } from '../api/apiService';

/**
 * Custom hook to fetch user's profile picture from S3 and user initials
 * Uses Redux for caching to avoid refetching on every page load
 * NOTE: Reads directly from global appStore to work correctly when used inside
 * components wrapped in local Redux Providers (like Home page)
 * @returns {Object} { profilePicUrl, initials, loading, error }
 */
export function useProfilePicture() {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [profilePicUrl, setProfilePicUrlState] = useState(null);
    const [initials, setInitials] = useState('');

    useEffect(() => {
        // Subscribe to global store changes for profile pic
        const updateFromStore = () => {
            const state = appStore.getState();
            const url = state.auth?.profilePicUrl || null;
            const userName = (() => {
                const attrs = state.auth?.userAttributes || {};
                return attrs.name || [attrs.given_name, attrs.family_name].filter(Boolean).join(" ") || "";
            })();
            const userEmail = state.auth?.userAttributes?.email || "";

            setProfilePicUrlState(url);

            // Calculate initials
            if (userName) {
                setInitials(userName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2));
            } else if (userEmail) {
                setInitials(userEmail.substring(0, 2).toUpperCase());
            } else {
                setInitials('');
            }
        };

        // Initial update
        updateFromStore();

        // Subscribe to store changes
        const unsubscribe = appStore.subscribe(updateFromStore);

        return () => unsubscribe();
    }, []);

    useEffect(() => {
        const fetchData = async () => {
            setLoading(true);
            try {
                // Determine current user id for persistent cache and cross-user invalidation
                const userId = await getUserSub();

                if (!userId) {
                    setLoading(false);
                    return;
                }

                // Cross-user guard: if last stored user differs, clear Redux avatar
                try {
                    const lastUser = localStorage.getItem('ppic:lastUser');
                    if (lastUser !== userId) {
                        appStore.dispatch(clearProfilePicUrl());
                        localStorage.setItem('ppic:lastUser', userId);
                    }
                } catch { }

                // Prefer Redux in-memory cache if fresh
                const state = appStore.getState();
                const cachedUrlInStore = state.auth?.profilePicUrl || null;
                const profilePicLastFetch = state.auth?.profilePicLastFetch || 0;
                const profilePicTTL = state.auth?.profilePicTTL || 30 * 60 * 1000;
                const now = Date.now();
                const isStaleInStore = now - profilePicLastFetch > profilePicTTL;
                if (cachedUrlInStore && !isStaleInStore) {
                    setLoading(false);
                    return;
                }

                // Try persistent cache (localStorage) first
                const persisted = getCachedProfilePic(userId);
                if (persisted?.dataUrl) {
                    appStore.dispatch(setProfilePicUrl(persisted.dataUrl));
                    setLoading(false);
                    return; // Short-circuit network
                }

                // Fetch a new signed URL and the image bytes; if not found, ensure Redux is cleared
                const path = `public/${userId}/profile.jpg`;
                const result = await getUrl({
                    path,
                    options: { validateObjectExistence: true, expiresIn: 3600 }
                });

                if (result.url) {
                    const res = await fetchWithRetry(result.url, { method: 'GET', mode: 'cors' });
                    if (res.ok) {
                        const blob = await res.blob();
                        const dataUrl = await new Promise((resolve, reject) => {
                            const reader = new FileReader();
                            reader.onloadend = () => resolve(reader.result);
                            reader.onerror = reject;
                            reader.readAsDataURL(blob);
                        });
                        setCachedProfilePic(userId, dataUrl);
                        appStore.dispatch(setProfilePicUrl(dataUrl));
                    } else {
                        appStore.dispatch(clearProfilePicUrl());
                    }
                } else {
                    // Object does not exist: ensure we do not show previous user's avatar
                    appStore.dispatch(clearProfilePicUrl());
                }
            } catch (err) {
                // On error, clear current user's Redux avatar to avoid stale display
                appStore.dispatch(clearProfilePicUrl());
            } finally {
                setLoading(false);
            }
        };

        // Initial fetch
        fetchData();

        // Listen for auth events (signIn) to re-fetch
        const hubListener = Hub.listen('auth', ({ payload }) => {
            if (payload.event === 'signIn') {
                // Small delay to ensure session is fully established
                setTimeout(fetchData, 500);
            }
        });

        return () => hubListener();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return { profilePicUrl, initials, loading, error };
}
