import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';
import { durationMilliseconds } from './duration.js';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

function cookieOptions(path: string, maxAge: number): CookieOptions {
   return {
      httpOnly: true,
      secure: env.NODE_ENV === 'production',
      sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
      domain: env.COOKIE_DOMAIN,
      path,
      maxAge,
   };
}

export function setAuthCookies(
   res: Response,
   accessToken: string,
   refreshToken: string
): void {
   res.cookie(
      ACCESS_COOKIE,
      accessToken,
      cookieOptions('/api', durationMilliseconds(env.ACCESS_TOKEN_EXPIRES_IN))
   );
   res.cookie(
      REFRESH_COOKIE,
      refreshToken,
      cookieOptions(
         '/api/auth',
         durationMilliseconds(env.REFRESH_TOKEN_EXPIRES_IN)
      )
   );
}

export function clearAuthCookies(res: Response): void {
   res.clearCookie(ACCESS_COOKIE, cookieOptions('/api', 0));
   res.clearCookie(REFRESH_COOKIE, cookieOptions('/api/auth', 0));
}
