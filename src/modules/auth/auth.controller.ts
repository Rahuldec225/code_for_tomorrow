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

export const register: RequestHandler = asyncHandler(async (req, res) => {
   const data = await authService.register(req.body as RegisterInput);
   ApiResponse(
      res,
      'Registration successful. Check your email to verify your account.',
      data,
      201
   );
});

export const verifyEmail: RequestHandler = asyncHandler(async (req, res) => {
   await authService.verifyEmail(req.body as VerifyEmailInput);
   ApiResponse(res, 'Email verified successfully', {});
});

export const resendVerification: RequestHandler = asyncHandler(async (req, res) => {
   await authService.resendVerification(req.body as EmailInput);
   ApiResponse(
      res,
      'If the account is unverified, a verification email will be sent shortly',
      {}
   );
});

export const login: RequestHandler = asyncHandler(async (req, res) => {
   const result = await authService.login(req.body as LoginInput);
   setAuthCookies(res, result.accessToken, result.refreshToken);
   ApiResponse(res, 'Login successful', { user: result.user });
});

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

export const me: RequestHandler = asyncHandler(async (req, res) => {
   ApiResponse(res, 'User fetched successfully', await authService.me(userId(req)));
});

export const logout: RequestHandler = asyncHandler(async (req, res) => {
   await authService.logout(req.cookies?.[REFRESH_COOKIE]);
   clearAuthCookies(res);
   ApiResponse(res, 'Logout successful', {});
});

export const forgotPassword: RequestHandler = asyncHandler(async (req, res) => {
   const message = await authService.forgotPassword(
      req.body as ForgotPasswordInput
   );
   ApiResponse(res, message, {});
});

export const resetPassword: RequestHandler = asyncHandler(async (req, res) => {
   await authService.resetPassword(req.body as ResetPasswordInput);
   ApiResponse(
      res,
      'Password reset successfully. Log in with your new password.',
      {}
   );
});

export const changePassword: RequestHandler = asyncHandler(async (req, res) => {
   await authService.changePassword(
      userId(req),
      req.body as ChangePasswordInput
   );
   clearAuthCookies(res);
   ApiResponse(res, 'Password changed. Please log in again.', {});
});
