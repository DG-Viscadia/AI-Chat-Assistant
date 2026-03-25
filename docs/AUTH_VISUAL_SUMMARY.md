# Authentication Visual Summary

This document provides visual representations and diagrams for the authentication system.

## 📊 System Architecture

### Component Hierarchy

```
┌─────────────────────────────────────────────────────────────┐
│                       main.jsx                              │
│  • Configures Redux store                                  │
│  • Sets up React Router                                    │
│  • Imports Amplify configuration                           │
└──────────────────────┬──────────────────────────────────────┘
                       │
        ┌──────────────┴──────────────┐
        ▼                             ▼
┌───────────────┐              ┌──────────────┐
│   Redux       │              │ React Router │
│   Provider    │              │  <Routes>    │
└───────────────┘              └──────┬───────┘
                                      │
                    ┌─────────────────┼─────────────────┐
                    ▼                 ▼                 ▼
            ┌───────────────┐ ┌──────────────┐ ┌─────────────┐
            │   AuthGate    │ │ GuestRoute   │ │ Protected   │
            │   (/ route)   │ │ (login, etc) │ │ Route       │
            └───────────────┘ └──────────────┘ └─────────────┘
                    │                 │                 │
        ┌───────────┼─────────────┐   │   ┌────────────┤
        ▼           ▼             ▼   ▼   ▼            ▼
    /login    /reset-password  /new-password      /home ...
```

---

## 🔐 Authentication Flow

### Login Process

```
┌──────────────┐
│ User visits  │
│      /       │
└──────┬───────┘
       │
       ▼
┌──────────────────────┐      ┌────────────────┐
│   Check Auth Status  │──NO──▶   /login page  │
│  (getCurrentUser())  │      └────────┬───────┘
└──────┬───────────────┘               │
       │                                │
      YES                        ┌─────▼──────────┐
       │                         │ Enter username │
       ▼                         │  and password  │
┌──────────────┐                 └────────┬───────┘
│  /home page  │                         │
└──────────────┘                         ▼
                              ┌──────────────────┐
                              │ Click Login btn  │
                              └────────┬─────────┘
                                       │
                                       ▼
                              ┌──────────────────┐
                              │ Validate inputs  │
                              └────┬─────────────┘
                                   │
                    ┌──────────────┼──────────────┐
                   FAIL                          PASS
                    │                              │
                    ▼                              ▼
            ┌───────────────┐          ┌──────────────────────┐
            │ Show error    │          │  AWS Cognito Login   │
            │ message       │          │   (SRP protocol)     │
            └───────────────┘          └──────────┬───────────┘
                                                   │
                                        ┌──────────┼──────────┐
                                      FAIL                   SUCCESS
                                        │                      │
                                        ▼                      ▼
                                ┌───────────────┐    ┌─────────────────┐
                                │ Display error │    │ Get access token│
                                └───────────────┘    └────────┬────────┘
                                                              │
                                                              ▼
                                                    ┌─────────────────┐
                                                    │  Fetch users    │
                                                    │  from API       │
                                                    └────────┬────────┘
                                                             │
                                                             ▼
                                                    ┌─────────────────┐
                                                    │ Navigate to     │
                                                    │    /home        │
                                                    └─────────────────┘
```

---

## 🔄 Password Reset Flow

### Step 1: Request Reset

```
┌──────────────────────┐
│   Click "Forgot      │
│   Password?" link    │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│  /reset-password     │
│       page           │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│  Enter email address │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│   Click Submit       │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────────┐
│ Call startForgotPassword │
│      (email)             │
└──────────┬───────────────┘
           │
           ▼
┌──────────────────────────┐
│  AWS Cognito sends OTP   │
│   to verified email      │
└──────────┬───────────────┘
           │
           ▼
┌──────────────────────────┐
│ Store email in session   │
│ Navigate to /new-password│
└──────────────────────────┘
```

### Step 2: Confirm Reset

```
┌──────────────────────┐
│  /new-password       │
│      page            │
└──────────┬───────────┘
           │
    ┌──────┴──────┐
    ▼             ▼
┌─────────┐  ┌─────────────────┐
│ 6-digit │  │  New password   │
│   OTP   │  │  + confirmation │
└────┬────┘  └────────┬────────┘
     │                │
     └────────┬───────┘
              ▼
      ┌───────────────┐
      │ Click Submit  │
      └───────┬───────┘
              │
              ▼
      ┌─────────────────────┐
      │ Validate OTP format │
      │  (6 digits only)    │
      └─────────┬───────────┘
                │
        ┌───────┼────────┐
       FAIL              PASS
        │                │
        ▼                ▼
   ┌─────────┐   ┌──────────────────────┐
   │  Error  │   │ Check password meets │
   │ message │   │   all requirements   │
   └─────────┘   └──────────┬───────────┘
                            │
                    ┌───────┼────────┐
                   FAIL              PASS
                    │                │
                    ▼                ▼
               ┌─────────┐   ┌──────────────────────┐
               │  Error  │   │ Verify passwords     │
               │ message │   │      match           │
               └─────────┘   └──────────┬───────────┘
                                        │
                                ┌───────┼────────┐
                               FAIL              PASS
                                │                │
                                ▼                ▼
                           ┌─────────┐   ┌──────────────────────┐
                           │  Error  │   │completeForgotPassword│
                           │ message │   │  (email, OTP, pwd)   │
                           └─────────┘   └──────────┬───────────┘
                                                    │
                                            ┌───────┼────────┐
                                           FAIL              SUCCESS
                                            │                │
                                            ▼                ▼
                                    ┌──────────────┐  ┌─────────────┐
                                    │ Show error   │  │Show success │
                                    │ with code    │  │   modal     │
                                    │ explanation  │  └──────┬──────┘
                                    └──────────────┘         │
                                                             ▼
                                                    ┌─────────────────┐
                                                    │ Clear email from│
                                                    │  sessionStorage │
                                                    └────────┬────────┘
                                                             │
                                                             ▼
                                                    ┌─────────────────┐
                                                    │ Navigate to     │
                                                    │    /login       │
                                                    └─────────────────┘
```

---

## 🎯 Route Guard Logic

### AuthGate (Root "/" Route)

```
┌──────────────────┐
│ User visits "/"  │
└────────┬─────────┘
         │
         ▼
┌─────────────────────┐
│ Check auth state    │
│ getCurrentUser()    │
└────────┬────────────┘
         │
    ┌────┴────┐
    ▼         ▼
Authenticated  Not Authenticated
    │              │
    ▼              ▼
┌─────────┐   ┌─────────┐
│/home    │   │ /login  │
│redirect │   │ redirect│
└─────────┘   └─────────┘
```

### ProtectedRoute (e.g., /home, /user-management)

```
┌──────────────────────┐
│ User visits protected│
│       route          │
└────────┬─────────────┘
         │
         ▼
┌─────────────────────────┐
│ ProtectedRoute checks   │
│     getCurrentUser()    │
└────────┬────────────────┘
         │
    ┌────┴────┐
    ▼         ▼
Authenticated  Not Authenticated
    │              │
    ▼              ▼
┌─────────┐   ┌──────────────┐
│ Render  │   │ Redirect to  │
│ page    │   │   /login     │
│ content │   │ with error   │
└─────────┘   └──────────────┘
```

### GuestRoute (e.g., /login, /new-password)

```
┌──────────────────────┐
│ User visits guest    │
│       route          │
└────────┬─────────────┘
         │
         ▼
┌─────────────────────────┐
│  GuestRoute checks      │
│    getCurrentUser()     │
└────────┬────────────────┘
         │
    ┌────┴────┐
    ▼         ▼
Authenticated  Not Authenticated
    │              │
    ▼              ▼
┌──────────┐   ┌─────────┐
│Redirect  │   │ Render  │
│ to /home │   │ page    │
└──────────┘   └─────────┘
```

---

## 🗂️ Data Flow Diagram

### Login to Home Page

```
┌──────────┐     ┌──────────────┐     ┌──────────────┐
│  Login   │────▶│ AWS Cognito  │────▶│ Access Token │
│   Page   │     │ SRP Auth     │     │   (JWT)      │
└──────────┘     └──────────────┘     └──────┬───────┘
                                              │
                                              ▼
                                     ┌────────────────┐
                                     │  Backend API   │
                                     │  GET /users    │
                                     └────────┬───────┘
                                              │
                                              ▼
                                     ┌────────────────┐
                                     │  Raw User Data │
                                     │  (Cognito)     │
                                     └────────┬───────┘
                                              │
                                              ▼
                                     ┌────────────────┐
                                     │  Normalize     │
                                     │  Transform     │
                                     └────────┬───────┘
                                              │
                                              ▼
                                     ┌────────────────┐
                                     │  Redux Store   │
                                     │  users.store   │
                                     └────────┬───────┘
                                              │
                        ┌─────────────────────┼─────────────────────┐
                        ▼                     ▼                     ▼
              ┌────────────────┐    ┌─────────────────┐   ┌────────────────┐
              │ Feature Access │    │  Asset Access   │   │  User List     │
              │     Maps       │    │      Maps       │   │  (Normalized)  │
              └────────────────┘    └─────────────────┘   └────────────────┘
                        │                     │                     │
                        └─────────────────────┴─────────────────────┘
                                              │
                                              ▼
                                     ┌────────────────┐
                                     │  Home Page     │
                                     │  and other UI  │
                                     └────────────────┘
```

---

## 🔑 Token Storage & Lifecycle

### Storage Location

```
window.localStorage
│
├─ CognitoIdentityServiceProvider.<poolId>.<username>.accessToken
│   └─ JWT Access Token (used for API authorization)
│
├─ CognitoIdentityServiceProvider.<poolId>.<username>.idToken
│   └─ JWT ID Token (user identity claims)
│
├─ CognitoIdentityServiceProvider.<poolId>.<username>.refreshToken
│   └─ Refresh Token (used to renew access token)
│
└─ CognitoIdentityServiceProvider.<poolId>.<username>.clockDrift
    └─ Time synchronization data
```

### Token Lifecycle

```
┌──────────┐
│  Login   │
└────┬─────┘
     │
     ▼
┌─────────────────────┐
│ Tokens created and  │
│ stored in localStorage│
└────┬────────────────┘
     │           ┌─────────────────────┐
     │           │ Token valid for:    │
     │           │ • Access: 1 hour    │
     │           │ • Refresh: 30 days  │
     │           └─────────────────────┘
     ▼
┌──────────────────┐
│  User makes      │──────┐
│  API request     │      │
└────┬─────────────┘      │
     │                    │
     ▼                    ▼
┌─────────────────┐  ┌──────────────────┐
│ Attach access   │  │ Access token     │
│ token to header │  │   expires        │
└────┬────────────┘  └────┬─────────────┘
     │                    │
     ▼                    ▼
┌─────────────────┐  ┌──────────────────┐
│ Server validates│  │ Amplify uses     │
│    token        │  │ refresh token to │
└─────────────────┘  │  get new access  │
                     └────┬─────────────┘
                          │
                          ▼
                     ┌──────────────────┐
                     │ New access token │
                     │    stored        │
                     └──────────────────┘

┌──────────┐
│  Logout  │
└────┬─────┘
     │
     ▼
┌─────────────────────┐
│ All tokens cleared  │
│ from localStorage   │
└─────────────────────┘
```

---

## 🧩 Component Relationships

### Page Components & Dependencies

```
Login.jsx
├─ Uses: LandingParent
├─ Uses: PasswordInput
├─ Calls: login() from auth.js
├─ Calls: getAccessToken() from auth.js
└─ Dispatches: fetchUsers() to Redux

ResetPassword.jsx
├─ Uses: LandingParent
├─ Calls: startForgotPassword() from authReset.js
└─ Navigates: to /new-password

NewPassword.jsx
├─ Uses: LandingParent
├─ Uses: PasswordInput (×2)
├─ Custom: OTP input grid
├─ Custom: Password requirements popover
├─ Calls: startForgotPassword() from authReset.js (resend)
├─ Calls: completeForgotPassword() from authReset.js
└─ Navigates: to /login
```

### Shared Components

```
LandingParent.jsx
├─ Provides: Two-column layout
├─ Left: Hero image with title
├─ Right: Logo + form content
├─ Props: children, maxWidth, dimRight
└─ Used by: Login, ResetPassword, NewPassword, ContactUs

PasswordInput.jsx
├─ Provides: Password field with visibility toggle
├─ Features: Eye icon, validation pill
├─ Props: value, onChange, showEye, showValidation, isValid
└─ Used by: Login, NewPassword (×2)
```

---

## 🛡️ Security Layers

```
┌─────────────────────────────────────────────────────────┐
│                    User Interface                       │
│  • Client-side validation                              │
│  • Password visibility toggle                          │
│  • Loading states prevent double-submit                │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│                  Route Guards                           │
│  • AuthGate checks auth on root                        │
│  • ProtectedRoute prevents unauthorized access         │
│  • GuestRoute prevents authenticated users from auth    │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│               AWS Amplify Client                        │
│  • SRP (Secure Remote Password) protocol               │
│  • Password never sent in plain text                   │
│  • Automatic token management                          │
│  • Token refresh handling                              │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│                AWS Cognito                              │
│  • User pool password policy enforcement               │
│  • MFA support (optional)                              │
│  • OTP generation and validation                       │
│  • Token issuance and verification                     │
│  • Rate limiting                                       │
└──────────────────────┬──────────────────────────────────┘
                       │
┌──────────────────────▼──────────────────────────────────┐
│              Backend API (Optional)                     │
│  • JWT validation                                      │
│  • Authorization checks                                │
│  • CORS configuration                                  │
└─────────────────────────────────────────────────────────┘
```

---

## 📱 Password Requirements Validation

### Real-time Feedback

```
User types: "pass"
┌─────────────────────────────────────┐
│ Password Requirements               │
├─────────────────────────────────────┤
│ × Minimum 8 characters              │ ← FAIL (only 4)
│ × At least 1 uppercase letter (A–Z) │ ← FAIL
│ ✓ At least 1 lowercase letter (a–z) │ ← PASS
│ × At least 1 number (0–9)           │ ← FAIL
│ × At least 1 special character      │ ← FAIL
│ ✓ No spaces allowed                 │ ← PASS
└─────────────────────────────────────┘

User types: "Password123!"
┌─────────────────────────────────────┐
│ Password Requirements               │
├─────────────────────────────────────┤
│ ✓ Minimum 8 characters              │ ← PASS (12 chars)
│ ✓ At least 1 uppercase letter (A–Z) │ ← PASS (P)
│ ✓ At least 1 lowercase letter (a–z) │ ← PASS (assword)
│ ✓ At least 1 number (0–9)           │ ← PASS (123)
│ ✓ At least 1 special character      │ ← PASS (!)
│ ✓ No spaces allowed                 │ ← PASS
└─────────────────────────────────────┘
      All requirements met! ✅
```

---

## 🎨 UI States

### Login Page States

```
┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│   Initial   │───▶│   Loading   │───▶│   Success   │
│             │    │             │    │             │
│ [Login btn] │    │ [Spinner]   │    │ [Redirect]  │
└─────────────┘    └─────────────┘    └─────────────┘
       │
       │ Error
       ▼
┌─────────────┐
│    Error    │
│             │
│ [Error msg] │
│ [Retry]     │
└─────────────┘
```

### Password Reset States

```
Step 1: Request Reset
┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│   Initial   │───▶│ Sending OTP │───▶│ OTP Sent    │
│ [Enter]     │    │ [Spinner]   │    │ [Navigate]  │
│ [email]     │    │             │    │             │
└─────────────┘    └─────────────┘    └─────────────┘
       │
       │ Error
       ▼
┌─────────────┐
│    Error    │
│ [Error msg] │
│ [Retry]     │
└─────────────┘

Step 2: Confirm Reset
┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│   Initial   │───▶│ Validating  │───▶│ Submitting  │───▶│   Success   │
│ [Enter OTP] │    │ [Checking]  │    │ [Spinner]   │    │ [Modal]     │
│ [Enter pwd] │    │ [Password]  │    │             │    │ [To login]  │
└─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
       │                                     │
       │ Validation Error                   │ API Error
       ▼                                     ▼
┌─────────────┐                        ┌─────────────┐
│    Error    │                        │    Error    │
│ [Field err] │                        │ [API err]   │
│ [Fix input] │                        │ [Retry]     │
└─────────────┘                        └─────────────┘
```

---

## 📊 State Management Flow

### Redux Store Updates

```
User Login
    │
    ▼
dispatch(startLoadingUsers())
    │
    ▼
state.loadingUsers = true
    │
    ▼
API Call: GET /users
    │
    ├─ Success
    │   │
    │   ▼
    │  Parse & Normalize Data
    │   │
    │   ▼
    │  dispatch(setUsers(mapped))
    │   │
    │   ▼
    │  state.users = [...normalized users]
    │  state.featureAccessByUserId = {...}
    │  state.assetAccessByUserId = {...}
    │  state.loadingUsers = false
    │
    └─ Error
        │
        ▼
       dispatch(setUsersError(message))
        │
        ▼
       state.usersError = message
       state.loadingUsers = false
```

---

**Visual Summary Version**: 1.0  
**Last Updated**: 2025-11-27  
**For Full Documentation**: See `AUTH_USER_JOURNEY.md`
