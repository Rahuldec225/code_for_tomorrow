import { timingSafeEqual } from 'node:crypto';
import { prisma } from '../../config/prisma.js';

function hashesEqual(left: string, right: string): boolean {
   if (!/^[0-9a-f]{64}$/i.test(left) || !/^[0-9a-f]{64}$/i.test(right))
      return false;
   return timingSafeEqual(Buffer.from(left, 'hex'), Buffer.from(right, 'hex'));
}

export const authRepository = {
   findUserByEmail: (email: string) =>
      prisma.user.findUnique({ where: { email } }),
   findUserById: (id: string) =>
      prisma.user.findUnique({
         where: { id },
         select: {
            id: true,
            name: true,
            email: true,
            isEmailVerified: true,
            createdAt: true,
         },
      }),
   findUserCredentials: (id: string) =>
      prisma.user.findUnique({ where: { id } }),
   registerUser: (data: {
      name: string;
      email: string;
      password: string;
      tokenHash: string;
      expiresAt: Date;
   }) =>
      prisma.$transaction(async (tx) => {
         const user = await tx.user.create({
            data: {
               name: data.name,
               email: data.email,
               password: data.password,
            },
         });
         await tx.emailVerificationToken.create({
            data: {
               userId: user.id,
               tokenHash: data.tokenHash,
               expiresAt: data.expiresAt,
            },
         });
         return user;
      }),
   createVerification: (userId: string, tokenHash: string, expiresAt: Date) =>
      prisma.emailVerificationToken.upsert({
         where: { userId },
         create: { userId, tokenHash, expiresAt },
         update: { tokenHash, expiresAt, createdAt: new Date() },
      }),
   consumeVerification: (tokenHash: string) =>
      prisma.$transaction(async (tx) => {
         const token = await tx.emailVerificationToken.findUnique({
            where: { tokenHash },
         });
         if (!token || token.expiresAt <= new Date()) return false;
         const consumed = await tx.emailVerificationToken.deleteMany({
            where: { id: token.id, expiresAt: { gt: new Date() } },
         });
         if (consumed.count !== 1) return false;
         await tx.user.update({
            where: { id: token.userId },
            data: { isEmailVerified: true },
         });
         return true;
      }),
   createSession: (data: {
      userId: string;
      sessionId: string;
      refreshTokenHash: string;
      expiresAt: Date;
   }) => prisma.authToken.create({ data }),
   rotateSessionSafely: (
      sessionId: string,
      userId: string,
      currentHash: string,
      nextHash: string,
      expiresAt: Date
   ) =>
      prisma.$transaction(async (tx) => {
         const session = await tx.authToken.findUnique({
            where: { sessionId },
         });
         if (
            !session ||
            session.userId !== userId ||
            session.revokedAt ||
            session.expiresAt <= new Date()
         )
            return 'invalid' as const;
         if (!hashesEqual(session.refreshTokenHash, currentHash)) {
            await tx.authToken.updateMany({
               where: { id: session.id, revokedAt: null },
               data: { revokedAt: new Date() },
            });
            return 'reused' as const;
         }
         const rotated = await tx.authToken.updateMany({
            where: {
               id: session.id,
               refreshTokenHash: currentHash,
               revokedAt: null,
               expiresAt: { gt: new Date() },
            },
            data: { refreshTokenHash: nextHash, expiresAt },
         });
         if (rotated.count !== 1) {
            await tx.authToken.updateMany({
               where: { id: session.id, revokedAt: null },
               data: { revokedAt: new Date() },
            });
            return 'reused' as const;
         }
         return 'rotated' as const;
      }),
   revokeSession: (sessionId: string, userId: string) =>
      prisma.authToken.updateMany({
         where: { sessionId, userId, revokedAt: null },
         data: { revokedAt: new Date() },
      }),
   createResetToken: (userId: string, tokenHash: string, expiresAt: Date) =>
      prisma.passwordResetToken.upsert({
         where: { userId },
         create: { userId, tokenHash, expiresAt },
         update: { tokenHash, expiresAt, createdAt: new Date() },
      }),
   consumePasswordReset: (tokenHash: string, password: string) =>
      prisma.$transaction(async (tx) => {
         const token = await tx.passwordResetToken.findUnique({
            where: { tokenHash },
         });
         if (!token || token.expiresAt <= new Date()) return false;
         const consumed = await tx.passwordResetToken.deleteMany({
            where: { id: token.id, expiresAt: { gt: new Date() } },
         });
         if (consumed.count !== 1) return false;
         await tx.user.update({
            where: { id: token.userId },
            data: { password },
         });
         await tx.authToken.updateMany({
            where: { userId: token.userId, revokedAt: null },
            data: { revokedAt: new Date() },
         });
         return true;
      }),
   changePasswordAndRevoke: (userId: string, password: string) =>
      prisma.$transaction(async (tx) => {
         await tx.user.update({ where: { id: userId }, data: { password } });
         await tx.authToken.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
         });
         await tx.passwordResetToken.deleteMany({ where: { userId } });
      }),
};
