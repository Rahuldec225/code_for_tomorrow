import type { Response } from 'express';

function ApiResponse<T>(
   status: number,
   message: string,
   data: T,
   res: Response
): void {
   res.status(status).json({
      success: true,
      message,
      data,
   });
}

export { ApiResponse };
