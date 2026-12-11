import type { SessionClaims } from '../utils/jwt.js';

declare global {
   namespace Express {
      interface Request {
         auth?: SessionClaims;
      }
   }
}

export {};
