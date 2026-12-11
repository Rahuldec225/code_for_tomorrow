import { prisma } from '../../config/prisma.js';

export const userRepository = {
   countUsers: () => prisma.user.count(),
   listAllUsers: () =>
      prisma.user.findMany({
         select: {
            id: true,
            name: true,
            email: true,
            isEmailVerified: true,
            createdAt: true,
         },
         orderBy: { createdAt: 'desc' },
      }),
};
