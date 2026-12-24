# Chat Backend (PostgreSQL + Firebase Firestore)

A 1:1 chat backend in **Node.js + TypeScript (strict)**.

| Data | Store | Why |
|---|---|---|
| Users, chats, chat membership | **PostgreSQL** (Prisma) | Relational, needs constraints (unique 1:1 chat per pair, FK membership) |
| Messages, read receipts, last seen | **Firestore** | High write volume, per-chat sub-collections, realtime-friendly |

## Quick start

Prerequisites: **Node 20+**, **PostgreSQL 14+**, **Java 11+** (for the Firestore emulator).

```bash
npm install
cp .env.example .env            # edit DATABASE_URL if your Postgres credentials differ
npx prisma migrate deploy       # creates tables in the chat_app database

# terminal 1: Firestore emulator (no Google account needed)
npm run emulator

# terminal 2: API on http://localhost:3000
npm run dev
```

### Tests

Tests hit a real Postgres database and the Firestore emulator. Nothing is mocked.
The test database is your `DATABASE_URL` database with `_test` appended (e.g. `chat_app_test`).
It uses the same credentials, so editing `.env` once is enough. Set `TEST_DATABASE_URL` to override it.

```bash
npm run db:test:setup   # once: creates + migrates the test database
npm test                # emulator already running (npm run emulator)
npm run test:emu        # or: starts the emulator, runs tests, stops it
```

### Using a real Firebase project instead of the emulator

Remove `FIRESTORE_EMULATOR_HOST` from `.env`, then set `FIREBASE_PROJECT_ID` and
`GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json`. No code changes needed.

## API

All bodies are JSON. Errors always look like `{ "error": { "code": "...", "message": "..." } }`
with `400` (validation), `403` (not a chat member, or not allowed), `404` (missing user/chat/message).

| # | Method & path | Body / query | Success |
|---|---|---|---|
| – | `POST /users` | `{ name }` | `201` user (helper to create test users) |
| 1 | `POST /chat/create` | `{ userAId, userBId }` | `201 { chatId }` new · `200 { chatId }` existing |
| 2 | `POST /chat/:chatId/message/send` | `{ senderId, text }` | `201` message |
| 3 | `GET /chat/:chatId/messages` | `?limit=50&before=<messageId>` | `200` messages, oldest → newest |
| 4 | `POST /chat/:chatId/message/:messageId/read` | `{ userId }` | `200 { chatId, messageId, userId, readAt }` |
| 5 | `POST /chat/:chatId/lastseen` | `{ userId, messageId }` | `200 { chatId, userId, lastSeenMessageId, lastSeenAt }` |
| 6 | `GET /user/:userId/chats` | – | `200 [{ chatId, type, name, memberIds, createdAt }]` |

Message shape:

```json
{ "id": "AAKLJP3m3pmKuPhs2Y6z", "chatId": "0db8…", "senderId": "bda8…", "text": "Hi Bob",
  "createdAt": "2026-12-23T19:55:02.753Z", "readBy": { "8942…": "2026-12-23T19:55:02.859Z" },
  "editedAt": null, "deletedAt": null }
```

Runnable examples: [`docs/api.http`](docs/api.http) (VS Code REST Client / IntelliJ HTTP client), or with curl:

```bash
B=http://localhost:3000; J='Content-Type: application/json'
curl -s -XPOST $B/users -H "$J" -d '{"name":"Alice"}'                       # -> {"id":"<A>",...}
curl -s -XPOST $B/users -H "$J" -d '{"name":"Bob"}'                         # -> {"id":"<B>",...}
curl -s -XPOST $B/chat/create -H "$J" -d '{"userAId":"<A>","userBId":"<B>"}' # -> {"chatId":"<C>"}
curl -s -XPOST $B/chat/<C>/message/send -H "$J" -d '{"senderId":"<A>","text":"Hi Bob"}'  # -> {"id":"<M>",...}
curl -s "$B/chat/<C>/messages?limit=50"
curl -s -XPOST $B/chat/<C>/message/<M>/read -H "$J" -d '{"userId":"<B>"}'
curl -s -XPOST $B/chat/<C>/lastseen -H "$J" -d '{"userId":"<B>","messageId":"<M>"}'
curl -s $B/user/<A>/chats
```

### Edit and delete messages (bonus)

| Method & path | Body | Success |
|---|---|---|
| `POST /chat/:chatId/message/:messageId/edit` | `{ userId, text }` | `200` message with `editedAt` |
| `POST /chat/:chatId/message/:messageId/delete` | `{ userId }` | `200` message with `text: ""` and `deletedAt` |

- Only the sender can edit, and only while still in the chat. Text follows the same rules as sending.
- The sender can delete their own message. In a group, an admin can delete any message (but not edit it).
- Delete is a soft delete: the message stays in history with its text cleared, so paging cursors,
  read receipts and last-seen pointers that refer to it keep working. Deleting twice keeps the first `deletedAt`.
- A deleted message can't be edited (`400`). Someone else's message returns `403`.
- Both run in a Firestore transaction, so an edit racing a delete can never bring the text back.

### Group chats (bonus)

The creator of a group is its admin. Only admins can add or remove members, rename the group or
promote someone to admin. Anyone can leave. Sending, reading, receipts and last seen work exactly as
in 1:1 chats.

| Method & path | Body | Success |
|---|---|---|
| `POST /chat/group/create` | `{ creatorId, name, memberIds }` | `201 { chatId }` |
| `GET /chat/:chatId` | – | `200 { chatId, type, name, createdAt, members: [{ userId, role, joinedAt }] }` |
| `POST /chat/:chatId/members/add` | `{ actorId, userIds }` | `200` chat details (admin only) |
| `POST /chat/:chatId/members/remove` | `{ actorId, userId }` | `200` chat details (admin only) |
| `POST /chat/:chatId/leave` | `{ userId }` | `200` chat details |
| `POST /chat/:chatId/rename` | `{ actorId, name }` | `200` chat details (admin only) |
| `POST /chat/:chatId/admins` | `{ actorId, userId }` | `200` chat details (admin only) |

Rules:
- A group has at least one member besides the creator and at most **100** members.
- Duplicate ids and the creator inside `memberIds` are ignored. Adding someone who is already a member is a no-op.
- Non-admin management returns `403`, a target who isn't in the group `404`, and group actions on a 1:1 chat `400`.
- When the last admin leaves, the longest-standing member becomes admin.
- Removed members lose access at once, and their last-seen record is deleted.
- Membership changes lock the chat row (`SELECT … FOR UPDATE`), so two admins leaving at the same
  time can't leave a group without an admin, and concurrent adds can't go over the limit.

## Data model

**PostgreSQL**

```
users(id uuid PK, name, created_at)
chats(id uuid PK, type DIRECT|GROUP, direct_key UNIQUE NULL, name NULL, created_at)
chat_members(chat_id FK, user_id FK, role ADMIN|MEMBER, joined_at, PK(chat_id, user_id), INDEX(user_id))
```

**Firestore**

```
chats/{chatId}/messages/{messageId}  { senderId, text, createdAt: serverTimestamp, readBy: { userId: Timestamp },
                                       editedAt?, deletedAt? }
chats/{chatId}/members/{userId}      { lastSeenMessageId, lastSeenMessageCreatedAt, lastSeenAt }
```

## Design decisions

- **Create-or-get is race-safe.** A 1:1 chat stores `direct_key = sorted(userA, userB).join(':')`
  under a unique index. `(A,B)` and `(B,A)` map to the same row. When two requests race, the loser
  hits the unique violation (Prisma `P2002`) and returns the winner's chat.
- **Server-side ordering.** `createdAt` is Firestore's `serverTimestamp()`, never the client's clock.
  Messages are ordered by `(createdAt, documentId)`, so the order is total even when timestamps tie.
- **Cursor pagination.** `GET …/messages` returns the newest `limit` messages (1–100, default 50) in
  oldest-first order. Pass the oldest id you have as `before` to load the previous page.
- **Idempotent read receipts.** A Firestore transaction sets `readBy.{userId}` only once, so repeated
  calls keep the first read time.
- **Last seen only moves forward.** A transaction compares the new message's `(createdAt, id)` with the
  stored pointer. A stale or out-of-order update (e.g. from a second device) never moves it back.
- **Membership is enforced** (from Postgres) for send, edit, delete, mark-read and last-seen.
- **Firestore security rules deny all client access** ([`firestore.rules`](firestore.rules)). Only this
  API (Admin SDK) reads and writes.
- **Layered code:** `routes → controllers → services → repositories`. Every request part is validated
  with zod, and a single error middleware maps typed `AppError`s to HTTP codes.

## Project layout

```
src/
  app.ts            createApp(deps): express app, used by server and tests
  server.ts         entry point, graceful shutdown
  container.ts      dependency wiring
  config/env.ts     env validation (zod)
  db/               Prisma + Firestore clients
  routes/  controllers/  services/  repositories/  validation/  middlewares/  errors/  types/
prisma/             schema + migrations
tests/              integration tests (Jest + Supertest)
```

## Not in scope / next steps

- **Auth:** user ids come from the request, as the task specifies. In production they would come from
  a verified token (e.g. Firebase Auth), and `GET …/messages` would also check membership.
- Realtime: clients can subscribe to `chats/{chatId}/messages` with Firestore listeners once auth rules exist.
