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
      201,
      'Registration successful. Check your email or use the verification token in the response.',
      data,
      res,
   );
});


         // 2. Verify the user's email address with the token they received.
export const verifyEmail: RequestHandler = asyncHandler(async (req, res) => {
   await authService.verifyEmail(req.body as VerifyEmailInput);
   ApiResponse(200, 'Email verified successfully', {}, res);
});




// 3. Send another verification email when the account is still unverified.
export const resendVerification: RequestHandler = asyncHandler(async (req, res) => {
   const data = await authService.resendVerification(req.body as EmailInput);
   ApiResponse(
      200,
      'If the account is unverified, its verification token is included in the response.',
      data,
      res
   );
});


// 4. Sign the user in and set the session cookies.
export const login: RequestHandler = asyncHandler(async (req, res) => {
   const result = await authService.login(req.body as LoginInput);
   setAuthCookies(res, result.accessToken, result.refreshToken);
   ApiResponse(200, 'Login successful', { user: result.user }, res);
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
   ApiResponse(200, 'Session refreshed successfully', data, res);
});




// 6. Return the signed-in user's profile.

export const me: RequestHandler = asyncHandler(async (req, res) => {
   ApiResponse(
      200,
      'User fetched successfully',
      await authService.me(userId(req)),
      res
   );
});

    // 7. End the current session and clear its cookies.

export const logout: RequestHandler = asyncHandler(async (req, res) => {
   await authService.logout(req.cookies?.[REFRESH_COOKIE]);
   clearAuthCookies(res);
   ApiResponse(200, 'Logout successful', {}, res);
});




      // 8. Send a password reset link if the email belongs to an account.
export const forgotPassword: RequestHandler = asyncHandler(async (req, res) => {
   const message = await authService.forgotPassword(
      req.body as ForgotPasswordInput
   );
   ApiResponse(200, message, {}, res);
});




// 9. Save a new password using the reset token.
export const resetPassword: RequestHandler = asyncHandler(async (req, res) => {
   await authService.resetPassword(req.body as ResetPasswordInput);
   ApiResponse(
      200,
      'Password reset successfully. Log in with your new password.',
      {},
      res
   );
});




       // 10. Change the signed-in user's password and end their sessions.
export const changePassword: RequestHandler = asyncHandler(async (req, res) => {
   await authService.changePassword(
      userId(req),
      req.body as ChangePasswordInput
   );
   clearAuthCookies(res);
   ApiResponse(200, 'Password changed. Please log in again.', {}, res);
});
