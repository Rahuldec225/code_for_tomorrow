import { prisma } from '../../config/prisma.js';
import type { GroupMemberRole } from './chat.validation.js';

export const chatRepository = {
   async getOrCreateDirectChat(userAId: string, userBId: string) {
      userAId = userAId.toLowerCase();
      userBId = userBId.toLowerCase();
      const users = await prisma.user.findMany({
         where: { id: { in: [userAId, userBId] } },
         select: { id: true },
      });
      if (users.length !== 2) return null;
      const [first, second] = [userAId, userBId].sort();
      const directKey = `${first}:${second}`;
      const existing = await prisma.chat.findUnique({
         where: { directKey },
         include: {
            members: {
               include: {
                  user: { select: { id: true, name: true, email: true } },
               },
            },
         },
      });
      if (existing) return existing;
      try {
         return await prisma.$transaction(async (tx) => {
            const chat = await tx.chat.create({
               data: { type: 'DIRECT', directKey },
            });
            await tx.chatMember.createMany({
               data: [
                  { chatId: chat.id, userId: first },
                  { chatId: chat.id, userId: second },
               ],
            });
            return tx.chat.findUniqueOrThrow({
               where: { id: chat.id },
               include: {
                  members: {
                     include: {
                        user: { select: { id: true, name: true, email: true } },
                     },
                  },
               },
            });
         });
      } catch (error) {
         // A concurrent request may have won the unique directKey race.
         const raced = await prisma.chat.findUnique({
            where: { directKey },
            include: {
               members: {
                  include: {
                     user: { select: { id: true, name: true, email: true } },
                  },
               },
            },
         });
         if (raced) return raced;
         throw error;
      }
   },
   findMembership: (chatId: string, userId: string) =>
      prisma.chatMember.findUnique({
         where: { chatId_userId: { chatId, userId } },
         select: { id: true },
      }),
   findGroupMembership: (chatId: string, userId: string) =>
      prisma.chatMember.findUnique({
         where: { chatId_userId: { chatId, userId } },
         select: { role: true, chat: { select: { type: true } } },
      }),
   createGroup: (name: string, creatorId: string, memberIds: string[]) =>
      prisma.$transaction(async (tx) => {
         const userIds = [...new Set([creatorId, ...memberIds])];
         const users = await tx.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true },
         });
         if (users.length !== userIds.length) return null;

         const chat = await tx.chat.create({
            data: { type: 'GROUP', name },
         });
         await tx.chatMember.createMany({
            data: userIds.map((userId) => ({
               chatId: chat.id,
               userId,
               role: userId === creatorId ? 'ADMIN' : 'MEMBER',
            })),
         });
         return tx.chat.findUniqueOrThrow({
            where: { id: chat.id },
            include: {
               members: {
                  include: {
                     user: {
                        select: { id: true, name: true, email: true },
                     },
                  },
                  orderBy: { joinedAt: 'asc' },
               },
            },
         });
      }),
   getGroup: (chatId: string) =>
      prisma.chat.findFirst({
         where: { id: chatId, type: 'GROUP' },
         include: {
            members: {
               include: {
                  user: { select: { id: true, name: true, email: true } },
               },
               orderBy: { joinedAt: 'asc' },
            },
         },
      }),
   listGroupMembers: (chatId: string) =>
      prisma.chatMember.findMany({
         where: { chatId },
         select: {
            userId: true,
            role: true,
            joinedAt: true,
            user: { select: { name: true, email: true } },
         },
         orderBy: { joinedAt: 'asc' },
      }),
   renameGroup: (chatId: string, name: string) =>
      prisma.chat.updateMany({
         where: { id: chatId, type: 'GROUP' },
         data: { name },
      }),
   addGroupMembers: (chatId: string, userIds: string[]) =>
      prisma.$transaction(async (tx) => {
         const users = await tx.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true },
         });
         if (users.length !== userIds.length) return false;
         await tx.chatMember.createMany({
            data: userIds.map((userId) => ({ chatId, userId })),
            skipDuplicates: true,
         });
         return true;
      }),
   updateGroupMemberRole: (
      chatId: string,
      userId: string,
      role: GroupMemberRole
   ) =>
      prisma.$transaction(async (tx) => {
         const member = await tx.chatMember.findUnique({
            where: { chatId_userId: { chatId, userId } },
            select: { role: true },
         });
         if (!member) return 'member-not-found' as const;
         if (member.role === 'ADMIN' && role === 'MEMBER') {
            const admins = await tx.chatMember.count({
               where: { chatId, role: 'ADMIN' },
            });
            if (admins <= 1) return 'last-admin' as const;
         }
         await tx.chatMember.update({
            where: { chatId_userId: { chatId, userId } },
            data: { role },
         });
         return 'updated' as const;
      }),
   removeGroupMember: (chatId: string, userId: string) =>
      prisma.$transaction(async (tx) => {
         const member = await tx.chatMember.findUnique({
            where: { chatId_userId: { chatId, userId } },
            select: { role: true },
         });
         if (!member) return 'member-not-found' as const;
         if (member.role === 'ADMIN') {
            const admins = await tx.chatMember.count({
               where: { chatId, role: 'ADMIN' },
            });
            if (admins <= 1) return 'last-admin' as const;
         }
         await tx.chatMember.delete({
            where: { chatId_userId: { chatId, userId } },
         });
         return 'removed' as const;
      }),
   deleteGroup: (chatId: string) =>
      prisma.chat.deleteMany({ where: { id: chatId, type: 'GROUP' } }),
   findChat: (chatId: string) =>
      prisma.chat.findUnique({ where: { id: chatId }, select: { id: true } }),
   async updateChatActivity(chatId: string, messageAt: Date, preview: string) {
      await prisma.chat.updateMany({
         where: {
            id: chatId,
            OR: [
               { lastMessageAt: null },
               { lastMessageAt: { lte: messageAt } },
            ],
         },
         data: {
            lastMessageAt: messageAt,
            lastActivityAt: messageAt,
            lastMessagePreview: Array.from(preview).slice(0, 160).join(''),
         },
      });
   },
   listForUser(userId: string, limit: number, cursor?: string) {
      return prisma.chat.findMany({
         where: { members: { some: { userId } } },
         include: {
            members: {
               include: {
                  user: {
                     select: {
                        id: true,
                        name: true,
                        email: true,
                        isEmailVerified: true,
                     },
                  },
               },
            },
         },
         orderBy: [{ lastActivityAt: 'desc' }, { id: 'desc' }],
         take: limit + 1,
         ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
   },
   listGroupsForUser(userId: string, limit: number, cursor?: string) {
      return prisma.chat.findMany({
         where: { type: 'GROUP', members: { some: { userId } } },
         include: {
            members: {
               include: {
                  user: {
                     select: {
                        id: true,
                        name: true,
                        email: true,
                        isEmailVerified: true,
                     },
                  },
               },
            },
         },
         orderBy: [{ lastActivityAt: 'desc' }, { id: 'desc' }],
         take: limit + 1,
         ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
   },
};
