// import type { RequestHandler } from 'express';
// import { env } from '../config/env.js';
// import { ApiError } from '../utils/api-error.js';

// // CSRF defence: browsers send Origin on cross-origin writes. Postman sends none.
// export const checkOrigin: RequestHandler = (req, _res, next) => {
//    const origin = req.get('origin');
//    const isRead = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
//    if (!isRead && origin && origin !== env.CLIENT_URL) {
//       return next(new ApiError(403, 'Origin not allowed'));
//    }
//    next();
// };
