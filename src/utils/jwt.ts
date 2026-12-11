import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.js';

const claims = z.object({
   userId: z.string().uuid(),
   sessionId: z.string().uuid(),
});
export type SessionClaims = z.infer<typeof claims>;

export function signAccessToken(payload: SessionClaims): string {
   return jwt.sign(payload, env.ACCESS_TOKEN_SECRET, {
      algorithm: 'HS256',
      expiresIn: env.ACCESS_TOKEN_EXPIRES_IN as SignOptions['expiresIn'],
      jwtid: randomUUID(),
   });
}

export function signRefreshToken(payload: SessionClaims): string {
   return jwt.sign(payload, env.REFRESH_TOKEN_SECRET, {
      algorithm: 'HS256',
      expiresIn: env.REFRESH_TOKEN_EXPIRES_IN as SignOptions['expiresIn'],
      jwtid: randomUUID(),
   });
}

function verify(token: string, secret: string): SessionClaims {
   const value = jwt.verify(token, secret, {
      algorithms: ['HS256'],
   }) as JwtPayload;
   const result = claims.safeParse(value);
   if (!result.success) throw new Error('Invalid token claims');
   return result.data;
}

export const verifyAccessToken = (token: string): SessionClaims =>
   verify(token, env.ACCESS_TOKEN_SECRET);
export const verifyRefreshToken = (token: string): SessionClaims =>
   verify(token, env.REFRESH_TOKEN_SECRET);

export function tokenExpiry(token: string): Date {
   const payload = jwt.decode(token) as JwtPayload | null;
   if (!payload?.exp) throw new Error('Token expiration is missing');
   return new Date(payload.exp * 1000);
}
