# Chat Backend: Design Notes

## Overview
A chat backend (1:1 and group chats) in Node.js and strict TypeScript. Users and chats live in PostgreSQL.
Messages, read receipts and last seen live in Firebase Firestore. Everything runs locally
with a few commands (Postgres + the Firestore emulator).

## Goals
- The 6 APIs: create/get chat, send, list messages, mark read, last seen, list user chats.
- Strict typing, request validation, layered architecture, central error handling.
- Runs fully offline: local Postgres + Firestore emulator.
- Integration tests for every endpoint.

## Non-goals (for now)
- Auth. User ids come in the request body/path, as the API spec defines.
- Realtime push (websockets). Clients can use Firestore listeners later.

## Firestore: emulator vs real project
- **Emulator (used):** no Google account, no secrets, works offline.
- Real Firebase project: closer to prod, but needs a service-account key.

The code is the same for both. Only the env config differs (`FIRESTORE_EMULATOR_HOST`).

## Stack
Node 20+, TypeScript (strict), Express 5, Prisma (PostgreSQL), firebase-admin, zod, Jest + Supertest.

## Architecture
`routes -> controllers -> services -> repositories`
- `repositories/`: `UserRepository`, `ChatRepository` (Prisma), `MessageRepository`, `ReceiptRepository` (Firestore)
- `services/`: business rules (membership checks, idempotent create)
- `middlewares/`: zod `validate`, `errorHandler`, `notFound`
- `errors/AppError` subclasses map to 400 / 403 / 404
- Error JSON: `{ "error": { "code", "message" } }`

## Relational schema (Postgres)
- `users(id uuid pk, name, created_at)`
- `chats(id uuid pk, type enum DIRECT|GROUP, direct_key text unique null, name null, created_at)`
- `chat_members(chat_id fk, user_id fk, joined_at, pk(chat_id,user_id))`, index on `user_id`
- `direct_key = sorted(userA,userB).join(':')`. The unique constraint makes create-or-get
  idempotent and race-safe (on P2002, read the existing chat).

## Firestore layout
- `chats/{chatId}/messages/{messageId}`: `{ senderId, text, createdAt: serverTimestamp, readBy: { [userId]: Timestamp }, editedAt?, deletedAt? }`
- `chats/{chatId}/members/{userId}`: `{ lastSeenMessageId, lastSeenMessageCreatedAt, lastSeenAt }`
- Ordering: `orderBy('createdAt','desc')` + document id as tie-breaker, `limit(n)`,
  optional `before` cursor (a messageId), returned oldest first.

## API
| Method | Path | Body / Query | Result |
|---|---|---|---|
| POST | /chat/create | userAId, userBId | 201 new / 200 existing `{chatId}` |
| POST | /chat/:chatId/message/send | senderId, text | 201 message |
| GET | /chat/:chatId/messages | limit (1-100, default 50), before? | messages ordered by time |
| POST | /chat/:chatId/message/:messageId/read | userId | receipt |
| POST | /chat/:chatId/lastseen | userId, messageId | last-seen record |
| GET | /user/:userId/chats | - | chats with memberIds |
| POST | /users | name | helper to create users |

## Rules
- userA != userB, and both users must exist (404).
- Sender / reader / last-seen user must be a chat member (403).
- Message must exist in that chat (404). Text is 1-4000 chars, trimmed.
- Never create two 1:1 chats for the same pair.
- Message order comes from the server clock, never the client.
- Marking read is idempotent (first read time kept).
- Last seen only moves forward (an older messageId doesn't move it back).

## Group chats
Groups reuse the same tables: `chats.type = GROUP`, a `name`, and `direct_key = NULL`.
`chat_members` gets a `role` column (`ADMIN | MEMBER`, default `MEMBER`).

Management options considered:
- **Admins (used):** the creator is admin; only admins add/remove members, rename and promote.
  Closest to how real chat apps behave.
- Any member manages: simpler, but anyone could remove the creator.

| Method | Path | Body | Result |
|---|---|---|---|
| POST | /chat/group/create | creatorId, name, memberIds | 201 `{chatId}` |
| GET | /chat/:chatId | - | chat with members and roles |
| POST | /chat/:chatId/members/add | actorId, userIds | 200 chat (admin only) |
| POST | /chat/:chatId/members/remove | actorId, userId | 200 chat (admin only) |
| POST | /chat/:chatId/leave | userId | 200 chat |
| POST | /chat/:chatId/rename | actorId, name | 200 chat (admin only) |
| POST | /chat/:chatId/admins | actorId, userId | 200 chat (admin only) |

Rules:
- A group needs at least 1 member besides the creator and at most 100 members in total.
  Read receipts stay on the message (`readBy` map), which is fine at this size.
- Duplicate ids and the creator inside `memberIds` are ignored; adding an existing member is a no-op.
- All users must exist (404). Non-admin management -> 403. Target not in the group -> 404.
- Management endpoints on a 1:1 chat -> 400.
- If the last admin leaves, the longest-standing member becomes admin (same transaction).
- A removed or departed user loses access at once (membership checks), and their
  last-seen document is deleted.
- Sending, reading, receipts and last seen work unchanged for groups.
- `GET /user/:userId/chats` includes `name` (null for 1:1 chats).

## Editing and deleting messages
| Method | Path | Body | Result |
|---|---|---|---|
| POST | /chat/:chatId/message/:messageId/edit | userId, text | 200 message (`editedAt` set) |
| POST | /chat/:chatId/message/:messageId/delete | userId | 200 message (`text: ""`, `deletedAt` set) |

Paths follow the existing style (verbs as POST paths) instead of PATCH/DELETE, since a DELETE
with a body is awkward for some clients and proxies.

Delete options considered:
- **Soft delete (used):** clear the text, set `deletedAt`, keep the document. Paging cursors,
  read receipts and last-seen pointers that refer to the message stay valid.
- Hard delete: simpler storage, but a `before` cursor or last-seen pointer could point at nothing.

Rules:
- The user must be a member of the chat (403); the message must be in that chat (404).
- Only the sender edits (403 otherwise). Text is 1-4000 chars, trimmed. No time limit for now.
- The sender deletes their own message; a group admin can delete any message in the group,
  but cannot edit someone else's.
- A deleted message can't be edited (400). Deleting again is a no-op that returns 200.
- Both are Firestore transactions: an edit that races a delete never restores the text.
- Messages carry `editedAt` and `deletedAt` (null when unset).
