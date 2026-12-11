import type { RequestHandler } from 'express';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/api-error.js';
import { ACCESS_COOKIE } from '../utils/cookies.js';
import { verifyAccessToken } from '../utils/jwt.js';

export const authenticate: RequestHandler = async (req, _res, next) => {
   const token = req.cookies?.[ACCESS_COOKIE];
   if (typeof token !== 'string')
      return next(new ApiError(401, 'Authentication required'));
   let claims;
   try {
      claims = verifyAccessToken(token);
   } catch {
      return next(new ApiError(401, 'Invalid or expired access token'));
   }
   try {
      const session = await prisma.authToken.findFirst({
         where: {
            userId: claims.userId,
            sessionId: claims.sessionId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
         },
         select: { id: true },
      });
      if (!session)
         return next(new ApiError(401, 'Session is invalid or expired'));
      req.auth = claims;
      next();
   } catch (error) {
      next(error);
   }
};
