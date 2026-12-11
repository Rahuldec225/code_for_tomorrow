import { env } from '../../config/env.js';
import { ApiError } from '../../utils/api-error.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import {
   createOpaqueToken,
   createSessionId,
   hashToken,
} from '../../utils/token.js';
import {
   sendPasswordResetEmail,
   sendVerificationEmail,
} from '../../utils/email.js';
import {
   signAccessToken,
   signRefreshToken,
   tokenExpiry,
   verifyRefreshToken,
} from '../../utils/jwt.js';
import { durationMilliseconds } from '../../utils/duration.js';
import { authRepository } from './auth.repository.js';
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

const genericAuthMessage =
   'If the account can receive this email, instructions will be sent shortly.';
const dummyPasswordHash = hashPassword(createOpaqueToken());

function logEmailFailure(context: string, error: unknown): void {
   if (error && typeof error === 'object') {
      const details = error as {
         message?: unknown;
         code?: unknown;
         command?: unknown;
         responseCode?: unknown;
         response?: unknown;
      };
      console.error(context, {
         message: details.message,
         code: details.code,
         command: details.command,
         responseCode: details.responseCode,
         response: details.response,
      });
      return;
   }
   console.error(context, String(error));
}

function toSession(userId: string, sessionId: string) {
   const claims = { userId, sessionId };
   const accessToken = signAccessToken(claims);
   const refreshToken = signRefreshToken(claims);
   return { accessToken, refreshToken, expiresAt: tokenExpiry(refreshToken) };
}

async function deliver(action: () => Promise<void>): Promise<void> {
   try {
      await action();
   } catch (error) {
      logEmailFailure('Registration verification email failed:', error);
   }
}

export const authService = {

   // 1. Create the account and send its email verification link.
   async register(input: RegisterInput) {
      if (await authRepository.findUserByEmail(input.email))
         throw new ApiError(409, 'An account with this email already exists');
      
      const rawToken = createOpaqueToken();

      const passwordHash = await hashPassword(input.password);

      const expiresAt = new Date(
         Date.now() + durationMilliseconds(env.EMAIL_VERIFICATION_EXPIRES_IN)
      );

      const user = await authRepository.registerUser({
         name: input.name,
         email: input.email,
         password: passwordHash,
         tokenHash: hashToken(rawToken),
         expiresAt,
      });
      // await deliver(() =>
      //    sendVerificationEmail(user.email, user.name, rawToken)
      // );
      return {
         id: user.id,
         name: user.name,
         email: user.email,
         isEmailVerified: user.isEmailVerified,
         createdAt: user.createdAt,
         token: rawToken,
      };
   },


   // 2. Mark the account as verified when its email token is valid.
   async verifyEmail(input: VerifyEmailInput) {
      const consumed = await authRepository.consumeVerification(
         hashToken(input.token)
      );
      if (!consumed)
         throw new ApiError(400, 'Verification token is invalid or expired');
   },

   // 3. Create a fresh verification token and try sending it by email.
   async resendVerification(input: EmailInput) {
      const user = await authRepository.findUserByEmail(input.email);
      if (user && !user.isEmailVerified) {
         const rawToken = createOpaqueToken();
         const expiresAt = new Date(
            Date.now() + durationMilliseconds(env.EMAIL_VERIFICATION_EXPIRES_IN)
         );
         await authRepository.createVerification(
            user.id,
            hashToken(rawToken),
            expiresAt
         );
         try {
            await sendVerificationEmail(user.email, user.name, rawToken);
         } catch (error) {
            logEmailFailure('Verification email resend failed:', error);
         }
         return { token: rawToken };
      }
      return { token: null };
   },

   // 4. Check credentials, require a verified email, and create a session.
   async login(input: LoginInput) {
      const user = await authRepository.findUserByEmail(input.email);
      const passwordMatches = await verifyPassword(
         input.password,
         user?.password ?? (await dummyPasswordHash)
      );
      if (!user || !passwordMatches)
         throw new ApiError(401, 'Email or password is incorrect');
      if (!user.isEmailVerified)
         throw new ApiError(403, 'Verify your email before logging in');
      const sessionId = createSessionId();
      const tokens = toSession(user.id, sessionId);
      await authRepository.createSession({
         userId: user.id,
         sessionId,
         refreshTokenHash: hashToken(tokens.refreshToken),
         expiresAt: tokens.expiresAt,
      });
      return {
         user: {
            id: user.id,
            name: user.name,
            email: user.email,
            isEmailVerified: user.isEmailVerified,
            createdAt: user.createdAt,
         },
         ...tokens,
      };
   },

   // 5. Validate and rotate the refresh token for this session.
   async refresh(input: RefreshInput, cookieToken?: string) {
      const token = cookieToken ?? input.token;
      if (!token) throw new ApiError(401, 'Refresh token is required');
      let claims;
      try {
         claims = verifyRefreshToken(token);
      } catch {
         throw new ApiError(401, 'Refresh token is invalid or expired');
      }
      const next = toSession(claims.userId, claims.sessionId);
      const result = await authRepository.rotateSessionSafely(
         claims.sessionId,
         claims.userId,
         hashToken(token),
         hashToken(next.refreshToken),
         next.expiresAt
      );
      if (result === 'reused')
         throw new ApiError(
            401,
            'Refresh token reuse detected; this session has been revoked'
         );
      if (result !== 'rotated')
         throw new ApiError(401, 'Refresh session is invalid or expired');
      return next;
   },

   // 6. Look up the profile shown to the signed-in user.
   async me(userId: string) {
      const user = await authRepository.findUserById(userId);
      if (!user) throw new ApiError(404, 'User not found');
      return user;
   },

   // 7. Revoke the session when a usable refresh token is present.
   async logout(refreshToken?: string) {
      if (!refreshToken) return;
      let claims;
      try {
         claims = verifyRefreshToken(refreshToken);
      } catch {
         // Logout remains idempotent for missing, expired, or malformed cookies.
         return;
      }
      await authRepository.revokeSession(claims.sessionId, claims.userId);
   },

   // 8. Create a reset token and send instructions without revealing account state.
   async forgotPassword(input: ForgotPasswordInput) {
      const user = await authRepository.findUserByEmail(input.email);
      if (user) {
         const rawToken = createOpaqueToken();
         const expiresAt = new Date(
            Date.now() + durationMilliseconds(env.PASSWORD_RESET_EXPIRES_IN)
         );
         await authRepository.createResetToken(
            user.id,
            hashToken(rawToken),
            expiresAt
         );
         try {
            await sendPasswordResetEmail(user.email, user.name, rawToken);
         } catch (error) {
            logEmailFailure('Password reset email failed:', error);
            /* Do not reveal account existence or mail state. */
         }
      }
      return genericAuthMessage;
   },

   // 9. Set the new password and consume the one-time reset token.
   async resetPassword(input: ResetPasswordInput) {
      const changed = await authRepository.consumePasswordReset(
         hashToken(input.token),
         await hashPassword(input.newPassword)
      );
      if (!changed)
         throw new ApiError(400, 'Password reset token is invalid or expired');
   },

   // 10. Check the current password, then update it and revoke sessions.
   async changePassword(userId: string, input: ChangePasswordInput) {
      const user = await authRepository.findUserCredentials(userId);
      if (
         !user ||
         !(await verifyPassword(input.currentPassword, user.password))
      )
         throw new ApiError(400, 'Current password is incorrect');
      await authRepository.changePasswordAndRevoke(
         userId,
         await hashPassword(input.newPassword)
      );
   },
};
