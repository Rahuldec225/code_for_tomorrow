import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ApiError } from '../../utils/api-error.js';
import { ApiResponse } from '../../utils/api-response.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { chatService } from './chat.service.js';
import {
   type AddGroupMembersInput,
   listChatsQuerySchema,
   messagesQuerySchema,
   type CreateGroupInput,
   type ChatParams,
   type GroupMemberRole,
   type CreateChatInput,
   type LastSeenInput,
   type ListChatsQuery,
   type MessageParams,
   type MessagesQuery,
   type SendMessageInput,
   type RenameGroupInput,
} from './chat.validation.js';

function userId(req: Parameters<RequestHandler>[0]): string {
   if (!req.auth) throw new ApiError(401, 'Authentication required');
   return req.auth.userId;
}

// 1. Create a named group and make the caller its first admin.
export const createGroup: RequestHandler = asyncHandler(async (req, res) => {
   const data = await chatService.createGroup(
      userId(req),
      req.body as CreateGroupInput
   );
   ApiResponse(201, 'Group created successfully', data, res);
});

// 2. List the caller's groups with a cursor for the next page.
export const listGroups: RequestHandler = asyncHandler(async (req, res) => {
   const query = listChatsQuerySchema.parse(req.query) as ListChatsQuery;
   const data = await chatService.listGroups(userId(req), query);
   ApiResponse(200, 'Groups fetched successfully', data, res);
});

// 3. Get group details and its member list.
export const getGroup: RequestHandler = asyncHandler(async (req, res) => {
   const { chatId } = req.params as unknown as ChatParams;
   const data = await chatService.getGroup(chatId, userId(req));
   ApiResponse(200, 'Group fetched successfully', data, res);
});

// 4. Rename a group as an admin.
export const renameGroup: RequestHandler = asyncHandler(async (req, res) => {
   const { chatId } = req.params as unknown as ChatParams;
   const data = await chatService.renameGroup(
      chatId,
      userId(req),
      req.body as RenameGroupInput
   );
   ApiResponse(200, 'Group renamed successfully', data, res);
});

// 5. List the members of a group.
export const listGroupMembers: RequestHandler = asyncHandler(
   async (req, res) => {
      const { chatId } = req.params as unknown as ChatParams;
      const data = await chatService.listGroupMembers(chatId, userId(req));
      ApiResponse(200, 'Group members fetched successfully', data, res);
   }
);

// 6. Add members to a group as an admin.
export const addGroupMembers: RequestHandler = asyncHandler(
   async (req, res) => {
      const { chatId } = req.params as unknown as ChatParams;
      const data = await chatService.addGroupMembers(
         chatId,
         userId(req),
         req.body as AddGroupMembersInput
      );
      ApiResponse(200, 'Group members updated successfully', data, res);
   }
);

// 7. Change a group member's role as an admin.
export const updateGroupMemberRole: RequestHandler = asyncHandler(
   async (req, res) => {
      const { chatId, userId: targetId } = req.params as unknown as {
         chatId: string;
         userId: string;
      };
      const body = req.body as { role: GroupMemberRole };
      const data = await chatService.updateGroupMemberRole(
         chatId,
         userId(req),
         targetId,
         body.role
      );
      ApiResponse(200, 'Group member role updated successfully', data, res);
   }
);

// 8. Remove a member, or let the signed-in member leave the group.
export const removeGroupMember: RequestHandler = asyncHandler(
   async (req, res) => {
      const { chatId, userId: targetId } = req.params as unknown as {
         chatId: string;
         userId: string;
      };
      const data = await chatService.removeGroupMember(
         chatId,
         userId(req),
         targetId
      );
      ApiResponse(200, 'Group member removed successfully', data, res);
   }
);

// 9. Delete a group and its Firestore data as an admin.
export const deleteGroup: RequestHandler = asyncHandler(async (req, res) => {
   const { chatId } = req.params as unknown as ChatParams;
   const data = await chatService.deleteGroup(chatId, userId(req));
   ApiResponse(200, 'Group deleted successfully', data, res);
});

// 1. Find the existing direct chat or create one with the requested user.
export const createOrGet: RequestHandler = asyncHandler(async (req, res) => {
   const data = await chatService.createOrGet(
      userId(req),
      req.body as CreateChatInput
   );
   ApiResponse(200, 'Chat fetched successfully', data, res);
});

// 2. Save a message and return its ID for safe retries.
export const sendMessage: RequestHandler = asyncHandler(async (req, res) => {
   const key = req.get('Idempotency-Key');
   if (
      key &&
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
         key
      )
   ) {
      throw new ApiError(400, 'Idempotency-Key must be a UUID');
   }
   const idempotencyKey = key ?? randomUUID();
   res.setHeader('Idempotency-Key', idempotencyKey);
   const message = await chatService.sendMessage(
      userId(req),
      (req.params as unknown as ChatParams).chatId,
      req.body as SendMessageInput,
      idempotencyKey
   );
   ApiResponse(201, 'Message sent successfully', message, res);
});

// 3. Return a page of messages from this chat.
export const getMessages: RequestHandler = asyncHandler(async (req, res) => {
   const query = messagesQuerySchema.parse(req.query) as MessagesQuery;
   const data = await chatService.getMessages(
      userId(req),
      (req.params as unknown as ChatParams).chatId,
      query
   );
   ApiResponse(200, 'Messages fetched successfully', data, res);
});

// 4. Mark a chat message as read by the signed-in user.
export const markRead: RequestHandler = asyncHandler(async (req, res) => {
   const params = req.params as unknown as MessageParams;
   const data = await chatService.markRead(
      userId(req),
      params.chatId,
      params.messageId
   );
   ApiResponse(200, 'Message marked as read', data, res);
});

// 5. Save where the user last viewed the chat.
export const updateLastSeen: RequestHandler = asyncHandler(async (req, res) => {
   const data = await chatService.updateLastSeen(
      userId(req),
      (req.params as unknown as ChatParams).chatId,
      req.body as LastSeenInput
   );
   ApiResponse(200, 'Last-seen position updated', data, res);
});

// 6. Return the signed-in user's chats, with an optional page cursor.
export const listChats: RequestHandler = asyncHandler(async (req, res) => {
   const query = listChatsQuerySchema.parse(req.query) as ListChatsQuery;
   ApiResponse(
      200,
      'Chats fetched successfully',
      await chatService.listChats(userId(req), query),
      res
   );
});
