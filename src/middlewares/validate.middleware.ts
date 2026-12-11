import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

export const validateBody =
   (schema: ZodType): RequestHandler =>
   (req, _res, next) => {
      const result = schema.safeParse(req.body);
      if (!result.success) return next(result.error);
      req.body = result.data;
      next();
   };

export const validateParams =
   (schema: ZodType): RequestHandler =>
   (req, _res, next) => {
      const result = schema.safeParse(req.params);
      if (!result.success) return next(result.error);
      req.params = result.data as typeof req.params;
      next();
   };

export const validateQuery =
   (schema: ZodType): RequestHandler =>
   (req, _res, next) => {
      const result = schema.safeParse(req.query);
      if (!result.success) return next(result.error);
      Object.assign(req, { validatedQuery: result.data });
      next();
   };
