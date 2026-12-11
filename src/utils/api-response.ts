import type { Response } from 'express';

function ApiResponse<T>(
   res: Response,
   message: string,
   data: T,
   status = 200
): void {
   res.status(status).json({
      success: true,
      message,
      data,
   });
}

export {ApiResponse}