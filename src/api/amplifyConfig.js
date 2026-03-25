// src/api/amplifyConfig.js
import { Amplify } from "aws-amplify";

/**
 * Amplify v6 expects Auth -> Cognito -> { region, userPoolId, userPoolClientId, loginWith }
 * NOTE: property name is userPoolClientId (not userPoolWebClientId)
 */
const region = import.meta.env.VITE_AWS_REGION;
const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID;
const userPoolClientId = import.meta.env.VITE_COGNITO_APP_CLIENT_ID;

try {
  if (!region || !userPoolId || !userPoolClientId) {
    console.warn("Amplify env missing; UI will load but auth won't work.", {
      region, userPoolId, userPoolClientId
    });
  } else {
    Amplify.configure({
      Auth: {
        Cognito: {
          region,
          userPoolId,
          userPoolClientId,
          identityPoolId: import.meta.env.VITE_COGNITO_IDENTITY_POOL_ID,
          // SRP is used under the hood; this controls allowed sign-in identifiers
          loginWith: { username: true, email: false, phone: false }
        }
      },
      Storage: {
        S3: {
          region,
          bucket: import.meta.env.VITE_S3_BUCKET_NAME,
        }
      }
    });
  }
} catch (e) {
  console.error("Amplify configure failed:", e);
}
