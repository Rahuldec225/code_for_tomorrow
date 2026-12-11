import type { RequestHandler } from 'express';
import { ApiResponse } from '../../utils/api-response.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { userService } from './user.service.js';

// Return the total number of registered user accounts.
export const countUsers: RequestHandler = asyncHandler(async (_req, res) => {
   const data = await userService.countUsers();
   ApiResponse(200, 'User count fetched successfully', data, res);
});

// Return all users without password hashes or token data.
export const listAllUsers: RequestHandler = asyncHandler(async (_req, res) => {
   const data = await userService.listAllUsers();
   ApiResponse(200, 'Users fetched successfully', data, res);
});
