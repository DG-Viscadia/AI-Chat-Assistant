# Authentication User Journey Documentation

## Table of Contents
1. [Overview](#overview)
2. [Architecture Overview](#architecture-overview)
3. [Authentication Flow](#authentication-flow)
4. [Password Reset Flow](#password-reset-flow)
5. [Component Reference](#component-reference)
6. [API Reference](#api-reference)
7. [Route Configuration](#route-configuration)
8. [State Management](#state-management)
9. [Security Features](#security-features)
10. [Error Handling](#error-handling)

---

## Overview

The DSI Platform Web Portal uses **AWS Cognito** for authentication with **AWS Amplify v6** as the client SDK. The authentication system supports:
- Username/password login with SRP (Secure Remote Password) protocol
- Password reset with OTP (One-Time Password) verification
- Protected and guest route guards
- Session management with access tokens
- User profile management post-authentication

---

## Architecture Overview

### Technology Stack
- **Authentication Provider**: AWS Cognito User Pool
- **Client SDK**: AWS Amplify v6
- **State Management**: Redux Toolkit
- **Routing**: React Router v6
- **HTTP Requests**: Fetch API

### Key Configuration Files
```
src/
├── api/
│   ├── amplifyConfig.js      # AWS Amplify configuration
│   ├── auth.js                # Login/logout API functions
│   └── authReset.js           # Password reset API functions
├── routes/
│   ├── AppRoutes.jsx          # Main routing configuration
│   ├── AuthGate.jsx           # Root route auth check
│   ├── ProtectedRoute.jsx     # Auth guard for protected routes
│   └── GuestRoute.jsx         # Auth guard for guest-only routes
├── pages/
│   ├── Login.jsx              # Login page
│   ├── ResetPassword.jsx      # Password reset request page
│   └── NewPassword.jsx        # Password reset confirmation page
└── components/
    ├── LandingParent.jsx      # Common layout for auth pages
    └── PasswordInput.jsx      # Reusable password input component
```

---

## Authentication Flow

### 1. Initial Application Load

**Entry Point**: `src/main.jsx`

```javascript
// Amplify is configured before React renders
import "./api/amplifyConfig";

ReactDOM.createRoot(document.getElementById("root")).render(
  <Provider store={store}>
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  </Provider>
);
```

**Flow Diagram**:
```
User visits "/" 
  → AuthGate component loads
  → Checks authentication status via getCurrentUser()
  → If authenticated → Navigate to "/home"
  → If not authenticated → Navigate to "/login"
```

### 2. Login Process

**Page**: `src/pages/Login.jsx`

**Components Used**:
- `LandingParent` - Two-column layout with branding
- `PasswordInput` - Secure password input field
- Redux store - For user data management

**User Flow**:

```mermaid
graph TD
    A[User visits /login] --> B[GuestRoute checks auth]
    B -->|Authenticated| C[Redirect to /home]
    B -->|Not authenticated| D[Show Login Form]
    D --> E[User enters username & password]
    E --> F[Click Login button]
    F --> G[Form validation]
    G -->|Invalid| H[Show error message]
    G -->|Valid| I[Call login API]
    I --> J[AWS Cognito SRP authentication]
    J -->|Success| K[Fetch access token]
    K --> L[Dispatch fetchUsers]
    L --> M[Navigate to /home]
    J -->|Failure| N[Display error message]
```

**Step-by-Step Process**:

1. **User Input Validation**:
   ```javascript
   const user = username.trim();
   const pass = password.trim();
   if (!user) return setError("Please enter your username or email.");
   if (!pass) return setError("Please enter your password.");
   ```

2. **API Call** (`src/api/auth.js`):
   ```javascript
   await login(user, pass);  // Calls AWS Amplify signIn()
   ```

3. **SRP Protocol**:
   - AWS Amplify handles Secure Remote Password authentication
   - Password never transmitted in plain text
   - Challenge-response mechanism ensures security

4. **Token Retrieval**:
   ```javascript
   const token = await getAccessToken();
   ```
   - Fetches JWT access token from Amplify session
   - Token stored in localStorage by Amplify (format: `CognitoIdentityServiceProvider.<poolId>.<username>.accessToken`)

5. **User Data Fetch**:
   ```javascript
   dispatch(fetchUsers(USERS_ENDPOINT, token));
   ```
   - Fetches user list from backend API
   - Stores in Redux for application use

6. **Navigation**:
   ```javascript
   navigate("/home");
   ```

**Loading States**:
- `isLoading` state shows spinner overlay
- Form inputs disabled during submission
- "Logging in…" button state

**Error Handling**:
- Network errors
- Invalid credentials
- Account disabled/locked
- Generic authentication failures

### 3. Session Persistence

**How it Works**:
- Amplify stores tokens in localStorage
- Tokens include:
  - Access Token (JWT) - For API authorization
  - ID Token - User identity claims
  - Refresh Token - For renewing expired sessions

**Token Retrieval Strategy** (`src/api/auth.js`):

```javascript
// Primary: Amplify session API
const session = await fetchAuthSession();
const access = session?.tokens?.accessToken?.toString?.();

// Fallback: Direct localStorage scan
const keys = Object.keys(window.localStorage || {});
for (const k of keys) {
  if (/CognitoIdentityServiceProvider\..+\.accessToken$/.test(k)) {
    const raw = window.localStorage.getItem(k);
    return raw;
  }
}
```

---

## Password Reset Flow

### Overview
The password reset process uses a two-step verification:
1. **Reset Request** - User requests OTP via email
2. **Password Confirmation** - User enters OTP and new password

### 1. Reset Request

**Page**: `src/pages/ResetPassword.jsx`

**Flow Diagram**:
```
User clicks "Forgot Password?" link
  → Navigate to /reset-password
  → User enters email address
  → Click Submit
  → Call startForgotPassword(email) API
  → AWS Cognito sends OTP to verified email
  → Store email in sessionStorage
  → Navigate to /new-password
```

**API Call** (`src/api/authReset.js`):
```javascript
export async function startForgotPassword(username) {
  const out = await resetPassword({ username });
  // AWS Amplify handles OTP delivery to registered email
  return out;
}
```

**Key Features**:
- Email validation
- Loading state during OTP send
- Success message: "If an account exists, an OTP has been sent..."
- Email passed to next step via sessionStorage and navigation state

### 2. Password Reset Confirmation

**Page**: `src/pages/NewPassword.jsx`

**Components Used**:
- `LandingParent` - Layout wrapper
- `PasswordInput` (×2) - New password and confirmation
- Custom OTP input grid - 6-digit code entry
- Dynamic password requirements popover

**Flow Diagram**:
```mermaid
graph TD
    A[/new-password loads] --> B[Retrieve email from state/session]
    B -->|No email| C[Redirect to /reset-password]
    B -->|Email found| D[Show form]
    D --> E[User enters 6-digit OTP]
    D --> F[User enters new password]
    F --> G[Password requirements check]
    G --> H[User re-enters password]
    H --> I[Click Submit]
    I --> J[Validate OTP format]
    J --> K[Validate password match]
    K --> L[Validate password requirements]
    L --> M[Call completeForgotPassword API]
    M -->|Success| N[Show success modal]
    N --> O[User clicks 'Back to Login']
    O --> P[Navigate to /login]
    M -->|Failure| Q[Show error message]
```

**Password Requirements**:
The system enforces the following password rules:
- ✓ Minimum 8 characters
- ✓ At least 1 uppercase letter (A–Z)
- ✓ At least 1 lowercase letter (a–z)
- ✓ At least 1 number (0–9)
- ✓ At least 1 special character (e.g., ! @ # $ % ^ & *)
- ✓ No spaces allowed

**Requirements Popover**:
- Auto-shows when user starts typing password (unless dismissed)
- Real-time validation feedback (✓ or × for each rule)
- Smart positioning:
  - Beside OTP input on wide screens
  - Pinned to right edge on narrow screens
  - Arrow points to "Requirements" toggle button
- Can be toggled manually via "i Requirements" button
- Closes when clicking outside

**OTP Input Features**:
- 6 separate input boxes for each digit
- Auto-focus to next box on input
- Backspace navigation between boxes
- Arrow key navigation (left/right)
- Numeric-only input (`inputMode="numeric"`)
- Resend OTP functionality

**API Call** (`src/api/authReset.js`):
```javascript
export async function completeForgotPassword(username, confirmationCode, newPassword) {
  await confirmResetPassword({ username, confirmationCode, newPassword });
}
```

**Error Mapping**:
The system provides user-friendly error messages for common failures:

| Cognito Error Code | User-Friendly Message |
|-------------------|----------------------|
| `CodeMismatchException` | "The verification code is incorrect. Please re-enter the 6-digit code." |
| `ExpiredCodeException` | "The verification code has expired. Please request a new code." |
| `InvalidPasswordException` | "Your new password does not meet the requirements. Please update it and try again." |
| `LimitExceededException` | "Too many attempts. Please wait a moment and try again." |
| `UserNotFoundException` | "We couldn't find an account for this email address." |
| `NotAuthorizedException` | "We couldn't complete the request. Please verify the details and try again." |
| Default | "We couldn't reset your password at the moment. Please try again in a little while." |

**Success Flow**:
1. Password successfully reset
2. Modal overlay appears with success message
3. "Back to Login" button navigates to `/login`
4. Email cleared from sessionStorage
5. User can now log in with new password

---

## Component Reference

### LandingParent
**File**: `src/components/LandingParent.jsx`

**Purpose**: Common two-column layout for all authentication pages

**Features**:
- Left panel: Hero image with "Viscadia Forecasting Platform" title
- Right panel: Company logo + form content
- Background wave graphic
- Configurable max-width for form area
- Optional dimming effect (`dimRight` prop for modals)

**Props**:
```javascript
{
  children: ReactNode,      // Form content to display
  maxWidth?: number,        // Custom max-width for form (px)
  dimRight?: boolean        // Dim right panel (for modal overlays)
}
```

**Usage**:
```jsx
<LandingParent>
  <form className="login-form">
    {/* Form content */}
  </form>
</LandingParent>
```

### PasswordInput
**File**: `src/components/PasswordInput.jsx`

**Purpose**: Secure password input with visibility toggle and validation indicator

**Features**:
- Password/text type toggle (eye icon)
- Optional validation pill (✓ or ×)
- Lucide React icons (Eye, EyeOff, Check, X)
- Full input props passthrough

**Props**:
```javascript
{
  value: string,
  onChange: (e) => void,
  placeholder?: string,      // Default: "Password"
  showValidation?: boolean,  // Show validation pill
  isValid?: boolean,         // Validation state
  showEye?: boolean,         // Show eye toggle button
  ...inputProps              // All other input attributes
}
```

**Usage**:
```jsx
<PasswordInput
  value={password}
  onChange={(e) => setPassword(e.target.value)}
  placeholder="Enter password"
  showEye={true}
  showValidation={true}
  isValid={passwordIsValid}
  autoComplete="current-password"
/>
```

---

## API Reference

### auth.js

#### `login(username, password)`
**Purpose**: Authenticate user with AWS Cognito

**Parameters**:
- `username` (string) - User's username
- `password` (string) - User's password

**Returns**: Promise\<SignInOutput\>

**Implementation**:
```javascript
import { signIn } from 'aws-amplify/auth';

export async function login(username, password) {
  return await signIn({ username, password });
}
```

**Notes**:
- Uses SRP (Secure Remote Password) protocol
- Handles multi-factor challenges if configured
- Returns `nextStep` if additional auth steps required

---

#### `logout()`
**Purpose**: Sign out current user

**Returns**: Promise\<void\>

**Implementation**:
```javascript
import { signOut } from 'aws-amplify/auth';

export async function logout() {
  try { await signOut(); } catch (e) { /* ignore */ }
}
```

**Effects**:
- Clears all Amplify tokens from localStorage
- Invalidates session
- Requires re-authentication for protected routes

---

#### `currentUser()`
**Purpose**: Get current authenticated user info

**Returns**: Promise\<User | null\>

**Response Shape**:
```javascript
{
  username: string,
  userId: string,
  signInDetails: { ... }
}
```

**Implementation**:
```javascript
import { getCurrentUser } from 'aws-amplify/auth';

export async function currentUser() {
  try {
    return await getCurrentUser();
  } catch {
    return null;
  }
}
```

---

#### `getAccessToken()`
**Purpose**: Retrieve current JWT access token for API authorization

**Returns**: Promise\<string | null\>

**Implementation Strategy**:
1. **Primary**: Fetch from Amplify session
   ```javascript
   const session = await fetchAuthSession();
   return session?.tokens?.accessToken?.toString?.();
   ```

2. **Secondary**: Scan localStorage for Amplify token keys
   ```javascript
   // Pattern: CognitoIdentityServiceProvider.<poolId>.<username>.accessToken
   ```

3. **Tertiary**: Check common token key names
   ```javascript
   ['accessToken', 'ACCESS_TOKEN', 'authToken', 'jwtToken', 'idToken']
   ```

**Usage**:
```javascript
const token = await getAccessToken();
// Use token in Authorization header: `Bearer ${token}`
```

---

### authReset.js

#### `startForgotPassword(username)`
**Purpose**: Initiate password reset flow (sends OTP)

**Parameters**:
- `username` (string) - User's email or username

**Returns**: Promise\<ResetPasswordOutput\>

**Implementation**:
```javascript
import { resetPassword } from 'aws-amplify/auth';

export async function startForgotPassword(username) {
  const out = await resetPassword({ username });
  // out.nextStep.resetPasswordStep === "CONFIRM_RESET_PASSWORD_WITH_CODE"
  return out;
}
```

**Side Effects**:
- AWS Cognito sends OTP code to user's verified email
- Code typically valid for 24 hours
- Rate limited to prevent abuse

---

#### `completeForgotPassword(username, confirmationCode, newPassword)`
**Purpose**: Complete password reset with OTP verification

**Parameters**:
- `username` (string) - User's email or username
- `confirmationCode` (string) - 6-digit OTP from email
- `newPassword` (string) - New password meeting requirements

**Returns**: Promise\<void\>

**Implementation**:
```javascript
import { confirmResetPassword } from 'aws-amplify/auth';

export async function completeForgotPassword(username, confirmationCode, newPassword) {
  await confirmResetPassword({ username, confirmationCode, newPassword });
}
```

**Validation**:
- OTP must match code sent to user
- Password must meet Cognito User Pool policy
- Throws specific error codes for different failure scenarios

---

## Route Configuration

### Route Structure

**File**: `src/routes/AppRoutes.jsx`

```javascript
<Routes>
  {/* Root route - auth check */}
  <Route path="/" element={<AuthGate />} />

  {/* Guest-only routes (redirect if authenticated) */}
  <Route path="/login" element={<GuestRoute><Login /></GuestRoute>} />
  <Route path="/reset-password" element={<ResetPassword />} />
  <Route path="/new-password" element={<GuestRoute><NewPassword /></GuestRoute>} />
  <Route path="/contact-us" element={<ContactUs />} />

  {/* Protected routes (require authentication) */}
  <Route path="/home" element={<ProtectedRoute><Home /></ProtectedRoute>} />
  <Route path="/user-management" element={<ProtectedRoute><UserManagement /></ProtectedRoute>} />
  {/* ... more protected routes */}

  {/* Fallback */}
  <Route path="*" element={<AuthGate />} />
</Routes>
```

### Route Guards

#### AuthGate
**File**: `src/routes/AuthGate.jsx`

**Purpose**: Root route authentication check and redirect

**Logic**:
```javascript
const [loggedIn, setLoggedIn] = useState(undefined);

useEffect(() => {
  (async () => {
    try {
      await getCurrentUser();
      setLoggedIn(true);
    } catch {
      setLoggedIn(false);
    }
  })();
}, []);

if (loggedIn === undefined) return null; // Loading
return loggedIn ? <Navigate to="/home" replace /> : <Navigate to="/login" replace />;
```

**States**:
- `undefined` - Checking authentication (shows nothing)
- `true` - Authenticated → redirect to `/home`
- `false` - Not authenticated → redirect to `/login`

---

#### ProtectedRoute
**File**: `src/routes/ProtectedRoute.jsx`

**Purpose**: Protect routes that require authentication

**Logic**:
```javascript
const [user, setUser] = useState(undefined);

useEffect(() => {
  (async () => {
    try {
      const u = await getCurrentUser();
      setUser(u || null);
    } catch {
      setUser(null);
    }
  })();
}, []);

if (user === undefined) return null; // Loading
if (!user) return <Navigate to="/login" replace state={{ error: "not-logged-in" }} />;
return children;
```

**Behavior**:
- Shows loading state while checking auth
- Redirects to login if not authenticated
- Passes error state for potential display on login page
- Renders children if authenticated

---

#### GuestRoute
**File**: `src/routes/GuestRoute.jsx`

**Purpose**: Protect routes that should only be accessible when NOT authenticated

**Logic**:
```javascript
const [loggedIn, setLoggedIn] = useState(undefined);

useEffect(() => {
  (async () => {
    try {
      await getCurrentUser();
      setLoggedIn(true);
    } catch {
      setLoggedIn(false);
    }
  })();
}, []);

if (loggedIn === undefined) return null;
return loggedIn ? <Navigate to="/home" replace /> : children;
```

**Use Cases**:
- Login page (authenticated users shouldn't see it)
- Password reset pages
- Registration/signup pages

---

## State Management

### Redux Store - Users Slice

**File**: `src/store/users.store.js`

**Purpose**: Manage user data and permissions across the application

**State Shape**:
```javascript
{
  users: Array<User>,                    // Normalized user list
  featureAccessByUserId: {               // Feature permissions map
    [userId]: { [featureKey]: boolean }
  },
  assetAccessByUserId: {                 // Asset permissions map
    [userId]: { [assetKey]: boolean }
  },
  loadingUsers: boolean,                 // Fetch loading state
  usersError: string | null,             // Fetch error message
  rawUsers: Array,                       // Raw Cognito response
  creatingUser: boolean,                 // Create user loading
  deletingUser: boolean,                 // Delete user loading
  mutationError: string | null           // Mutation error message
}
```

**Key Actions**:

#### `fetchUsers(endpointUrl, accessToken)`
**Purpose**: Fetch all users from backend API

**Process**:
1. Dispatch `startLoadingUsers()`
2. Call API with access token
3. Parse and normalize Cognito user attributes
4. Map to internal user shape
5. Build default feature/asset access maps
6. Dispatch `setUsers(mapped)`

**User Normalization**:
```javascript
// Cognito attributes → App user model
{
  id: sub,                          // Cognito user ID
  name: fullName,                   // Formatted full name
  given_name: givenName,            // First name
  family_name: familyName,          // Last name
  email: email,                     // Email address
  org: organization,                // Organization
  title: jobTitle,                  // Job title
  bu: businessUnit,                 // Business unit
  access: accessLevel,              // Admin User / Other
  geo: geography,                   // Geography label
  geoCode: geoCode,                 // Geography code (IN, US, etc.)
  enabled: boolean                  // Account enabled status
}
```

**Called**:
- After successful login in `Login.jsx`
- When User Management page loads
- After creating/updating users

---

## Security Features

### 1. SRP Authentication
**What**: Secure Remote Password protocol

**Benefits**:
- Password never transmitted over network
- Mutual authentication (client + server verify each other)
- Protection against man-in-the-middle attacks
- No password stored on server (only verifier)

**Implementation**: Built into AWS Amplify + Cognito

---

### 2. JWT Access Tokens
**Format**: JSON Web Token (JWT)

**Contents**:
- Header: Algorithm and token type
- Payload: User claims (sub, email, groups, etc.)
- Signature: HMAC verification

**Usage**:
```javascript
Authorization: Bearer <JWT_TOKEN>
```

**Validation**:
- Backend validates signature against Cognito public keys
- Checks expiration time
- Verifies issuer and audience

**Expiration**:
- Default: 1 hour
- Refresh token used for renewal
- Automatic refresh handled by Amplify

---

### 3. Password Policy
**Enforced by Cognito User Pool**:
- Minimum length: 8 characters
- Requires uppercase letters
- Requires lowercase letters
- Requires numbers
- Requires special characters
- No spaces allowed

**Client-Side Validation**:
- Real-time feedback in `NewPassword.jsx`
- Visual indicators (✓/×) for each rule
- Prevents submission if requirements not met

---

### 4. OTP Email Verification
**Purpose**: Verify user identity before password reset

**Flow**:
1. User requests reset
2. Cognito generates one-time code
3. Code sent to verified email
4. User enters code + new password
5. Cognito validates code before allowing password change

**Security**:
- Code expires after 24 hours
- Rate limiting on code requests
- Code invalidated after successful use
- No indication if email exists (prevents enumeration)

---

### 5. Route Protection
**Mechanisms**:
- `ProtectedRoute` - Requires authentication
- `GuestRoute` - Requires NO authentication
- `AuthGate` - Redirects based on auth state

**Benefits**:
- Prevents unauthorized access to protected pages
- Prevents authenticated users from seeing login/reset pages
- Centralized auth check logic
- Consistent redirect behavior

---

### 6. CORS Configuration
**Required for API calls**:
- API Gateway must allow origin domain
- Credentials mode for cookies/tokens
- Proper headers:
  ```
  Access-Control-Allow-Origin: <frontend_origin>
  Access-Control-Allow-Credentials: true
  Access-Control-Allow-Headers: Authorization, Content-Type
  ```

---

## Error Handling

### Login Errors

**Network Errors**:
```javascript
// TypeError indicates fetch() failed (CORS, network, etc.)
catch (err) {
  if (err instanceof TypeError) {
    setError("Network error. Please check your connection.");
  }
}
```

**Authentication Errors**:
```javascript
// Amplify throws specific error codes
catch (err) {
  switch(err.name) {
    case 'UserNotFoundException':
      setError("User not found");
    case 'NotAuthorizedException':
      setError("Incorrect username or password");
    case 'UserNotConfirmedException':
      setError("Account not verified");
    // ... etc
  }
}
```

**Generic Fallback**:
```javascript
setError("Login failed: " + (err?.message || "Please try again."));
```

---

### Password Reset Errors

**Mapped Error Messages** (see Password Reset Flow section):
- Code mismatch
- Expired code
- Invalid password
- Rate limit exceeded
- User not found
- Generic failures

**User-Friendly Approach**:
- Clear, actionable messages
- No technical jargon
- Suggests next steps
- Consistent tone

---

### API Errors

**fetchUsers Error Handling**:
```javascript
catch (e) {
  const isTypeErr = e instanceof TypeError; // Network/CORS
  const msg = isTypeErr
    ? 'Network/CORS error: Browser blocked request or endpoint unreachable.'
    : (e.message || 'Unknown error');
  dispatch(setUsersError(msg));
}
```

**Display in UI**:
- Error messages shown in red
- Loading states prevent multiple submissions
- Errors cleared on retry

---

## Environment Variables

**File**: `.env`

**Required Variables**:
```env
# AWS Cognito Configuration
VITE_AWS_REGION=us-east-1
VITE_COGNITO_USER_POOL_ID=us-east-1_XXXXXXXXX
VITE_COGNITO_APP_CLIENT_ID=XXXXXXXXXXXXXXXXXXXXXXXXXX

# API Endpoints
VITE_USERS_ENDPOINT=https://fofrwnzuv3.execute-api.us-east-1.amazonaws.com/default
```

**Usage**:
```javascript
const region = import.meta.env.VITE_AWS_REGION;
const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID;
const userPoolClientId = import.meta.env.VITE_COGNITO_APP_CLIENT_ID;
```

**Validation**:
```javascript
if (!region || !userPoolId || !userPoolClientId) {
  console.warn("Amplify env missing; UI will load but auth won't work.");
}
```

---

## Testing Checklist

### Login Flow
- [ ] Valid username/password → successful login
- [ ] Invalid credentials → error message
- [ ] Empty fields → validation errors
- [ ] Network failure → appropriate error
- [ ] Remember me checkbox (UI only, functionality TBD)
- [ ] "Forgot Password?" link navigates correctly
- [ ] "Contact Support" link navigates correctly
- [ ] Loading state during login
- [ ] Redirect to /home after login
- [ ] Authenticated user redirected from /login to /home

### Password Reset Flow
- [ ] Email validation on reset request
- [ ] OTP sent successfully
- [ ] Email passed to next step
- [ ] 6-digit OTP input works correctly
- [ ] Auto-focus between OTP boxes
- [ ] Arrow key navigation in OTP
- [ ] Resend OTP functionality
- [ ] Password requirements popover shows/hides
- [ ] Real-time password validation
- [ ] Confirm password matching
- [ ] Invalid OTP → error message
- [ ] Expired OTP → error message
- [ ] Weak password → error message
- [ ] Successful reset → modal shown
- [ ] "Back to Login" navigates correctly
- [ ] Can login with new password

### Route Guards
- [ ] / redirects to /home if authenticated
- [ ] / redirects to /login if not authenticated
- [ ] /home redirects to /login if not authenticated
- [ ] /login redirects to /home if authenticated
- [ ] Other protected routes redirect to /login when not authenticated
- [ ] Route guards show loading state during check

### Session Management
- [ ] Tokens stored in localStorage
- [ ] Tokens retrieved correctly after page refresh
- [ ] Logout clears tokens
- [ ] Token expiration handled (needs refresh token flow)

---

## Troubleshooting

### Common Issues

**Issue**: Login fails with "Network error"
- **Cause**: CORS not configured on API Gateway
- **Solution**: Add Access-Control-Allow-Origin header to API responses

**Issue**: "Amplify env missing" warning
- **Cause**: Environment variables not loaded
- **Solution**: Check `.env` file exists and variables prefixed with `VITE_`

**Issue**: Redirect loop between / and /login
- **Cause**: getCurrentUser() failing unexpectedly
- **Solution**: Check Amplify configuration, verify Cognito User Pool settings

**Issue**: OTP not received
- **Cause**: Email not verified in Cognito
- **Solution**: Verify user email in Cognito console or resend verification

**Issue**: Password reset fails with "Invalid password"
- **Cause**: Password doesn't meet Cognito policy
- **Solution**: Ensure all requirements met (length, uppercase, lowercase, number, special char)

---

## Future Enhancements

### Potential Improvements
1. **Multi-Factor Authentication (MFA)**
   - TOTP (Time-based One-Time Password)
   - SMS verification
   - Authenticator app integration

2. **Social Login**
   - Google OAuth
   - Microsoft Azure AD
   - SAML federation

3. **Remember Me Functionality**
   - Extended session duration
   - Persistent tokens with refresh

4. **Account Self-Service**
   - Email verification flow
   - Change password while logged in
   - Update profile information

5. **Enhanced Security**
   - Brute force protection
   - Device tracking
   - Login notifications
   - Session management page

6. **Better Error Handling**
   - Retry logic for transient failures
   - Better offline support
   - More granular error messages

7. **Accessibility**
   - Screen reader improvements
   - Keyboard navigation enhancements
   - ARIA labels audit

---

## Conclusion

The DSI Platform Web Portal authentication system provides a secure, user-friendly experience for login and password reset. Built on AWS Cognito and Amplify, it leverages industry-standard security practices while maintaining a clean, modern interface.

**Key Strengths**:
- ✓ Secure SRP authentication
- ✓ Comprehensive password reset flow
- ✓ Real-time validation feedback
- ✓ Protected and guest route guards
- ✓ User-friendly error messages
- ✓ Responsive, accessible UI
- ✓ Centralized state management

For questions or issues, contact the development team or refer to the AWS Amplify documentation: https://docs.amplify.aws/

---

**Document Version**: 1.0  
**Last Updated**: 2025-11-27  
**Maintained By**: Development Team
