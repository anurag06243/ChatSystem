# Chat Backend (PostgreSQL + Firebase Firestore)

A chat backend in **Node.js + TypeScript (strict)**: the six required APIs for 1:1 chats, plus the two
optional features, **group chats** and **message edit/delete**.

**Design document:** [High-Level Design (PDF)](docs/Chat-Backend-HLD.pdf) covers the architecture, data
model, core flows, consistency guarantees, scaling, and trade-offs. Shorter notes are in [docs/design.md](docs/design.md).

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

Tests and a full step-by-step manual walkthrough are in [Testing](#testing).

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

## Optional features (bonus)

Both optional features from the task are implemented. They reuse the same tables, collections and
membership checks as the core APIs, so nothing in the six required endpoints changes.

### Edit and delete messages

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

### Group chats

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

### Optional parameters and behaviour

| Where | Behaviour |
|---|---|
| `GET …/messages?limit=` | 1–100, default **50**. Anything else returns `400`. |
| `GET …/messages?before=<messageId>` | Loads the page older than that message (cursor paging). An unknown id returns `404`. |
| `POST /chat/create` | Calling it again for the same pair, in either order, returns `200` with the same `chatId`. |
| `POST …/read` | Repeat calls return `200` with the **first** `readAt`. |
| `POST …/lastseen` | An older message than the current pointer is accepted (`200`) but doesn't move it back. |
| `POST …/delete` | Repeat calls return `200` with the **first** `deletedAt`. |
| Group `memberIds` / `userIds` | Duplicates and the creator are ignored; adding an existing member is a no-op. |
| `TEST_DATABASE_URL` (env) | Overrides the test database (default: `DATABASE_URL` + `_test`). |
| `FIRESTORE_EMULATOR_HOST` (env) | Remove it to use a real Firebase project (see above). |

## Testing

### 1. Automated tests

The tests hit a real Postgres database and the Firestore emulator. Nothing is mocked.
The test database is your `DATABASE_URL` database with `_test` appended (e.g. `chat_app_test`), so
your dev data is never touched. Before each test the tables and the emulator are cleared.

```bash
npm run db:test:setup   # once: creates + migrates the test database
```

Then **one** of:

```bash
npm test                # if the emulator is already running (npm run emulator)
npm run test:emu        # if it is NOT running: starts it, runs the tests, stops it
```

Expected result:

```
Test Suites: 10 passed, 10 total
Tests:       115 passed, 115 total
```

Run a single suite with `npx jest tests/messageEdits.test.ts`.

> `Error: Could not start Firestore Emulator, port taken` means an emulator is already running on
> port 8080. Use `npm test` instead, or stop the other emulator first.

| Suite | Tests | Covers |
|---|---|---|
| `health` | 3 | health route, unknown route 404, malformed JSON 400 |
| `users` | 3 | create user, trimming, validation |
| `chats` | 11 | create-or-get, swapped order, 5 concurrent creates → 1 chat, list user chats |
| `chatService.race` | 1 | the lost-race path (unique violation → return the winner's chat) |
| `messages` | 18 | send, membership, text limits, ordering, `limit`, `before` paging |
| `receipts` | 19 | read receipts (idempotent), last seen (forward-only), per user |
| `groups` | 10 | create group, roles, size limits, chat details |
| `groupMembers` | 22 | add / remove / leave / rename / promote, admin handover, two admins leaving at once |
| `messageEdits` | 26 | edit, soft delete, admin delete in groups, edit racing a delete |
| `testDbUrl` | 2 | test database name derivation |

### 2. Manual walkthrough (every endpoint, step by step)

Start the emulator (`npm run emulator`) and the API (`npm run dev`) in two terminals, then run the
steps below **in order** in a third one. Each step stores ids in variables that later steps use.
The commands are for **PowerShell** (Windows); a curl version for macOS/Linux is further down.
Ids in the results are shortened with `…`, and yours will differ.

**Step 0: helper.** Prints the status code and the JSON body, and returns the body.

```powershell
$B = "http://localhost:3000"
function Invoke-Chat($Method, $Path, $Body) {
  $req = @{ Uri = "$B$Path"; Method = $Method; ContentType = "application/json"; UseBasicParsing = $true }
  if ($Body) { $req.Body = ($Body | ConvertTo-Json -Compress) }
  try { $res = Invoke-WebRequest @req; $status = [int]$res.StatusCode; $text = $res.Content }
  catch { $status = [int]$_.Exception.Response.StatusCode; $text = $_.ErrorDetails.Message }
  Write-Host "$status $text"
  if ($text) { return $text | ConvertFrom-Json }
}
```

**Step 1: create three users**

```powershell
$alice = (Invoke-Chat POST /users @{ name = "Alice" }).id
$bob   = (Invoke-Chat POST /users @{ name = "Bob" }).id
$carol = (Invoke-Chat POST /users @{ name = "Carol" }).id
```
```
201 {"id":"fe08d398-…","name":"Alice","createdAt":"2026-12-24T11:07:09.864Z"}
201 {"id":"be6832ad-…","name":"Bob","createdAt":"2026-12-24T11:07:09.913Z"}
201 {"id":"c210bda9-…","name":"Carol","createdAt":"2026-12-24T11:07:09.929Z"}
```

**Step 2: create or get a 1:1 chat (API 1)**

```powershell
$chat = (Invoke-Chat POST /chat/create @{ userAId = $alice; userBId = $bob }).chatId   # new
Invoke-Chat POST /chat/create @{ userAId = $bob; userBId = $alice } | Out-Null          # same pair, swapped
Invoke-Chat POST /chat/create @{ userAId = $alice; userBId = $alice } | Out-Null        # same user twice
```
```
201 {"chatId":"26d5e8bf-…"}
200 {"chatId":"26d5e8bf-…"}
400 {"error":{"code":"BAD_REQUEST","message":"A chat needs two different users"}}
```

**Step 3: send messages (API 2)**

```powershell
$m1 = (Invoke-Chat POST "/chat/$chat/message/send" @{ senderId = $alice; text = "Hi Bob" }).id
$m2 = (Invoke-Chat POST "/chat/$chat/message/send" @{ senderId = $bob; text = "Hey Alice" }).id
Invoke-Chat POST "/chat/$chat/message/send" @{ senderId = $carol; text = "let me in" } | Out-Null   # not a member
```
```
201 {"id":"A1yezou3…","chatId":"26d5e8bf-…","senderId":"fe08d398-…","text":"Hi Bob","createdAt":"2026-12-24T11:07:09.994Z","readBy":{},"editedAt":null,"deletedAt":null}
201 {"id":"sTH5rYjo…","chatId":"26d5e8bf-…","senderId":"be6832ad-…","text":"Hey Alice","createdAt":"2026-12-24T11:07:10.018Z","readBy":{},"editedAt":null,"deletedAt":null}
403 {"error":{"code":"FORBIDDEN","message":"User c210bda9-… is not a member of chat 26d5e8bf-…"}}
```

**Step 4: fetch messages (API 3)**

```powershell
Invoke-Chat GET "/chat/$chat/messages?limit=50" | Out-Null   # both, oldest first
Invoke-Chat GET "/chat/$chat/messages?limit=1"  | Out-Null   # only the newest
Invoke-Chat GET "/chat/$chat/messages?before=$m2" | Out-Null # the page older than m2
```
```
200 [{"id":"A1yezou3…","text":"Hi Bob",…},{"id":"sTH5rYjo…","text":"Hey Alice",…}]
200 [{"id":"sTH5rYjo…","text":"Hey Alice",…}]
200 [{"id":"A1yezou3…","text":"Hi Bob",…}]
```

**Step 5: mark a message read (API 4)**

```powershell
Invoke-Chat POST "/chat/$chat/message/$m1/read" @{ userId = $bob } | Out-Null
Invoke-Chat POST "/chat/$chat/message/$m1/read" @{ userId = $bob } | Out-Null   # again: same readAt
```
```
200 {"chatId":"26d5e8bf-…","messageId":"A1yezou3…","userId":"be6832ad-…","readAt":"2026-12-24T11:07:10.203Z"}
200 {"chatId":"26d5e8bf-…","messageId":"A1yezou3…","userId":"be6832ad-…","readAt":"2026-12-24T11:07:10.203Z"}
```

**Step 6: update last seen (API 5)**

```powershell
Invoke-Chat POST "/chat/$chat/lastseen" @{ userId = $alice; messageId = $m2 } | Out-Null
Invoke-Chat POST "/chat/$chat/lastseen" @{ userId = $alice; messageId = $m1 } | Out-Null   # older: pointer stays on m2
```
```
200 {"chatId":"26d5e8bf-…","userId":"fe08d398-…","lastSeenMessageId":"sTH5rYjo…","lastSeenAt":"2026-12-24T11:07:10.345Z"}
200 {"chatId":"26d5e8bf-…","userId":"fe08d398-…","lastSeenMessageId":"sTH5rYjo…","lastSeenAt":"2026-12-24T11:07:10.345Z"}
```

**Step 7: list a user's chats (API 6)**

```powershell
Invoke-Chat GET "/user/$alice/chats" | Out-Null
```
```
200 [{"chatId":"26d5e8bf-…","type":"DIRECT","name":null,"memberIds":["be6832ad-…","fe08d398-…"],"createdAt":"2026-12-24T11:07:09.947Z"}]
```

**Step 8: edit and delete (optional feature)**

```powershell
Invoke-Chat POST "/chat/$chat/message/$m1/edit"   @{ userId = $alice; text = "Hi Bob (edited)" } | Out-Null
Invoke-Chat POST "/chat/$chat/message/$m1/edit"   @{ userId = $bob; text = "hacked" } | Out-Null   # not the sender
Invoke-Chat POST "/chat/$chat/message/$m1/delete" @{ userId = $bob } | Out-Null                     # not the sender
Invoke-Chat POST "/chat/$chat/message/$m1/delete" @{ userId = $alice } | Out-Null
Invoke-Chat POST "/chat/$chat/message/$m1/edit"   @{ userId = $alice; text = "back" } | Out-Null    # already deleted
Invoke-Chat GET  "/chat/$chat/messages" | Out-Null                                                  # still in history
```
```
200 {"id":"A1yezou3…","text":"Hi Bob (edited)","readBy":{"be6832ad-…":"2026-12-24T11:07:10.203Z"},"editedAt":"2026-12-24T11:07:10.487Z","deletedAt":null,…}
403 {"error":{"code":"FORBIDDEN","message":"Only the sender can change this message"}}
403 {"error":{"code":"FORBIDDEN","message":"Only the sender can change this message"}}
200 {"id":"A1yezou3…","text":"","editedAt":"2026-12-24T11:07:10.487Z","deletedAt":"2026-12-24T11:07:10.611Z",…}
400 {"error":{"code":"BAD_REQUEST","message":"A deleted message cannot be edited"}}
200 [{"id":"A1yezou3…","text":"","deletedAt":"2026-12-24T11:07:10.611Z",…},{"id":"sTH5rYjo…","text":"Hey Alice",…}]
```

The read receipt from step 5 survives both the edit and the delete.

**Step 9: group chats (optional feature)**

```powershell
$group = (Invoke-Chat POST /chat/group/create @{ creatorId = $alice; name = "Weekend"; memberIds = @($bob) }).chatId
Invoke-Chat POST "/chat/$group/members/add" @{ actorId = $bob;   userIds = @($carol) } | Out-Null   # Bob isn't admin
Invoke-Chat POST "/chat/$group/members/add" @{ actorId = $alice; userIds = @($carol) } | Out-Null
Invoke-Chat POST "/chat/$group/rename"      @{ actorId = $alice; name = "Weekend trip" } | Out-Null
```
```
201 {"chatId":"b98c9305-…"}
403 {"error":{"code":"FORBIDDEN","message":"Only group admins can do this"}}
200 {"chatId":"b98c9305-…","type":"GROUP","name":"Weekend","members":[{"userId":"<bob>","role":"MEMBER",…},{"userId":"<alice>","role":"ADMIN",…},{"userId":"<carol>","role":"MEMBER",…}],…}
200 {"chatId":"b98c9305-…","type":"GROUP","name":"Weekend trip",…}
```

An admin can delete anyone's message, a regular member can't:

```powershell
$spam = (Invoke-Chat POST "/chat/$group/message/send" @{ senderId = $carol; text = "buy now" }).id
Invoke-Chat POST "/chat/$group/message/$spam/delete" @{ userId = $bob } | Out-Null     # member: refused
Invoke-Chat POST "/chat/$group/message/$spam/delete" @{ userId = $alice } | Out-Null   # admin: allowed
```
```
201 {"id":"8XfYQiUY…","senderId":"<carol>","text":"buy now",…}
403 {"error":{"code":"FORBIDDEN","message":"Only the sender can change this message"}}
200 {"id":"8XfYQiUY…","senderId":"<carol>","text":"","deletedAt":"2026-12-24T11:07:30.256Z",…}
```

When the only admin leaves, the longest-standing member becomes admin. Then the new admin manages the group:

```powershell
Invoke-Chat POST "/chat/$group/leave"          @{ userId = $alice } | Out-Null                  # Bob becomes ADMIN
Invoke-Chat POST "/chat/$group/admins"         @{ actorId = $bob; userId = $carol } | Out-Null  # promote Carol
Invoke-Chat POST "/chat/$group/members/remove" @{ actorId = $bob; userId = $carol } | Out-Null  # remove Carol
Invoke-Chat POST "/chat/$group/message/send"   @{ senderId = $carol; text = "still here?" } | Out-Null
Invoke-Chat POST "/chat/$chat/members/add"     @{ actorId = $alice; userIds = @($carol) } | Out-Null   # 1:1 chat
Invoke-Chat GET  "/chat/$group" | Out-Null
```
```
200 {…,"members":[{"userId":"<bob>","role":"ADMIN",…},{"userId":"<carol>","role":"MEMBER",…}]}
200 {…,"members":[{"userId":"<bob>","role":"ADMIN",…},{"userId":"<carol>","role":"ADMIN",…}]}
200 {…,"members":[{"userId":"<bob>","role":"ADMIN",…}]}
403 {"error":{"code":"FORBIDDEN","message":"User <carol> is not a member of chat b98c9305-…"}}
400 {"error":{"code":"BAD_REQUEST","message":"This action is only available for group chats"}}
200 {"chatId":"b98c9305-…","type":"GROUP","name":"Weekend trip","createdAt":"…","members":[{"userId":"<bob>","role":"ADMIN","joinedAt":"…"}]}
```

### 3. curl (macOS / Linux)

The same core flow with curl. Replace `<A>`, `<B>`, `<C>` and `<M>` with the ids from the earlier responses.

```bash
B=http://localhost:3000; J='Content-Type: application/json'
curl -s -XPOST $B/users -H "$J" -d '{"name":"Alice"}'                       # -> 201 {"id":"<A>",...}
curl -s -XPOST $B/users -H "$J" -d '{"name":"Bob"}'                         # -> 201 {"id":"<B>",...}
curl -s -XPOST $B/chat/create -H "$J" -d '{"userAId":"<A>","userBId":"<B>"}' # -> 201 {"chatId":"<C>"}
curl -s -XPOST $B/chat/<C>/message/send -H "$J" -d '{"senderId":"<A>","text":"Hi Bob"}'  # -> 201 {"id":"<M>",...}
curl -s "$B/chat/<C>/messages?limit=50"                                     # -> 200 [ ...messages ]
curl -s -XPOST $B/chat/<C>/message/<M>/read -H "$J" -d '{"userId":"<B>"}'   # -> 200 {...,"readAt":"..."}
curl -s -XPOST $B/chat/<C>/lastseen -H "$J" -d '{"userId":"<B>","messageId":"<M>"}'  # -> 200 {...}
curl -s $B/user/<A>/chats                                                   # -> 200 [ ...chats ]
curl -s -XPOST $B/chat/<C>/message/<M>/edit -H "$J" -d '{"userId":"<A>","text":"Hi Bob!"}'  # -> 200 editedAt set
curl -s -XPOST $B/chat/<C>/message/<M>/delete -H "$J" -d '{"userId":"<A>"}'                # -> 200 text ""
```

Add `-w ' %{http_code}\n'` to any line to print the status code. [`docs/api.http`](docs/api.http)
has the same requests for the VS Code REST Client and IntelliJ HTTP client.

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
