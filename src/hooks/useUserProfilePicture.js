import { useState, useEffect } from 'react';
import { getUrl } from 'aws-amplify/storage';
import { store as appStore } from '../store';
import { setUserProfilePic } from '../store/authSlice';
import { getCachedProfilePic, setCachedProfilePic } from '../utils/profilePicCache';
import { fetchWithRetry } from '../api/apiService';

/**
 * Custom hook to fetch ANY user's profile picture from S3
 * Uses global Redux store for caching (works correctly even inside components
 * wrapped in local Redux Providers like Home page)
 * 
 * @param {string} userId - The user's 'sub' (Cognito user ID)
 * @returns {Object} { profilePicUrl, loading }
 */
export function useUserProfilePicture(userId) {
    const [loading, setLoading] = useState(false);
    const [profilePicUrl, setProfilePicUrlState] = useState(null);

    useEffect(() => {
        if (!userId) {
            setProfilePicUrlState(null);
            return;
        }

        // Subscribe to global store changes for this specific user's picture
        const updateFromStore = () => {
            const state = appStore.getState();
            const userPics = state.auth?.profilePicsByUserId || {};
            const cachedData = userPics[userId];
            
            if (cachedData?.url) {
                setProfilePicUrlState(cachedData.url);
            } else {
                setProfilePicUrlState(null);
            }
        };

        // Initial update
        updateFromStore();

        // Subscribe to store changes
        const unsubscribe = appStore.subscribe(updateFromStore);

        return () => unsubscribe();
    }, [userId]);

    useEffect(() => {
        const fetchData = async () => {
            if (!userId) return;

            // Get values from global store directly
            const state = appStore.getState();
            const userPics = state.auth?.profilePicsByUserId || {};
            const cachedData = userPics[userId];
            const profilePicTTL = state.auth?.profilePicsByUserIdTTL || 30 * 60 * 1000;

            // Check if Redux in-memory cache is still valid
            const now = Date.now();
            const lastFetch = cachedData?.lastFetch || 0;
            const isStale = now - lastFetch > profilePicTTL;
            if (cachedData?.url && !isStale) {
                return;
            }

            setLoading(true);
            try {
                // Try persistent cache first
                const persisted = getCachedProfilePic(userId);
                if (persisted?.dataUrl) {
                    appStore.dispatch(setUserProfilePic({ userId, url: persisted.dataUrl }));
                    setLoading(false);
                    return;
                }

                // Fetch signed URL then fetch image and persist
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
                        appStore.dispatch(setUserProfilePic({ userId, url: dataUrl }));
                    }
                }
            } catch (err) {
                // Expected for users without profile pictures — skip
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [userId]);

    return { profilePicUrl, loading };
}
