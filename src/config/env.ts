import 'dotenv/config';
import { z } from 'zod';

const text = z.string().min(1);
const duration = z
   .string()
   .regex(/^\d+[smhd]$/, 'Use a value such as 15m or 7d')
   .refine(
      (value) => Number.parseInt(value, 10) > 0,
      'Duration must be greater than zero'
   );

const schema = z
   .object({
      NODE_ENV: z.enum(['development', 'production']).default('development'),
      PORT: z.coerce.number().int().positive().default(4000),
      CLIENT_URL: z
         .url()
         .refine(
            (value) => ['http:', 'https:'].includes(new URL(value).protocol),
            'CLIENT_URL must use http or https'
         )
         .transform((value) => new URL(value).origin),
      DATABASE_URL: text,
      ACCESS_TOKEN_SECRET: z.string().min(32),
      ACCESS_TOKEN_EXPIRES_IN: duration.default('15m'),
      REFRESH_TOKEN_SECRET: z.string().min(32),
      REFRESH_TOKEN_EXPIRES_IN: duration.default('7d'),
      EMAIL_VERIFICATION_EXPIRES_IN: duration.default('24h'),
      PASSWORD_RESET_EXPIRES_IN: duration.default('30m'),
      EMAIL_HOST: text,
      EMAIL_PORT: z.coerce.number().int().positive(),
      EMAIL_USER: text,
      EMAIL_PASSWORD: text,
      EMAIL_FROM: text,
      FIREBASE_PROJECT_ID: text,
      FIREBASE_CLIENT_EMAIL: z.email(),
      FIREBASE_PRIVATE_KEY: text.transform((value) =>
         value.replace(/\\n/g, '\n')
      ),
      COOKIE_DOMAIN: z
         .string()
         .trim()
         .transform((value) => value || undefined)
         .optional(),
   })
   .superRefine((values, context) => {
      if (values.ACCESS_TOKEN_SECRET === values.REFRESH_TOKEN_SECRET) {
         context.addIssue({
            code: 'custom',
            path: ['REFRESH_TOKEN_SECRET'],
            message: 'Use a separate secret for refresh tokens',
         });
      }
   });

export const env = schema.parse(process.env);
