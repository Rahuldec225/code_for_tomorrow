import { z } from 'zod';

export const uuidSchema = z.string().uuid();
export const chatParamsSchema = z.object({ chatId: uuidSchema });
export const messageParamsSchema = z.object({
   chatId: uuidSchema,
   messageId: z.string().min(1).max(128),
});
export const groupMemberParamsSchema = z.object({
   chatId: uuidSchema,
   userId: uuidSchema,
});
export const createChatSchema = z.object({ userBId: uuidSchema });
export const createGroupSchema = z.object({
   name: z.string().trim().min(1).max(80),
   memberIds: z
      .array(uuidSchema)
      .min(1)
      .max(99)
      .refine(
         (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length
      ),
});
export const renameGroupSchema = z.object({
   name: z.string().trim().min(1).max(80),
});
export const addGroupMembersSchema = z.object({
   userIds: z
      .array(uuidSchema)
      .min(1)
      .max(100)
      .refine(
         (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length
      ),
});
export const groupMemberRoleSchema = z.object({
   role: z.enum(['ADMIN', 'MEMBER']),
});
export const sendMessageSchema = z.object({
   text: z.string().trim().min(1).max(4000),
});
export const messagesQuerySchema = z.object({
   limit: z.coerce.number().int().min(1).max(100).default(50),
   cursor: z.string().min(1).max(500).optional(),
});
export const lastSeenSchema = z.object({
   messageId: z.string().min(1).max(128),
});
export const listChatsQuerySchema = z.object({
   limit: z.coerce.number().int().min(1).max(100).default(50),
   cursor: uuidSchema.optional(),
});

export type ChatParams = z.infer<typeof chatParamsSchema>;
export type MessageParams = z.infer<typeof messageParamsSchema>;
export type CreateChatInput = z.infer<typeof createChatSchema>;
export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type RenameGroupInput = z.infer<typeof renameGroupSchema>;
export type AddGroupMembersInput = z.infer<typeof addGroupMembersSchema>;
export type GroupMemberRole = z.infer<typeof groupMemberRoleSchema>['role'];
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
export type MessagesQuery = z.infer<typeof messagesQuerySchema>;
export type LastSeenInput = z.infer<typeof lastSeenSchema>;
export type ListChatsQuery = z.infer<typeof listChatsQuerySchema>;
