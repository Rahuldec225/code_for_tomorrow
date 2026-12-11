import { z } from 'zod';

const password = z
   .string()
   .min(8)
   .max(72)
   .refine(
      (value) => Buffer.byteLength(value, 'utf8') <= 72,
      'Password must be at most 72 bytes'
   )
   .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d]).+$/,
      'Password must include lower and upper case letters, a number, and a symbol'
   );
const existingPassword = z
   .string()
   .min(1)
   .max(72)
   .refine(
      (value) => Buffer.byteLength(value, 'utf8') <= 72,
      'Password must be at most 72 bytes'
   );
const email = z.email().max(254).trim().toLowerCase();

export const registerSchema = z.object({
   name: z.string().trim().min(1).max(80),
   email,
   password,
});
export const verifyEmailSchema = z.object({
   token: z.string().min(20).max(200),
});
export const resendVerificationSchema = z.object({ email });
export const loginSchema = z.object({ email, password: existingPassword });
export const refreshSchema = z
   .object({ token: z.string().min(20).max(200).optional() })
   .default({});
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({
   token: z.string().min(20).max(200),
   newPassword: password,
});
export const changePasswordSchema = z.object({
   currentPassword: existingPassword,
   newPassword: password,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type EmailInput = z.infer<typeof resendVerificationSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
