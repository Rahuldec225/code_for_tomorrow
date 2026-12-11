import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import { validateQuery } from '../../middlewares/validate.middleware.js';
import { listChats } from '../chat/chat.controller.js';
import { listChatsQuerySchema } from '../chat/chat.validation.js';
import { countUsers, listAllUsers } from './user.controller.js';

export const userRoutes = Router();
userRoutes.get('/count', authenticate, countUsers);
userRoutes.get('/all', authenticate, listAllUsers);
userRoutes.get(
   '/chats',
   authenticate,
   validateQuery(listChatsQuerySchema),
   listChats
);
