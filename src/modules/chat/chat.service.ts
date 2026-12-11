import { randomUUID } from 'node:crypto';
import { ApiError } from '../../utils/api-error.js';
import { chatRepository } from './chat.repository.js';
import { messageRepository } from './message.repository.js';
import type {
   CreateChatInput,
   LastSeenInput,
   ListChatsQuery,
   MessagesQuery,
   SendMessageInput,
} from './chat.validation.js';

async function assertMember(chatId: string, userId: string): Promise<void> {
   const membership = await chatRepository.findMembership(chatId, userId);
   if (!membership) throw new ApiError(404, 'Chat not found');
}

export const chatService = {
   // 1. Reuse a direct chat with this user, or create it if needed.
   async createOrGet(userId: string, input: CreateChatInput) {
      if (userId.toLowerCase() === input.userBId.toLowerCase())
         throw new ApiError(400, 'You cannot create a chat with yourself');
      const chat = await chatRepository.getOrCreateDirectChat(
         userId,
         input.userBId
      );
      if (!chat) throw new ApiError(404, 'User not found');
      return {
         chatId: chat.id,
         type: chat.type,
         members: chat.members.map(({ user }) => ({
            id: user.id,
            name: user.name,
            email: user.email,
         })),
         createdAt: chat.createdAt,
      };
   },

   // 2. Store the message and sync its latest activity to the chat record.
   async sendMessage(
      userId: string,
      chatId: string,
      input: SendMessageInput,
      idempotencyKey?: string
   ) {
      await assertMember(chatId, userId);
      const messageId = idempotencyKey ?? randomUUID();
      const message = await messageRepository.writeMessage({
         chatId,
         messageId,
         senderId: userId,
         text: input.text,
      });
      try {
         await chatRepository.updateChatActivity(
            chatId,
            new Date(message.createdAt),
            input.text
         );
      } catch {
         // Firestore keeps a pendingSync marker; retry with the same Idempotency-Key to reconcile.
         throw new ApiError(
            503,
            'Message was saved, but chat activity sync is pending. Retry with the same Idempotency-Key.'
         );
      }
      try {
         await messageRepository.markSynced(messageId);
      } catch {
         /* Stale marker is harmless; message write is already durable. */
      }
      return message;
   },

   // 3. Check membership before returning messages for a chat.
   async getMessages(userId: string, chatId: string, query: MessagesQuery) {
      await assertMember(chatId, userId);
      return messageRepository.getMessages(chatId, query.limit, query.cursor);
   },

   // 4. Record that this member has read the selected message.
   async markRead(userId: string, chatId: string, messageId: string) {
      await assertMember(chatId, userId);
      const result = await messageRepository.markRead(
         chatId,
         messageId,
         userId
      );
      return { messageId: result.messageId, userId: result.userId };
   },

   // 5. Update the member's last-seen position in the chat.
   async updateLastSeen(userId: string, chatId: string, input: LastSeenInput) {
      await assertMember(chatId, userId);
      return messageRepository.updateLastSeen(chatId, input.messageId, userId);
   },

   // 6. Return this member's chats and the next page cursor, if any.
   async listChats(userId: string, query: ListChatsQuery) {
      if (
         query.cursor &&
         !(await chatRepository.findMembership(query.cursor, userId))
      )
         throw new ApiError(400, 'Chat cursor is invalid');
      const rows = await chatRepository.listForUser(
         userId,
         query.limit,
         query.cursor
      );
      const hasMore = rows.length > query.limit;
      const chats = rows.slice(0, query.limit).map((chat) => ({
         chatId: chat.id,
         type: chat.type,
         members: chat.members.map(({ user }) => ({
            id: user.id,
            name: user.name,
            email: user.email,
         })),
         lastMessageAt: chat.lastMessageAt,
         lastMessagePreview: chat.lastMessagePreview,
         lastActivityAt: chat.lastActivityAt,
      }));
      return {
         chats,
         nextCursor: hasMore ? (rows[query.limit - 1]?.id ?? null) : null,
      };
   },

   // Retry chat activity updates left pending after a message was saved.
   async reconcilePendingMessages() {
      let afterId: string | undefined;
      while (true) {
         const pending = await messageRepository.listPendingSync(50, afterId);
         if (pending.length === 0) return;
         for (const item of pending) {
            try {
               const message = await messageRepository.getMessage(
                  item.chatId,
                  item.messageId
               );
               if (message)
                  await chatRepository.updateChatActivity(
                     item.chatId,
                     new Date(message.createdAt),
                     message.text
                  );
               await messageRepository.markSynced(item.messageId);
            } catch {
               console.error('Failed to reconcile a pending message');
            }
         }
         afterId = pending[pending.length - 1]?.id;
         if (pending.length < 50) return;
      }
   },
};
