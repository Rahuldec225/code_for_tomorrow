# Chat Backend

A Node.js 22+, TypeScript, Express 5 backend for cookie-based authentication and one-to-one chat. PostgreSQL is the source of truth for accounts, sessions, chats, and memberships. Firestore stores message and presence data. API requests use a consistent JSON response format.

## Architecture

Routes apply authentication, rate limits, and Zod validation. Controllers translate HTTP input and output. Services implement business rules and coordinate repositories. Prisma repositories own PostgreSQL queries; the message repository owns Firestore reads and writes. The API never accepts a sender or authenticated user ID from the client.

Prisma ORM 7 uses `prisma.config.ts` for CLI configuration and `@prisma/adapter-pg` for the runtime PostgreSQL connection. PostgreSQL contains `User`, `AuthToken`, `EmailVerificationToken`, `PasswordResetToken`, `Chat`, and `ChatMember`. A sorted UUID pair forms a unique direct-chat key. Each chat membership is unique by `(chatId, userId)`.

Firestore contains:

```text
chats/{chatId}/messages/{messageId}
chats/{chatId}/readReceipts/{messageId}_{userId}
chats/{chatId}/lastSeen/{userId}
pendingSync/{messageId}
```

Messages never go into PostgreSQL. A Firestore pending-sync marker is written with each message. PostgreSQL chat activity is updated afterward; a retry worker reconciles markers left behind by a failure. For reliable client retries, send a UUID `Idempotency-Key` and reuse it for that same logical message.

## Requirements and installation

- Node.js 22 or newer and npm
- PostgreSQL database
- Firebase project with Firestore enabled
- SMTP account for verification and password reset emails

```sh
npm ci
```

Copy `.env.example` to `.env`, then replace all placeholders. Keep `.env` and Firebase service-account files private; they are ignored by Git. Use two distinct random token secrets of at least 32 characters. Never put Firebase credentials in a frontend app.

Create the database and set `DATABASE_URL`, for example:

```text
postgresql://chat_user:chat_password@localhost:5432/chat?schema=public
```

In Firebase Console, enable Firestore and create a service account. Set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`. In `.env`, represent private-key line breaks using `\n`. Configure SMTP values from your email provider. `CLIENT_URL` must be the frontend origin, including scheme and port. The current Firestore queries use automatic single-field indexes; add a composite index if a future query requires one.

Apply the committed initial migration and generate the Prisma client:

```sh
npm run db:deploy
npm run db:generate
```

For local schema changes, create a migration with `npm run db:migrate -- --name descriptive_name`. Deploy Firestore rules and the checked-in index using Firebase CLI if the project uses client access to Firestore; this backend uses Firebase Admin, which bypasses client security rules:

```sh
firebase deploy --only firestore:rules
```

Run and build:

```sh
npm run dev
npm run typecheck
npm run build
npm start
```

The server checks PostgreSQL during startup and initializes Firebase Admin. `GET /health` returns a basic process health response.

## Environment variables

| Variable                                                               | Purpose                                                               |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `NODE_ENV`                                                             | `development` or `production`                                         |
| `PORT`                                                                 | HTTP port (default `4000`)                                            |
| `CLIENT_URL`                                                           | Allowed frontend origin; CORS credentials are enabled for this origin |
| `DATABASE_URL`                                                         | PostgreSQL connection string used by Prisma 7                         |
| `ACCESS_TOKEN_SECRET`                                                  | HS256 access-token signing secret, minimum 32 characters              |
| `ACCESS_TOKEN_EXPIRES_IN`                                              | Access lifetime such as `15m`                                         |
| `REFRESH_TOKEN_SECRET`                                                 | Separate HS256 refresh-token signing secret, minimum 32 characters    |
| `REFRESH_TOKEN_EXPIRES_IN`                                             | Refresh lifetime such as `7d`                                         |
| `EMAIL_VERIFICATION_EXPIRES_IN`                                        | Verification token lifetime such as `24h`                             |
| `PASSWORD_RESET_EXPIRES_IN`                                            | Reset token lifetime such as `30m`                                    |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USER`, `EMAIL_PASSWORD`             | SMTP connection details                                               |
| `EMAIL_FROM`                                                           | Sender name and address                                               |
| `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Firebase Admin service-account fields                                 |
| `COOKIE_DOMAIN`                                                        | Optional cookie domain; leave empty for localhost                     |

## Response format

Success:

```json
{ "success": true, "message": "Operation successful", "data": {} }
```

Error:

```json
{
   "success": false,
   "message": "Validation failed",
   "errors": [{ "field": "email", "message": "Invalid email address" }]
}
```

Known validation, auth, authorization, not-found, conflict, and service-availability errors use appropriate HTTP status codes. Unexpected errors return a generic 500 without a stack trace or database details.

## Authentication API

The browser flow uses HTTP-only `access_token` and `refresh_token` cookies. Tokens are not included in JSON. Cookies are `Secure` in production, use `SameSite=None` in production and `Lax` in development, and honor `COOKIE_DOMAIN`. Access cookies use `/api`; refresh cookies use `/api/auth`. Browser clients must use credentials (for example, `credentials: "include"`). In production, use HTTPS. Unsafe browser requests are restricted to `CLIENT_URL` by Origin middleware.

All request bodies are JSON. Passwords must be at least 8 characters and include lower and uppercase letters, a number, and a symbol; bcrypt inputs are limited to 72 UTF-8 bytes.

| Method and path                            | Auth                                                        | Request                                                                               | Success                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `POST /api/auth/register`                  | No                                                          | `{ "name": "Rahul", "email": "rahul@example.com", "password": "StrongPassword@123" }` | `201`, user profile and verification token; also attempts to send verification email            |
| `POST /api/auth/verify-email`              | No                                                          | `{ "token": "email-token" }`                                                          | Marks email verified; one-use token                                                            |
| `POST /api/auth/resend-verification-email` | No                                                          | `{ "email": "rahul@example.com" }`                                                    | Returns a verification token when the account exists and is unverified; otherwise `null`       |
| `POST /api/auth/login`                     | No                                                          | `{ "email": "rahul@example.com", "password": "StrongPassword@123" }`                  | User profile and auth cookies                                                                  |
| `POST /api/auth/refresh-token`             | Refresh cookie; optional body token for non-browser clients | `{}` or `{ "token": "refresh-jwt" }`                                                  | Rotates session; browser flow gets cookies, body-token flow also gets the rotated pair in JSON |
| `GET /api/auth/me`                         | Access cookie                                               | None                                                                                  | Current user profile                                                                           |
| `POST /api/auth/logout`                    | No                                                          | None                                                                                  | Revokes refresh session if present and clears cookies; safe to repeat                          |
| `POST /api/auth/forgot-password`           | No                                                          | `{ "email": "rahul@example.com" }`                                                    | Generic response whether or not account exists                                                 |
| `POST /api/auth/reset-password`            | No                                                          | `{ "token": "reset-token", "newPassword": "NewStrongPassword@123" }`                  | Resets password and revokes all sessions                                                       |
| `POST /api/auth/create-new-password`       | Access cookie                                               | `{ "currentPassword": "OldPassword@123", "newPassword": "NewPassword@123" }`          | Changes password, revokes sessions, clears cookies                                             |

Registration and reset tokens are cryptographically random; PostgreSQL stores only SHA-256 hashes. Refresh-token rotation uses a conditional database update. A previously rotated token presented again revokes the active session. Protected requests also check that the session remains active in PostgreSQL.

## Chat API

Every chat endpoint requires the `access_token` cookie. Membership is checked before Firestore access; caller-supplied sender IDs and user IDs are ignored.

| Method and path                                   | Request                                                        | Success                                                                |
| ------------------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `POST /api/chat/create`                           | `{ "userBId": "uuid" }`                                        | Creates or returns a direct chat and members                           |
| `POST /api/chat/:chatId/message/send`             | `{ "text": "Hello" }`; optional `Idempotency-Key: uuid` header | Message from Firestore; response also includes the idempotency header  |
| `GET /api/chat/:chatId/messages?limit=50&cursor=` | `limit` 1–100, default 50; opaque Firestore cursor             | Chronological page and `nextCursor`                                    |
| `POST /api/chat/:chatId/message/:messageId/read`  | None                                                           | Idempotently writes a read receipt; own messages cannot be marked read |
| `POST /api/chat/:chatId/lastseen`                 | `{ "messageId": "message-id" }`                                | Updates the caller's last-seen point only if it moves forward          |
| `GET /api/user/count`                             | Access cookie                                               | Total number of user accounts                                          |
| `GET /api/user/all`                               | Access cookie                                               | All user profiles and their total count                               |
| `GET /api/user/chats?limit=50&cursor=`            | `limit` 1–100, default 50; chat UUID cursor                    | Caller’s chats, member profiles, latest activity, and next cursor      |

Messages have `id`, `chatId`, `senderId`, `text`, `createdAt`, `updatedAt`, `edited`, and `deleted`. Read receipts use deterministic `{messageId}_{userId}` IDs. Firestore timestamps are server generated. Sending a message writes Firestore first and PostgreSQL preview second; the retry marker and periodic reconciler handle cross-database partial failure.

## Manual Postman flow

Import [`postman/chat-backend.postman_collection.json`](postman/chat-backend.postman_collection.json). Set `baseUrl`, then register two users, verify both using their email links, and log in. Postman’s cookie jar carries the HTTP-only cookies. Create a chat using the other user’s ID, send messages, and use the returned IDs to test pagination, read receipts, and last-seen. The collection includes all auth and chat endpoints and intentionally has no automated test scripts.

To exercise auth errors, try duplicate registration, an invalid verification token, wrong password, login before verification, and reusing an old refresh token after rotation. To exercise authorization, log in as a non-member and request a chat’s messages. To exercise pagination, send more than `limit` messages and pass the returned `nextCursor` as `cursor`.

## Project layout

```text
src/config/       Environment, PostgreSQL, Firebase, SMTP
src/modules/auth/ Authentication routes, controller, service, repository, validation
src/modules/chat/ Chat and message routes, controller, service, repositories, validation
src/modules/user/ User chat-list route
src/middlewares/  Authentication, validation, rate limits, origin and error handling
src/utils/        JWT, cookies, passwords, tokens, responses, errors
prisma/           Prisma 7 schema and SQL migrations
postman/          Manual API collection
```
