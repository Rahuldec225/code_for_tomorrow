import { prisma } from '../../config/prisma.js';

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
};
