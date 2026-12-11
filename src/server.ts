
import { app } from './app.js';
import { env } from './config/env.js';
import './config/firebase.js';
import { prisma } from './config/prisma.js';
import { chatService } from './modules/chat/chat.service.js';

const startServer = async () => {
   try {
      // Connect to PostgreSQL
      await prisma.$connect();

      // Verify database connection
      // await prisma.$queryRaw`SELECT 1`;

      console.log('Database connected successfully');

      // Start HTTP server
      const server = app.listen(env.PORT, () => {
         console.log(`Server running on port ${env.PORT}`);
      });

      // Reconcile pending messages immediately
      void chatService.reconcilePendingMessages().catch((error: unknown) => {
         console.error('Pending message reconciliation failed:', error);
      });

      // Retry reconciliation every 30 seconds
      const reconcileTimer = setInterval(() => {
         void chatService.reconcilePendingMessages().catch((error: unknown) => {
            console.error('Pending message reconciliation failed:', error);
         });
      }, 30_000);

      reconcileTimer.unref();

      // Graceful shutdown
      const shutdown = (signal: string) => {
         console.log(`${signal} received. Shutting down server...`);

         clearInterval(reconcileTimer);

         server.close(async () => {
            try {
               await prisma.$disconnect();
               console.log('Database disconnected successfully');
               process.exit(0);
            } catch (error) {
               console.error('Shutdown failed:', error);
               process.exit(1);
            }
         });
      };

      process.once('SIGINT', () => shutdown('SIGINT'));
      process.once('SIGTERM', () => shutdown('SIGTERM'));

   } catch (error) {
      console.error('Server startup failed:', error);
      await prisma.$disconnect();
      process.exit(1);
   }
};

void startServer();
