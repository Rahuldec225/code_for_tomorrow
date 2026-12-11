import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '../generated/prisma/client.js';
import { ApiError } from '../utils/api-error.js';

export const notFound: RequestHandler = (_req, _res, next) => {
   next(new ApiError(404, 'Route not found'));
};

function toApiError(error: unknown): ApiError {
   if (error instanceof ApiError) return error;
   if (error instanceof ZodError) {
      const issues = error.issues.map((i) => ({
         field: i.path.join('.'),
         message: i.message,
      }));
      return new ApiError(400, 'Validation failed', issues);
   }
   if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002')
         return new ApiError(409, 'Record already exists');
      if (error.code === 'P2025') return new ApiError(404, 'Record not found');
      if (error.code === 'P2003')
         return new ApiError(409, 'Related record constraint failed');
      if (error.code === 'P2024')
         return new ApiError(503, 'Database is temporarily unavailable');
      if (error.code === 'P2028')
         return new ApiError(
            503,
            'Database is busy. Please try again shortly.'
         );
   }
   if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
   ) {
      if (
         [
            'firestore/unavailable',
            'unavailable',
            'ECONNREFUSED',
            'ETIMEDOUT',
         ].includes(error.code)
      ) {
         return new ApiError(
            503,
            'A required data service is temporarily unavailable'
         );
      }
   }
   if (error instanceof SyntaxError && 'body' in error)
      return new ApiError(400, 'Invalid JSON');
   console.error(error);
   return new ApiError(500, 'Something went wrong');
}

export const errorHandler: ErrorRequestHandler = (
   error: unknown,
   _req,
   res,
   _next
) => {
   const { status, message, errors } = toApiError(error);
   res.status(status).json({ success: false, message, errors });
};
