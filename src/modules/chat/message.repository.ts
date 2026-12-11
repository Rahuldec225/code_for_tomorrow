import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { z } from 'zod';
import { firestore } from '../../config/firebase.js';
import { ApiError } from '../../utils/api-error.js';

const storedMessageSchema = z.object({
   id: z.string(),
   chatId: z.string().uuid(),
   senderId: z.string().uuid(),
   text: z.string(),
   createdAt: z.instanceof(Timestamp),
   updatedAt: z.instanceof(Timestamp),
   edited: z.boolean(),
   deleted: z.boolean(),
});
const lastSeenSchema = z.object({
   userId: z.string().uuid(),
   lastSeenMessageId: z.string(),
   lastSeenAt: z.instanceof(Timestamp),
});
const receiptSchema = z.object({
   messageId: z.string(),
   userId: z.string().uuid(),
   readAt: z.instanceof(Timestamp),
});
const pendingSchema = z.object({
   chatId: z.string().uuid(),
   messageId: z.string().min(1).max(128),
});
type Message = z.infer<typeof storedMessageSchema>;

function parseMessage(value: unknown): Message {
   const parsed = storedMessageSchema.safeParse(value);
   if (!parsed.success)
      throw new ApiError(500, 'Stored message data is invalid');
   return parsed.data;
}

function serializeMessage(message: Message) {
   return {
      ...message,
      createdAt: message.createdAt.toDate().toISOString(),
      updatedAt: message.updatedAt.toDate().toISOString(),
   };
}

function messageRef(chatId: string, messageId: string) {
   return firestore
      .collection('chats')
      .doc(chatId)
      .collection('messages')
      .doc(messageId);
}

function decodeCursor(value: string): { createdAt: number; id: string } {
   try {
      const parsed = z
         .object({
            createdAt: z.number().int().nonnegative(),
            id: z.string().min(1).max(128),
         })
         .parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
      return parsed;
   } catch {
      throw new ApiError(400, 'Message cursor is invalid');
   }
}

function encodeCursor(message: Message): string {
   return Buffer.from(
      JSON.stringify({
         createdAt: message.createdAt.toMillis(),
         id: message.id,
      })
   ).toString('base64url');
}

export const messageRepository = {
   async deleteChatData(chatId: string) {
      const pendingCollection = firestore.collection('pendingSync');
      while (true) {
         const pending = await pendingCollection
            .where('chatId', '==', chatId)
            .limit(500)
            .get();
         if (pending.empty) break;
         const batch = firestore.batch();
         for (const document of pending.docs) batch.delete(document.ref);
         await batch.commit();
         if (pending.size < 500) break;
      }
      await firestore.recursiveDelete(
         firestore.collection('chats').doc(chatId)
      );
   },

   async writeMessage(input: {
      chatId: string;
      messageId: string;
      senderId: string;
      text: string;
   }) {
      const ref = messageRef(input.chatId, input.messageId);
      const pendingRef = firestore
         .collection('pendingSync')
         .doc(input.messageId);
      await firestore.runTransaction(async (transaction) => {
         const existing = await transaction.get(ref);
         if (existing.exists) {
            const message = parseMessage(existing.data());
            if (
               message.senderId !== input.senderId ||
               message.text !== input.text ||
               message.chatId !== input.chatId
            ) {
               throw new ApiError(
                  409,
                  'Idempotency key was already used for a different message'
               );
            }
         } else {
            transaction.set(ref, {
               id: input.messageId,
               chatId: input.chatId,
               senderId: input.senderId,
               text: input.text,
               createdAt: FieldValue.serverTimestamp(),
               updatedAt: FieldValue.serverTimestamp(),
               edited: false,
               deleted: false,
            });
         }
         transaction.set(pendingRef, {
            chatId: input.chatId,
            messageId: input.messageId,
            createdAt: FieldValue.serverTimestamp(),
         });
      });
      const saved = await ref.get();
      if (!saved.exists)
         throw new ApiError(503, 'Message write could not be confirmed');
      return serializeMessage(parseMessage(saved.data()));
   },

   async markSynced(messageId: string) {
      await firestore.collection('pendingSync').doc(messageId).delete();
   },

   async listPendingSync(limit = 50, afterId?: string) {
      let query = firestore
         .collection('pendingSync')
         .orderBy(FieldPath.documentId());
      if (afterId) query = query.startAfter(afterId);
      const snapshot = await query.limit(limit).get();
      return snapshot.docs.map((doc) => {
         const parsed = pendingSchema.safeParse(doc.data());
         if (!parsed.success)
            throw new ApiError(500, 'Stored sync marker is invalid');
         return { id: doc.id, ...parsed.data };
      });
   },

   async getMessage(chatId: string, messageId: string) {
      const snapshot = await messageRef(chatId, messageId).get();
      return snapshot.exists
         ? serializeMessage(parseMessage(snapshot.data()))
         : null;
   },

   async getMessages(chatId: string, limit: number, cursor?: string) {
      let query = firestore
         .collection('chats')
         .doc(chatId)
         .collection('messages')
         .orderBy('createdAt', 'asc')
         .orderBy(FieldPath.documentId(), 'asc');
      if (cursor) {
         const position = decodeCursor(cursor);
         query = query.startAfter(
            Timestamp.fromMillis(position.createdAt),
            position.id
         );
      }
      const snapshot = await query.limit(limit + 1).get();
      const hasMore = snapshot.docs.length > limit;
      const docs = snapshot.docs.slice(0, limit);
      const messages = docs.map((doc) =>
         serializeMessage(parseMessage(doc.data()))
      );
      const last = docs.at(-1);
      return {
         messages,
         nextCursor:
            hasMore && last ? encodeCursor(parseMessage(last.data())) : null,
      };
   },

   async markRead(chatId: string, messageId: string, userId: string) {
      const ref = messageRef(chatId, messageId);
      const receiptRef = firestore
         .collection('chats')
         .doc(chatId)
         .collection('readReceipts')
         .doc(`${messageId}_${userId}`);
      let message: Message | undefined;
      await firestore.runTransaction(async (transaction) => {
         const [messageSnapshot, receiptSnapshot] = await Promise.all([
            transaction.get(ref),
            transaction.get(receiptRef),
         ]);
         if (!messageSnapshot.exists)
            throw new ApiError(404, 'Message not found');
         message = parseMessage(messageSnapshot.data());
         if (message.chatId !== chatId)
            throw new ApiError(404, 'Message not found');
         if (message.senderId === userId)
            throw new ApiError(400, 'You cannot mark your own message as read');
         if (!receiptSnapshot.exists)
            transaction.set(receiptRef, {
               messageId,
               userId,
               readAt: FieldValue.serverTimestamp(),
            });
         else if (!receiptSchema.safeParse(receiptSnapshot.data()).success)
            throw new ApiError(500, 'Stored read-receipt data is invalid');
      });
      if (!message) throw new ApiError(404, 'Message not found');
      return { messageId, userId, senderId: message.senderId };
   },

   async updateLastSeen(chatId: string, messageId: string, userId: string) {
      const ref = messageRef(chatId, messageId);
      const lastSeenRef = firestore
         .collection('chats')
         .doc(chatId)
         .collection('lastSeen')
         .doc(userId);
      let positionUpdated = false;
      await firestore.runTransaction(async (transaction) => {
         const [messageSnapshot, currentSnapshot] = await Promise.all([
            transaction.get(ref),
            transaction.get(lastSeenRef),
         ]);
         if (!messageSnapshot.exists)
            throw new ApiError(404, 'Message not found');
         const message = parseMessage(messageSnapshot.data());
         if (message.chatId !== chatId)
            throw new ApiError(404, 'Message not found');
         const currentData = currentSnapshot.exists
            ? lastSeenSchema.safeParse(currentSnapshot.data())
            : null;
         if (currentSnapshot.exists && (!currentData || !currentData.success))
            throw new ApiError(500, 'Stored last-seen data is invalid');
         const currentId = currentData?.success
            ? currentData.data.lastSeenMessageId
            : undefined;
         if (currentId) {
            const currentSnapshotMessage = await transaction.get(
               messageRef(chatId, currentId)
            );
            if (currentSnapshotMessage.exists) {
               const currentMessage = parseMessage(
                  currentSnapshotMessage.data()
               );
               const isBehind =
                  message.createdAt.toMillis() <
                     currentMessage.createdAt.toMillis() ||
                  (message.createdAt.toMillis() ===
                     currentMessage.createdAt.toMillis() &&
                     message.id < currentMessage.id);
               if (isBehind) return;
            }
         }
         transaction.set(lastSeenRef, {
            userId,
            lastSeenMessageId: messageId,
            lastSeenAt: FieldValue.serverTimestamp(),
         });
         positionUpdated = true;
      });
      return { userId, lastSeenMessageId: messageId, updated: positionUpdated };
   },
};
