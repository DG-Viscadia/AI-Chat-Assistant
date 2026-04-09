import { getAccessToken, getUserAttributes } from "../api/auth";

export async function getLoggedInUserEmail() {
  try {
    const attributes = await getUserAttributes();
    console.log("Fetched user attributes:", attributes);
    return attributes?.email || "";
  } catch (err) {
    console.error("Failed to fetch logged-in user email:", err);
    return "";
  }
}

export async function getAssistantAuthContext() {
  const accessToken = await getAccessToken();
  const userEmail = await getLoggedInUserEmail();

  return {
    accessToken,
    userEmail
  };
}