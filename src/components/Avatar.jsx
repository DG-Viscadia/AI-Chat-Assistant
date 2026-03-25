// src/components/Avatar.jsx
import React from "react";
import { useUserProfilePicture } from "../hooks/useUserProfilePicture";

// Import images from src/assets (components ↔ assets are siblings, so ../assets/…)
import kshitiz from "../assets/profilepictures/Kshitiz Picture.png";
import rob     from "../assets/profilepictures/Rob Picture.png";
import bill    from "../assets/profilepictures/Bill Picture.png";
import om      from "../assets/profilepictures/Om Picture.png";
import rahul   from "../assets/profilepictures/Rahul Picture.png";
import vipul from "../assets/profilepictures/Vipul Picture.jpg";

/* ---------------------------- Global manifest ---------------------------- */
const byName = {
  "kshitiz shekhawat": kshitiz,
  "rob hernandez": rob,
  "bill bayona": bill,
  "om prakash jangid": om,
  "rahul mittal": rahul,
  "vipul vaid": vipul,
};

const byEmail = {
  "kshitiz.shekhawat@daiichisankyo.com": kshitiz,
  "rob.hernandez@daiichisankyo.com": rob,
  "bill.bayona@daiichisankyo.com": bill,
  "om.jangid@viscadia.com": om,
  "rahul.mittal@viscadia.com": rahul,
  "vipul.vaid@viscadia.com": vipul,
};

/** Resolve avatar image from name/email. Exported for global reuse. */
export function getAvatarSrc(name = "", email = "") {
  const n = String(name).trim().toLowerCase();
  const e = String(email).trim().toLowerCase();
  return (e && byEmail[e]) || (n && byName[n]) || null;
}

/** Optional: export the tables if you ever need direct access elsewhere */
export const AVATARS = { byName, byEmail };

/* ----------------------------- React component --------------------------- */

function initialsFrom(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map(p => p[0]?.toUpperCase() || "").join("") || "?";
}

/**
 * <Avatar />
 * Props:
 * - userId: user's 'sub' (Cognito ID) - if provided, fetches profile pic from S3
 * - name, email: used to resolve image and generate initials
 * - size: number (px), default 24
 * - className: optional class (e.g. to fit your .ut-avatar wrapper)
 * - alt: optional alt text (defaults to name/email)
 * - style: optional inline style overrides
 * - rounded: boolean, default true (fully rounded). Set false for square.
 * - initials: custom initials string to override auto-generated ones
 * - src: external image URL (e.g., S3 profile picture) - overrides all
 */
export default function Avatar({
  userId, // NEW: Cognito sub - fetches profile picture from S3
  name = "",
  email = "",
  size = 24,
  className = "",
  alt,
  style,
  rounded = true,
  initials, // optional custom initials
  src, // S3 URL or external image source
}) {
  // Fetch user's profile picture from S3 if userId is provided
  const { profilePicUrl: s3ProfilePicUrl } = useUserProfilePicture(userId);
  
  // Priority: external src prop > S3 profile picture > hardcoded mapping by name/email
  const imageSrc = src || s3ProfilePicUrl || getAvatarSrc(name, email);
  const commonStyle = {
    width: size,
    height: size,
    borderRadius: rounded ? 9999 : 6,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    ...style,
  };

  if (imageSrc) {
    return (
      <img
        src={imageSrc}
        alt={alt || name || email || "avatar"}
        style={{ ...commonStyle, objectFit: "cover" }}
        className={className}
        loading="lazy"
        decoding="async"
      />
    );
  }

  // Fallback with initials
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{
        ...commonStyle,
        background: "#e5e7eb",
        color: "#374151",
        fontWeight: 700,
        fontSize: Math.max(10, Math.round(size * 0.46)),
        lineHeight: 1,
      }}
      title={name || email || "User"}
    >
      {initials || initialsFrom(name)}
    </span>
  );
}