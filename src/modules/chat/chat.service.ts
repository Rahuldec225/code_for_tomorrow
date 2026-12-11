import { randomUUID } from 'node:crypto';
import { ApiError } from '../../utils/api-error.js';
import { chatRepository } from './chat.repository.js';
import { messageRepository } from './message.repository.js';
import type {
   AddGroupMembersInput,
   CreateChatInput,
   CreateGroupInput,
   GroupMemberRole,
   LastSeenInput,
   ListChatsQuery,
   MessagesQuery,
   RenameGroupInput,
   SendMessageInput,
} from './chat.validation.js';

async function assertMember(chatId: string, userId: string): Promise<void> {
   const membership = await chatRepository.findMembership(chatId, userId);
   if (!membership) throw new ApiError(404, 'Chat not found');
}

async function requireGroupMember(chatId: string, userId: string) {
   const membership = await chatRepository.findGroupMembership(chatId, userId);
   if (!membership || membership.chat.type !== 'GROUP')
      throw new ApiError(404, 'Group not found');
   return membership;
}

async function requireGroupAdmin(
   chatId: string,
   userId: string
): Promise<void> {
   const membership = await requireGroupMember(chatId, userId);
   if (membership.role !== 'ADMIN')
      throw new ApiError(403, 'Group admin permission required');
}

function groupData(
   group: NonNullable<Awaited<ReturnType<typeof chatRepository.getGroup>>>
) {
   return {
      chatId: group.id,
      name: group.name ?? '',
      type: group.type,
      createdAt: group.createdAt,
      members: group.members.map((member) => ({
         userId: member.userId,
         name: member.user.name,
         email: member.user.email,
         role: member.role,
         joinedAt: member.joinedAt,
      })),
   };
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

   // 1. Create a named group and make its creator an admin.
   async createGroup(userId: string, input: CreateGroupInput) {
      const memberIds = [
         ...new Set(input.memberIds.map((id) => id.toLowerCase())),
      ].filter((id) => id !== userId.toLowerCase());
      if (memberIds.length === 0)
         throw new ApiError(400, 'A group needs at least one other member');
      const group = await chatRepository.createGroup(
         input.name,
         userId.toLowerCase(),
         memberIds
      );
      if (!group) throw new ApiError(404, 'One or more users were not found');
      return groupData(group);
   },

   // 2. List only the groups the caller belongs to.
   async listGroups(userId: string, query: ListChatsQuery) {
      if (query.cursor) {
         const cursorMembership = await chatRepository.findGroupMembership(
            query.cursor,
            userId
         );
         if (!cursorMembership || cursorMembership.chat.type !== 'GROUP')
            throw new ApiError(400, 'Group cursor is invalid');
      }
      const rows = await chatRepository.listGroupsForUser(
         userId,
         query.limit,
         query.cursor
      );
      const hasMore = rows.length > query.limit;
      return {
         groups: rows.slice(0, query.limit).map(groupData),
         nextCursor: hasMore ? (rows[query.limit - 1]?.id ?? null) : null,
      };
   },

   // 3. Return group details to one of its members.
   async getGroup(chatId: string, userId: string) {
      await requireGroupMember(chatId, userId);
      const group = await chatRepository.getGroup(chatId);
      if (!group) throw new ApiError(404, 'Group not found');
      return groupData(group);
   },

   // 4. Rename a group when the caller is an admin.
   async renameGroup(chatId: string, userId: string, input: RenameGroupInput) {
      await requireGroupAdmin(chatId, userId);
      const result = await chatRepository.renameGroup(chatId, input.name);
      if (result.count !== 1) throw new ApiError(404, 'Group not found');
      const group = await chatRepository.getGroup(chatId);
      if (!group) throw new ApiError(404, 'Group not found');
      return groupData(group);
   },

   // 5. Return the roster for a group the caller belongs to.
   async listGroupMembers(chatId: string, userId: string) {
      await requireGroupMember(chatId, userId);
      const members = await chatRepository.listGroupMembers(chatId);
      return {
         members: members.map((member) => ({
            userId: member.userId,
            name: member.user.name,
            email: member.user.email,
            role: member.role,
            joinedAt: member.joinedAt,
         })),
      };
   },

   // 6. Add existing users to a group; repeat IDs are ignored.
   async addGroupMembers(
      chatId: string,
      actorId: string,
      input: AddGroupMembersInput
   ) {
      await requireGroupAdmin(chatId, actorId);
      const userIds = [...new Set(input.userIds.map((id) => id.toLowerCase()))];
      const added = await chatRepository.addGroupMembers(chatId, userIds);
      if (!added) throw new ApiError(404, 'One or more users were not found');
      return this.listGroupMembers(chatId, actorId);
   },

   // 7. Promote or demote a member while keeping at least one group admin.
   async updateGroupMemberRole(
      chatId: string,
      actorId: string,
      targetId: string,
      role: GroupMemberRole
   ) {
      await requireGroupAdmin(chatId, actorId);
      const result = await chatRepository.updateGroupMemberRole(
         chatId,
         targetId.toLowerCase(),
         role
      );
      if (result === 'member-not-found')
         throw new ApiError(404, 'Group member not found');
      if (result === 'last-admin')
         throw new ApiError(409, 'A group must have at least one admin');
      const members = await chatRepository.listGroupMembers(chatId);
      const member = members.find(
         (candidate) =>
            candidate.userId.toLowerCase() === targetId.toLowerCase()
      );
      if (!member) throw new ApiError(404, 'Group member not found');
      return {
         userId: member.userId,
         name: member.user.name,
         email: member.user.email,
         role: member.role,
         joinedAt: member.joinedAt,
      };
   },

   // 8. Remove a member; members may leave if another admin remains.
   async removeGroupMember(chatId: string, actorId: string, targetId: string) {
      const actor = await requireGroupMember(chatId, actorId);
      if (
         actor.role !== 'ADMIN' &&
         actorId.toLowerCase() !== targetId.toLowerCase()
      )
         throw new ApiError(403, 'Group admin permission required');
      const result = await chatRepository.removeGroupMember(
         chatId,
         targetId.toLowerCase()
      );
      if (result === 'member-not-found')
         throw new ApiError(404, 'Group member not found');
      if (result === 'last-admin')
         throw new ApiError(409, 'A group must have at least one admin');
      return {};
   },

   // 9. Delete group records and their Firestore messages and receipts.
   async deleteGroup(chatId: string, userId: string) {
      await requireGroupAdmin(chatId, userId);
      await messageRepository.deleteChatData(chatId);
      const result = await chatRepository.deleteGroup(chatId);
      if (result.count !== 1) throw new ApiError(404, 'Group not found');
      return {};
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
         name: chat.name,
         members: chat.members.map(({ user, role }) => ({
            id: user.id,
            name: user.name,
            email: user.email,
            role,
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
