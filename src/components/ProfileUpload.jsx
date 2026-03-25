import React, { useState, useEffect, useRef, forwardRef, useImperativeHandle } from 'react';
import { uploadData, getUrl } from 'aws-amplify/storage';
import { getUserSub } from '../api/auth';
import { Camera } from 'lucide-react';
import { useSelector, useDispatch } from 'react-redux';
import { setProfilePicUrl as setCachedProfilePicUrl } from '../store/authSlice';
import { setCachedProfilePic } from '../utils/profilePicCache';

const ProfileUpload = forwardRef((props, ref) => {
    const dispatch = useDispatch();
    const [file, setFile] = useState(null);
    const [previewUrl, setPreviewUrl] = useState(null);
    const fileInputRef = useRef(null);

    // Get cached profile pic URL and user attributes from Redux store
    const cachedProfilePicUrl = useSelector((state) => state.auth?.profilePicUrl || null);
    const userAttrs = useSelector((state) => state.auth?.userAttributes || {});
    const userName = userAttrs.name || [userAttrs.given_name, userAttrs.family_name].filter(Boolean).join(" ") || "";
    const userEmail = userAttrs.email || "";

    // Calculate initials from Redux attributes
    const initials = userName ?
        userName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) :
        (userEmail ? userEmail.substring(0, 2).toUpperCase() : "NI");

    // Use preview URL if available (during upload), otherwise use cached URL
    const displayUrl = previewUrl || cachedProfilePicUrl;

    // Fetch profile picture on mount if not cached
    useEffect(() => {
        const fetchProfilePic = async () => {
            if (cachedProfilePicUrl) return; // Already cached

            try {
                const userId = await getUserId();
                if (!userId) return;

                const path = `public/${userId}/profile.jpg`;

                const result = await getUrl({
                    path: path,
                    options: {
                        validateObjectExistence: true,
                        expiresIn: 3600
                    }
                });

                if (result.url) {
                    dispatch(setCachedProfilePicUrl(result.url.toString()));
                }
            } catch (err) {
                console.log("No profile pic found or error fetching:", err);
            }
        };

        fetchProfilePic();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const getUserId = async () => getUserSub();

    const handleFileChange = (e) => {
        const selectedFile = e.target.files[0];
        if (selectedFile) {
            setFile(selectedFile);
            // Create a temporary preview URL
            const tempPreviewUrl = URL.createObjectURL(selectedFile);
            setPreviewUrl(tempPreviewUrl);
        }
    };

    const triggerFileInput = () => {
        fileInputRef.current?.click();
    };

    const uploadProfilePicture = async () => {
        if (!file) {
            return { success: true, message: "No new picture to upload" };
        }

        try {
            const userId = await getUserId();
            if (!userId) {
                throw new Error("Could not get user identity ID");
            }

            const path = `public/${userId}/profile.jpg`;

            const result = await uploadData({
                path: path,
                data: file,
                options: {
                    contentType: file.type,
                }
            }).result;

            console.log('Profile picture upload succeeded: ', result);

            // Refresh the URL and update Redux cache
            const urlResult = await getUrl({
                path: path,
                options: { expiresIn: 3600 }
            });
            const newUrl = urlResult.url.toString();

            // Update Redux cache with new URL
            dispatch(setCachedProfilePicUrl(newUrl));
            // Persist to localStorage cache as data URL for instant reloads
            try {
                const dataUrl = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result);
                    reader.onerror = reject;
                    reader.readAsDataURL(file);
                });
                setCachedProfilePic(userId, dataUrl);
            } catch { }

            // Clear local preview
            setPreviewUrl(null);
            setFile(null);

            return { success: true, message: "Profile picture uploaded successfully" };

        } catch (err) {
            console.error('Profile picture upload error: ', err);
            return { success: false, error: err.message || "Upload failed" };
        }
    };

    // Expose uploadProfilePicture function to parent via ref
    useImperativeHandle(ref, () => ({
        uploadProfilePicture,
        hasNewPicture: () => !!file
    }));

    return (
        <div className="flex flex-col items-center gap-4">
            <div className="relative group">
                <div className="w-32 h-32 rounded-full overflow-hidden ring-4 ring-white shadow-lg bg-gray-100 flex items-center justify-center">
                    {displayUrl ? (
                        <img
                            src={displayUrl}
                            alt="Profile"
                            className="w-full h-full object-cover"
                        />
                    ) : (
                        <span className="text-3xl font-bold text-gray-400 tracking-wider">
                            {initials}
                        </span>
                    )}
                </div>

                <button
                    type="button"
                    onClick={triggerFileInput}
                    className="absolute bottom-0 right-0 p-2.5 bg-[#0078D4] hover:bg-[#006cbd] text-white rounded-full shadow-lg transition-all duration-200 border-4 border-white group-hover:scale-110"
                    aria-label="Change profile picture"
                >
                    <Camera size={20} />
                </button>
            </div>

            <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
            />
        </div>
    );
});

ProfileUpload.displayName = 'ProfileUpload';

export default ProfileUpload;
