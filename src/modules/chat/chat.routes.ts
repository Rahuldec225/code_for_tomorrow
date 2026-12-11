import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware.js';
import {
   validateBody,
   validateParams,
   validateQuery,
} from '../../middlewares/validate.middleware.js';
import * as controller from './chat.controller.js';
import {
   addGroupMembersSchema,
   chatParamsSchema,
   createChatSchema,
   createGroupSchema,
   groupMemberParamsSchema,
   groupMemberRoleSchema,
   lastSeenSchema,
   listChatsQuerySchema,
   messageParamsSchema,
   renameGroupSchema,
   sendMessageSchema,
} from './chat.validation.js';

export const chatRoutes = Router();

chatRoutes.use(authenticate);
chatRoutes.post(
   '/groups',
   validateBody(createGroupSchema),
   controller.createGroup
);
chatRoutes.get(
   '/groups',
   validateQuery(listChatsQuerySchema),
   controller.listGroups
);
chatRoutes.get(
   '/groups/:chatId',
   validateParams(chatParamsSchema),
   controller.getGroup
);
chatRoutes.patch(
   '/groups/:chatId',
   validateParams(chatParamsSchema),
   validateBody(renameGroupSchema),
   controller.renameGroup
);
chatRoutes.delete(
   '/groups/:chatId',
   validateParams(chatParamsSchema),
   controller.deleteGroup
);
chatRoutes.get(
   '/groups/:chatId/members',
   validateParams(chatParamsSchema),
   controller.listGroupMembers
);
chatRoutes.post(
   '/groups/:chatId/members',
   validateParams(chatParamsSchema),
   validateBody(addGroupMembersSchema),
   controller.addGroupMembers
);
chatRoutes.patch(
   '/groups/:chatId/members/:userId',
   validateParams(groupMemberParamsSchema),
   validateBody(groupMemberRoleSchema),
   controller.updateGroupMemberRole
);
chatRoutes.delete(
   '/groups/:chatId/members/:userId',
   validateParams(groupMemberParamsSchema),
   controller.removeGroupMember
);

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
