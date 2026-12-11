import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ApiError } from '../../utils/api-error.js';
import { ApiResponse } from '../../utils/api-response.js';
import { asyncHandler } from '../../utils/async-handler.js';
import { chatService } from './chat.service.js';
import {
   listChatsQuerySchema,
   messagesQuerySchema,
   type ChatParams,
   type CreateChatInput,
   type LastSeenInput,
   type ListChatsQuery,
   type MessageParams,
   type MessagesQuery,
   type SendMessageInput,
} from './chat.validation.js';

function userId(req: Parameters<RequestHandler>[0]): string {
   if (!req.auth) throw new ApiError(401, 'Authentication required');
   return req.auth.userId;
}

// 1. Find the existing direct chat or create one with the requested user.
export const createOrGet: RequestHandler = asyncHandler(async (req, res) => {
   const data = await chatService.createOrGet(
      userId(req),
      req.body as CreateChatInput
   );
   ApiResponse(res, 'Chat fetched successfully', data, 200);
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
   ApiResponse(res, 'Message sent successfully', message, 201);
});

// 3. Return a page of messages from this chat.
export const getMessages: RequestHandler = asyncHandler(async (req, res) => {
   const query = messagesQuerySchema.parse(req.query) as MessagesQuery;
   const data = await chatService.getMessages(
      userId(req),
      (req.params as unknown as ChatParams).chatId,
      query
   );
   ApiResponse(res, 'Messages fetched successfully', data);
});

// 4. Mark a chat message as read by the signed-in user.
export const markRead: RequestHandler = asyncHandler(async (req, res) => {
   const params = req.params as unknown as MessageParams;
   const data = await chatService.markRead(
      userId(req),
      params.chatId,
      params.messageId
   );
   ApiResponse(res, 'Message marked as read', data);
});

// 5. Save where the user last viewed the chat.
export const updateLastSeen: RequestHandler = asyncHandler(async (req, res) => {
   const data = await chatService.updateLastSeen(
      userId(req),
      (req.params as unknown as ChatParams).chatId,
      req.body as LastSeenInput
   );
   ApiResponse(res, 'Last-seen position updated', data);
});

// 6. Return the signed-in user's chats, with an optional page cursor.
export const listChats: RequestHandler = asyncHandler(async (req, res) => {
   const query = listChatsQuerySchema.parse(req.query) as ListChatsQuery;
   ApiResponse(
      res,
      'Chats fetched successfully',
      await chatService.listChats(userId(req), query)
   );
});
