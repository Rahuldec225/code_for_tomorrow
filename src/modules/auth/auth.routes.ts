import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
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
   
   validateBody(registerSchema),
   controller.register
);
authRoutes.post(
   '/verify-email',
   
   validateBody(verifyEmailSchema),
   controller.verifyEmail
);
authRoutes.post(
   '/resend-verification-email',
   
   validateBody(resendVerificationSchema),
   controller.resendVerification
);
authRoutes.post(
   ['/login', '/login/'],
   
   validateBody(loginSchema),
   controller.login
);
authRoutes.post(
   '/refresh-token',
   
   validateBody(refreshSchema),
   controller.refresh
);
authRoutes.get('/me', authenticate, controller.me);
authRoutes.post('/logout', controller.logout);
authRoutes.post(
   '/forgot-password',
   
   validateBody(forgotPasswordSchema),
   controller.forgotPassword
);
authRoutes.post(
   '/reset-password',
   
   validateBody(resetPasswordSchema),
   controller.resetPassword
);
authRoutes.post(
   '/create-new-password',
   
   authenticate,
   validateBody(changePasswordSchema),
   controller.changePassword
);
