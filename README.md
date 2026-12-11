# Chat Backend

Backend for a chat app with direct and group chats. Built with Node.js, TypeScript and Express 5.

I split the data between two databases. Users, sessions, chats and memberships are in PostgreSQL (via Prisma 7). Messages, read receipts and last-seen positions are in Firestore.

## Setup

You'll need Node 22+, PostgreSQL, a Firebase project with Firestore enabled, and SMTP credentials for the auth emails.

```sh
npm ci
cp .env.example .env   # fill in the values
npm run db:deploy
npm run db:generate
npm run dev
```

Other scripts: `npm run typecheck`, `npm run build`, `npm start`. For schema changes, use `npm run db:migrate -- --name your_change`.

`GET /health` tells you the process is up.

### Environment variables

- `NODE_ENV`, `PORT` (defaults to 4000)
- `CLIENT_URL`: frontend origin, with scheme and port. Used for CORS.
- `DATABASE_URL`: e.g. `postgresql://chat_user:chat_password@localhost:5432/chat?schema=public`
- `ACCESS_TOKEN_SECRET`, `REFRESH_TOKEN_SECRET`: two different random strings, 32+ characters
- `ACCESS_TOKEN_EXPIRES_IN` (like `15m`), `REFRESH_TOKEN_EXPIRES_IN` (like `7d`)
- `EMAIL_VERIFICATION_EXPIRES_IN` (like `24h`), `PASSWORD_RESET_EXPIRES_IN` (like `30m`)
- `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`, `EMAIL_FROM`
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (write line breaks as `\n`)
- `COOKIE_DOMAIN`: optional, leave empty on localhost

Don't commit `.env` or the service account file.

The backend uses Firebase Admin, which skips security rules. If you ever let a client talk to Firestore directly, deploy the rules first with `firebase deploy --only firestore:rules`.

## How it's organised

```text
src/config/        env, Postgres, Firebase, SMTP
src/modules/auth/  authentication
src/modules/chat/  chats, groups, messages
src/modules/user/  user list and chat list
src/middlewares/   auth, validation, origin check, errors
src/utils/         JWT, cookies, passwords, responses
prisma/            schema and migrations
```

Requests go route → controller → service → repository.

Firestore layout:

```text
chats/{chatId}/messages/{messageId}
chats/{chatId}/readReceipts/{messageId}_{userId}
chats/{chatId}/lastSeen/{userId}
pendingSync/{messageId}
```

## Decisions worth explaining

**User IDs come from the token.** The API never takes a sender ID from the request, so nobody can send or read as someone else.

**No duplicate direct chats.** The two user IDs are sorted into a unique key, so simultaneous requests end up with the same chat.

**Writing to two databases.** A message is saved to Firestore first, then the chat preview is updated in Postgres. A `pendingSync` marker is written along with the message, and a worker retries any that are left over. Send an `Idempotency-Key` header (UUID) and reuse it on retry to avoid duplicate messages.

**Last seen only moves forward**, so a late request can't push it back.

## API

Responses look like `{ "success": true, "message": "...", "data": {} }`. Errors have `success: false`, a `message` and, for validation, an `errors` array of `{ field, message }`.

### Auth

Login sets HTTP-only `access_token` and `refresh_token` cookies, so browser requests need `credentials: "include"`. In production they are `Secure` with `SameSite=None` (use HTTPS). Unsafe browser requests are only accepted from `CLIENT_URL`.

Passwords need 8+ characters with upper case, lower case, a number and a symbol (bcrypt limit: 72 bytes).

All paths start with `/api/auth`.

| Endpoint                          | Body                         | Notes                                                             |
| --------------------------------- | ---------------------------- | ----------------------------------------------------------------- |
| `POST /register`                  | name, email, password        | Returns the profile and verification token, and tries to email it |
| `POST /verify-email`              | token                        | One-time use                                                      |
| `POST /resend-verification-email` | email                        | Returns a token if the account is unverified, else `null`         |
| `POST /login`                     | email, password              | Sets cookies                                                      |
| `POST /refresh-token`             | token (non-browser only)     | Rotates the session. Reusing an old token revokes it              |
| `GET /me`                         |                              | Current user                                                      |
| `POST /logout`                    |                              | Safe to call twice                                                |
| `POST /forgot-password`           | email                        | Same reply whether or not the account exists                      |
| `POST /reset-password`            | token, newPassword           | Logs out all sessions                                             |
| `POST /create-new-password`       | currentPassword, newPassword | Needs login. Logs out all sessions                                |

### Chats and messages

Login required. All paths start with `/api`.

| Endpoint                                     | Body      | Notes                                                 |
| -------------------------------------------- | --------- | ----------------------------------------------------- |
| `POST /chat/create`                          | userBId   | Returns the existing chat if there is one             |
| `POST /chat/:chatId/message/send`            | text      |                                                       |
| `GET /chat/:chatId/messages`                 |           | `limit` (max 100, default 50), `cursor`. Oldest first |
| `POST /chat/:chatId/message/:messageId/read` |           | Not allowed on your own messages                      |
| `POST /chat/:chatId/lastseen`                | messageId |                                                       |
| `GET /user/chats`                            |           | `limit`, `cursor`                                     |
| `GET /user/all`                              |           | All users                                             |
| `GET /user/count`                            |           | Number of users                                       |

### Groups

All paths start with `/api/chat/groups`. Messaging uses the same endpoints as direct chats.

| Endpoint                          | Body                       | Notes                                              |
| --------------------------------- | -------------------------- | -------------------------------------------------- |
| `GET /`                           |                            | Your groups, paginated                             |
| `POST /`                          | name, memberIds            | You become admin                                   |
| `GET /:chatId`                    |                            | Details and members                                |
| `PATCH /:chatId`                  | name                       | Admin only                                         |
| `DELETE /:chatId`                 |                            | Admin only. Removes messages too                   |
| `GET /:chatId/members`            |                            |                                                    |
| `POST /:chatId/members`           | userIds                    | Admin only                                         |
| `PATCH /:chatId/members/:userId`  | role (`ADMIN` or `MEMBER`) | Admin only                                         |
| `DELETE /:chatId/members/:userId` |                            | Admin removes, or you leave. One admin must remain |

## Known gaps

- No real-time delivery yet; clients have to fetch.
- Read receipts are saved but not returned with messages.
- No message edit or delete.
- Verification tokens are returned in API responses. That's handy for testing, but it has to go before production since it bypasses email ownership.
- Two admins leaving at the same moment could leave a group without one.
