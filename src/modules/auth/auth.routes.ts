import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { authRateLimit } from '../../middlewares/rate-limit.middleware.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import * as controller from './auth.controller.js';
import {
   changePasswordSchema,
   forgotPasswordSchema,
   loginSchema,
   refreshSchema,
   registerSchema,
   resendVerificationSchema,
   resetPasswordSchema,
   verifyEmailSchema,
} from './auth.validation.js';

export const authRoutes = Router();

authRoutes.post(
   '/register',
   authRateLimit,
   validateBody(registerSchema),
   controller.register
);
authRoutes.post(
   '/verify-email',
   authRateLimit,
   validateBody(verifyEmailSchema),
   controller.verifyEmail
);
authRoutes.post(
   '/resend-verification-email',
   authRateLimit,
   validateBody(resendVerificationSchema),
   controller.resendVerification
);
authRoutes.post(
   ['/login', '/login/'],
   authRateLimit,
   validateBody(loginSchema),
   controller.login
);
authRoutes.post(
   '/refresh-token',
   authRateLimit,
   validateBody(refreshSchema),
   controller.refresh
);
authRoutes.get('/me', authenticate, controller.me);
authRoutes.post('/logout', controller.logout);
authRoutes.post(
   '/forgot-password',
   authRateLimit,
   validateBody(forgotPasswordSchema),
   controller.forgotPassword
);
authRoutes.post(
   '/reset-password',
   authRateLimit,
   validateBody(resetPasswordSchema),
   controller.resetPassword
);
authRoutes.post(
   '/create-new-password',
   authRateLimit,
   authenticate,
   validateBody(changePasswordSchema),
   controller.changePassword
);
