// src/api/authReset.js
import { resetPassword, confirmResetPassword } from 'aws-amplify/auth';

/** Step 1: initiate reset (sends OTP to verified channel, usually email) */
export async function startForgotPassword(username) {
  const out = await resetPassword({ username });
  // out.nextStep.resetPasswordStep === "CONFIRM_RESET_PASSWORD_WITH_CODE"
  return out;
}

/** Step 2: confirm reset with code + new password */
export async function completeForgotPassword(username, confirmationCode, newPassword) {
  await confirmResetPassword({ username, confirmationCode, newPassword });
}
