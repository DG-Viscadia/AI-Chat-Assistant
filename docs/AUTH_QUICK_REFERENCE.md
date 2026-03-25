# Authentication Quick Reference Guide

## 🔐 Key Files at a Glance

### Configuration
- **`src/api/amplifyConfig.js`** - AWS Amplify setup with Cognito
- **`.env`** - Environment variables (region, user pool ID, client ID)

### Pages
- **`src/pages/Login.jsx`** - Main login page
- **`src/pages/ResetPassword.jsx`** - Password reset request (step 1)
- **`src/pages/NewPassword.jsx`** - Password reset confirmation (step 2)

### API Functions
- **`src/api/auth.js`** - Login, logout, current user, get access token
- **`src/api/authReset.js`** - Start password reset, complete password reset

### Route Guards
- **`src/routes/AuthGate.jsx`** - Root route auth check
- **`src/routes/ProtectedRoute.jsx`** - Wrapper for protected routes
- **`src/routes/GuestRoute.jsx`** - Wrapper for guest-only routes
- **`src/routes/AppRoutes.jsx`** - All route definitions

### Shared Components
- **`src/components/LandingParent.jsx`** - Auth page layout wrapper
- **`src/components/PasswordInput.jsx`** - Password field with toggle

### State Management
- **`src/store/users.store.js`** - Redux slice for user data

---

## 🚀 Common Tasks

### Add a New Protected Route
```javascript
// In src/routes/AppRoutes.jsx
<Route 
  path="/new-page" 
  element={<ProtectedRoute><NewPage /></ProtectedRoute>} 
/>
```

### Add a New Guest-Only Route
```javascript
// In src/routes/AppRoutes.jsx
<Route 
  path="/signup" 
  element={<GuestRoute><Signup /></GuestRoute>} 
/>
```

### Check if User is Authenticated
```javascript
import { currentUser } from '../api/auth';

const user = await currentUser();
if (user) {
  console.log('Authenticated:', user.username);
} else {
  console.log('Not authenticated');
}
```

### Get Access Token for API Call
```javascript
import { getAccessToken } from '../api/auth';

const token = await getAccessToken();
const response = await fetch(API_ENDPOINT, {
  headers: {
    'Authorization': `Bearer ${token}`
  }
});
```

### Logout User
```javascript
import { logout } from '../api/auth';
import { useNavigate } from 'react-router-dom';

const navigate = useNavigate();

const handleLogout = async () => {
  await logout();
  navigate('/login');
};
```

---

## 📋 Login Flow Summary

```
1. User visits "/" 
   → AuthGate checks auth
   → Redirects to /login (if not authenticated)

2. User enters username & password
   → Click "Login"
   → Validate inputs

3. Call login(username, password)
   → AWS Cognito SRP authentication
   → Success: Get access token
   → Dispatch fetchUsers()
   → Navigate to /home

4. Protected routes check auth
   → ProtectedRoute verifies user
   → Shows page content or redirects to /login
```

---

## 🔄 Password Reset Flow Summary

```
Step 1: Reset Request
------------------------------------------
1. User clicks "Forgot Password?" on login
   → Navigate to /reset-password

2. User enters email
   → Click "Submit"
   → Call startForgotPassword(email)
   → AWS Cognito sends OTP to email
   → Store email in sessionStorage
   → Navigate to /new-password

Step 2: Reset Confirmation
------------------------------------------
1. User enters 6-digit OTP from email
2. User enters new password (with requirements)
3. User re-enters password to confirm
   → Click "Submit"
   → Validate OTP format (6 digits)
   → Validate password requirements
   → Validate password match
   → Call completeForgotPassword(email, otp, newPassword)
   → Success: Show modal
   → Click "Back to Login"
   → Navigate to /login
```

---

## ✅ Password Requirements Checklist

```
✓ Minimum 8 characters
✓ At least 1 uppercase letter (A–Z)
✓ At least 1 lowercase letter (a–z)
✓ At least 1 number (0–9)
✓ At least 1 special character (! @ # $ % ^ & *)
✓ No spaces allowed
```

---

## 🛠️ API Function Reference

### auth.js

```javascript
// Login
await login(username, password);

// Logout
await logout();

// Get current user
const user = await currentUser();
// Returns: { username, userId, signInDetails } or null

// Get access token
const token = await getAccessToken();
// Returns: JWT string or null
```

### authReset.js

```javascript
// Start password reset (sends OTP)
await startForgotPassword(email);

// Complete password reset (verify OTP + set new password)
await completeForgotPassword(email, otp, newPassword);
```

---

## 🌐 Environment Variables

Required in `.env`:

```env
VITE_AWS_REGION=us-east-1
VITE_COGNITO_USER_POOL_ID=us-east-1_XXXXXXXXX
VITE_COGNITO_APP_CLIENT_ID=XXXXXXXXXXXXXXXXXXXXXXXXXX
VITE_USERS_ENDPOINT=https://your-api.execute-api.us-east-1.amazonaws.com/default
```

Access in code:
```javascript
const region = import.meta.env.VITE_AWS_REGION;
```

---

## ⚠️ Common Error Codes

### Login Errors
| Error Code | Meaning | User Action |
|-----------|---------|-------------|
| `UserNotFoundException` | User doesn't exist | Check username |
| `NotAuthorizedException` | Wrong password | Re-enter password |
| `UserNotConfirmedException` | Email not verified | Check email for verification link |
| `PasswordResetRequiredException` | Must reset password | Use "Forgot Password?" |
| `TooManyRequestsException` | Rate limited | Wait and try again |

### Password Reset Errors
| Error Code | Meaning | User Action |
|-----------|---------|-------------|
| `CodeMismatchException` | Wrong OTP | Re-enter 6-digit code |
| `ExpiredCodeException` | OTP expired | Request new code |
| `InvalidPasswordException` | Password doesn't meet requirements | Check requirements |
| `LimitExceededException` | Too many attempts | Wait before retrying |

---

## 🔍 Debugging Tips

### Check Authentication Status
```javascript
// In browser console
import { getCurrentUser } from 'aws-amplify/auth';
const user = await getCurrentUser();
console.log('User:', user);
```

### Check Tokens in localStorage
```javascript
// In browser console
Object.keys(localStorage).filter(k => k.includes('Cognito'))
```

### View Redux State
```javascript
// In browser console (if Redux DevTools installed)
// Check the "users" slice for user data
```

### Network Tab
- Check for CORS errors on API calls
- Verify Authorization header is present
- Check response status codes (200, 401, 403, 404, etc.)

---

## 📦 Component Props Reference

### LandingParent
```jsx
<LandingParent 
  maxWidth={520}      // Optional: max width in px
  dimRight={false}    // Optional: dim background for modals
>
  {children}
</LandingParent>
```

### PasswordInput
```jsx
<PasswordInput
  value={password}
  onChange={(e) => setPassword(e.target.value)}
  placeholder="Password"
  showEye={true}           // Show/hide toggle button
  showValidation={false}   // Show validation pill (✓/×)
  isValid={false}          // Validation state
  autoComplete="current-password"
  disabled={false}
/>
```

---

## 🎯 Route Guard Decision Tree

```
Is route supposed to be public (login, reset, contact)?
├─ YES → No guard needed (or use GuestRoute if should redirect when authenticated)
└─ NO → Use ProtectedRoute

Does route require authentication?
├─ YES → Use ProtectedRoute
└─ NO → Use GuestRoute (login, signup, etc.)

Is this the root "/" route?
└─ Use AuthGate (checks auth and redirects accordingly)
```

---

## 📊 User Data Flow

```
Login Success
  ↓
Get Access Token
  ↓
Fetch Users from API
  ↓
Normalize Cognito Data
  ↓
Store in Redux (users.store.js)
  ↓
Build Feature/Asset Access Maps
  ↓
Available Throughout App
```

---

## 🔄 Session Management

### Where Tokens are Stored
```
localStorage
  └─ CognitoIdentityServiceProvider.<userPoolId>.<username>.accessToken
  └─ CognitoIdentityServiceProvider.<userPoolId>.<username>.idToken
  └─ CognitoIdentityServiceProvider.<userPoolId>.<username>.refreshToken
```

### Token Lifecycle
```
1. Login → Tokens created and stored
2. API Call → Access token attached to request
3. Token Expires → Refresh token used to get new access token
4. Logout → All tokens cleared
```

### Session Persistence
- Tokens survive page refresh
- Tokens persist across browser tabs
- Logout clears all tokens
- Tokens expire after configured duration (default: 1 hour)

---

## 🚨 Troubleshooting Checklist

### Login Not Working
- [ ] Check environment variables are set
- [ ] Verify Cognito User Pool ID and Client ID
- [ ] Check user exists in Cognito console
- [ ] Verify user's email is verified
- [ ] Check network tab for CORS errors
- [ ] Verify password meets requirements

### Password Reset Not Working
- [ ] Check email is verified in Cognito
- [ ] Check email inbox (and spam folder)
- [ ] Verify OTP entered correctly (6 digits, no spaces)
- [ ] Check password meets all requirements
- [ ] Verify passwords match
- [ ] Check OTP hasn't expired (valid for 24 hours)

### Protected Routes Redirecting
- [ ] Verify user is logged in (check localStorage for tokens)
- [ ] Check getCurrentUser() returns a user
- [ ] Verify ProtectedRoute is wrapping the route
- [ ] Check console for errors

### API Calls Failing
- [ ] Check access token is present
- [ ] Verify API endpoint URL is correct
- [ ] Check CORS configuration on API Gateway
- [ ] Verify token is valid (not expired)
- [ ] Check Authorization header format: `Bearer <token>`

---

## 📚 Related Documentation

- **AWS Amplify Docs**: https://docs.amplify.aws/
- **AWS Cognito Docs**: https://docs.aws.amazon.com/cognito/
- **React Router Docs**: https://reactrouter.com/
- **Redux Toolkit Docs**: https://redux-toolkit.js.org/

---

## 🎓 Best Practices

### Security
- ✅ Always use HTTPS in production
- ✅ Never commit `.env` file to Git
- ✅ Validate user input on both client and server
- ✅ Use route guards for all protected routes
- ✅ Clear tokens on logout
- ✅ Handle token expiration gracefully

### User Experience
- ✅ Show loading states during async operations
- ✅ Provide clear, actionable error messages
- ✅ Disable form inputs during submission
- ✅ Auto-focus first input field
- ✅ Support keyboard navigation
- ✅ Provide visual feedback for validation

### Code Quality
- ✅ Keep authentication logic centralized
- ✅ Reuse components (LandingParent, PasswordInput)
- ✅ Handle errors consistently
- ✅ Use TypeScript or PropTypes for type safety
- ✅ Write tests for critical auth flows
- ✅ Document complex logic

---

**Quick Reference Version**: 1.0  
**Last Updated**: 2025-11-27  
**For Full Documentation**: See `AUTH_USER_JOURNEY.md`
