import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import {
   validateBody,
   validateParams,
} from '../../middlewares/validate.middleware.js';
import * as controller from './chat.controller.js';
import {
   chatParamsSchema,
   createChatSchema,
   lastSeenSchema,
   messageParamsSchema,
   sendMessageSchema,
} from './chat.validation.js';

export const chatRoutes = Router();

chatRoutes.use(authenticate);
chatRoutes.post(
   '/create',
   validateBody(createChatSchema),
   controller.createOrGet
);
chatRoutes.post(
   '/:chatId/message/send',
   validateParams(chatParamsSchema),
   validateBody(sendMessageSchema),
   controller.sendMessage
);
chatRoutes.get(
   '/:chatId/messages',
   validateParams(chatParamsSchema),
   controller.getMessages
);
chatRoutes.post(
   '/:chatId/message/:messageId/read',
   validateParams(messageParamsSchema),
   controller.markRead
);
chatRoutes.post(
   '/:chatId/lastseen',
   validateParams(chatParamsSchema),
   validateBody(lastSeenSchema),
   controller.updateLastSeen
);
