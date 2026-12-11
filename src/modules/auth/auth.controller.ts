import type { RequestHandler } from 'express';
import { ApiError } from '../../utils/api-error.js';
import {
   clearAuthCookies,
   REFRESH_COOKIE,
   setAuthCookies,
} from '../../utils/cookies.js';
import { ApiResponse } from '../../utils/api-response.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { authService } from './auth.service.js';
import type {
   ChangePasswordInput,
   EmailInput,
   ForgotPasswordInput,
   LoginInput,
   RefreshInput,
   RegisterInput,
   ResetPasswordInput,
   VerifyEmailInput,
} from './auth.validation.js';

function userId(req: Parameters<RequestHandler>[0]): string {
   if (!req.auth) throw new ApiError(401, 'Authentication required');
   return req.auth.userId;
}



// 1. Register a user and send an email verification link.
export const register: RequestHandler = asyncHandler(async (req, res) => {
   const data = await authService.register(req.body as RegisterInput);
   ApiResponse(
      res,
      'Registration successful. Check your email to verify your account.',
      data,
      201
   );
});


// 2. Verify the user's email address with the token they received.
export const verifyEmail: RequestHandler = asyncHandler(async (req, res) => {
   await authService.verifyEmail(req.body as VerifyEmailInput);
   ApiResponse(res, 'Email verified successfully', {});
});

// 3. Send another verification email when the account is still unverified.
export const resendVerification: RequestHandler = asyncHandler(async (req, res) => {
   await authService.resendVerification(req.body as EmailInput);
   ApiResponse(
      res,
      'If the account is unverified, a verification email will be sent shortly',
      {}
   );
});

// 4. Sign the user in and set the session cookies.
export const login: RequestHandler = asyncHandler(async (req, res) => {
   const result = await authService.login(req.body as LoginInput);
   setAuthCookies(res, result.accessToken, result.refreshToken);
   ApiResponse(res, 'Login successful', { user: result.user });
});

// 5. Refresh the current session and replace its cookies.
export const refresh: RequestHandler = asyncHandler(async (req, res) => {
   const cookieToken = req.cookies?.[REFRESH_COOKIE];
   const input = req.body as RefreshInput;
   const result = await authService.refresh(input, cookieToken);
   setAuthCookies(res, result.accessToken, result.refreshToken);
   const data =
      !cookieToken && input.token
         ? {
              accessToken: result.accessToken,
              refreshToken: result.refreshToken,
              tokenType: 'Bearer',
           }
         : {};
   ApiResponse(res, 'Session refreshed successfully', data);
});

// 6. Return the signed-in user's profile.
export const me: RequestHandler = asyncHandler(async (req, res) => {
   ApiResponse(res, 'User fetched successfully', await authService.me(userId(req)));
});

// 7. End the current session and clear its cookies.
export const logout: RequestHandler = asyncHandler(async (req, res) => {
   await authService.logout(req.cookies?.[REFRESH_COOKIE]);
   clearAuthCookies(res);
   ApiResponse(res, 'Logout successful', {});
});

// 8. Send a password reset link if the email belongs to an account.
export const forgotPassword: RequestHandler = asyncHandler(async (req, res) => {
   const message = await authService.forgotPassword(
      req.body as ForgotPasswordInput
   );
   ApiResponse(res, message, {});
});

// 9. Save a new password using the reset token.
export const resetPassword: RequestHandler = asyncHandler(async (req, res) => {
   await authService.resetPassword(req.body as ResetPasswordInput);
   ApiResponse(
      res,
      'Password reset successfully. Log in with your new password.',
      {}
   );
});

// 10. Change the signed-in user's password and end their sessions.
export const changePassword: RequestHandler = asyncHandler(async (req, res) => {
   await authService.changePassword(
      userId(req),
      req.body as ChangePasswordInput
   );
   clearAuthCookies(res);
   ApiResponse(res, 'Password changed. Please log in again.', {});
});
