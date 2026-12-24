import request from 'supertest';
import { createApp } from '../src/app';
import { buildTestDeps } from './helpers/deps';
import { resetDb } from './helpers/db';
import { createChat, createGroup, createUser, sendMessage } from './helpers/factories';
import { clearFirestore } from './helpers/firestore';

const deps = buildTestDeps();
const app = createApp(deps);
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let alice: string;
let bob: string;
let carol: string;
let chatId: string;
let messageId: string;

const editUrl = (chat: string, message: string) => `/chat/${chat}/message/${message}/edit`;
const deleteUrl = (chat: string, message: string) => `/chat/${chat}/message/${message}/delete`;

beforeEach(async () => {
  await Promise.all([resetDb(deps.prisma), clearFirestore()]);
  alice = await createUser(app, 'Alice');
  bob = await createUser(app, 'Bob');
  carol = await createUser(app, 'Carol');
  chatId = await createChat(app, alice, bob);
  messageId = await sendMessage(app, chatId, alice, 'helo');
});
afterAll(() => deps.prisma.$disconnect());

describe('POST /chat/:chatId/message/:messageId/edit', () => {
  it('lets the sender change the text and sets editedAt', async () => {
    const res = await request(app).post(editUrl(chatId, messageId)).send({ userId: alice, text: '  hello  ' });
    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      id: messageId,
      chatId,
      senderId: alice,
      text: 'hello',
      createdAt: expect.any(String),
      readBy: {},
      editedAt: expect.any(String),
      deletedAt: null,
    });
    expect(Date.parse(res.body.editedAt)).toBeGreaterThanOrEqual(Date.parse(res.body.createdAt));
  });

  it('shows the edited text in the message list', async () => {
    await request(app).post(editUrl(chatId, messageId)).send({ userId: alice, text: 'hello' });
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].text).toBe('hello');
    expect(res.body[0].editedAt).toEqual(expect.any(String));
  });

  it('returns null editedAt and deletedAt for a message never changed', async () => {
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(res.body[0].editedAt).toBeNull();
    expect(res.body[0].deletedAt).toBeNull();
  });

  it('keeps read receipts when the text changes', async () => {
    await request(app).post(`/chat/${chatId}/message/${messageId}/read`).send({ userId: bob });
    const res = await request(app).post(editUrl(chatId, messageId)).send({ userId: alice, text: 'hello' });
    expect(Object.keys(res.body.readBy)).toEqual([bob]);
  });

  it('rejects another member editing (403) and leaves the text unchanged', async () => {
    const res = await request(app).post(editUrl(chatId, messageId)).send({ userId: bob, text: 'hacked' });
    expect(res.status).toBe(403);
    const doc = await deps.firestore.doc(`chats/${chatId}/messages/${messageId}`).get();
    expect(doc.get('text')).toBe('helo');
  });

  it('rejects a user outside the chat (403)', async () => {
    const res = await request(app).post(editUrl(chatId, messageId)).send({ userId: carol, text: 'x' });
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown message, a message of another chat, or an unknown chat', async () => {
    const other = await createChat(app, alice, carol);
    const otherMessage = await sendMessage(app, other, alice, 'elsewhere');
    const cases = [editUrl(chatId, 'missing'), editUrl(chatId, otherMessage), editUrl(UNKNOWN_ID, messageId)];
    for (const url of cases) {
      const res = await request(app).post(url).send({ userId: alice, text: 'x' });
      expect(res.status).toBe(404);
    }
  });

  it.each([[''], ['   '], ['x'.repeat(4001)]])('rejects invalid text %#', async (text) => {
    const res = await request(app).post(editUrl(chatId, messageId)).send({ userId: alice, text });
    expect(res.status).toBe(400);
  });

  it('rejects malformed ids (400)', async () => {
    const bad = await request(app).post(editUrl('not-a-uuid', messageId)).send({ userId: alice, text: 'x' });
    expect(bad.status).toBe(400);
    const badUser = await request(app).post(editUrl(chatId, messageId)).send({ userId: 'nope', text: 'x' });
    expect(badUser.status).toBe(400);
  });
});

describe('POST /chat/:chatId/message/:messageId/delete', () => {
  it('lets the sender delete: text is cleared and deletedAt is set', async () => {
    const res = await request(app).post(deleteUrl(chatId, messageId)).send({ userId: alice });
    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      id: messageId,
      chatId,
      senderId: alice,
      text: '',
      createdAt: expect.any(String),
      readBy: {},
      editedAt: null,
      deletedAt: expect.any(String),
    });
    const doc = await deps.firestore.doc(`chats/${chatId}/messages/${messageId}`).get();
    expect(doc.get('text')).toBe('');
  });

  it('keeps the deleted message in history so paging still works', async () => {
    const later = await sendMessage(app, chatId, bob, 'after');
    await request(app).post(deleteUrl(chatId, messageId)).send({ userId: alice });
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(res.body.map((m: { id: string }) => m.id)).toEqual([messageId, later]);
    expect(res.body[0].deletedAt).toEqual(expect.any(String));
    const older = await request(app).get(`/chat/${chatId}/messages?before=${later}`);
    expect(older.body.map((m: { id: string }) => m.id)).toEqual([messageId]);
  });

  it('is idempotent: a second delete returns 200 with the first deletedAt', async () => {
    const first = await request(app).post(deleteUrl(chatId, messageId)).send({ userId: alice });
    const second = await request(app).post(deleteUrl(chatId, messageId)).send({ userId: alice });
    expect(second.status).toBe(200);
    expect(second.body.deletedAt).toBe(first.body.deletedAt);
  });

  it('refuses to edit a deleted message (400)', async () => {
    await request(app).post(deleteUrl(chatId, messageId)).send({ userId: alice });
    const res = await request(app).post(editUrl(chatId, messageId)).send({ userId: alice, text: 'back' });
    expect(res.status).toBe(400);
  });

  it('still accepts read receipts and last seen on a deleted message', async () => {
    await request(app).post(deleteUrl(chatId, messageId)).send({ userId: alice });
    const read = await request(app).post(`/chat/${chatId}/message/${messageId}/read`).send({ userId: bob });
    expect(read.status).toBe(200);
    const seen = await request(app).post(`/chat/${chatId}/lastseen`).send({ userId: bob, messageId });
    expect(seen.status).toBe(200);
  });

  it('rejects the other person in a 1:1 chat (403) and keeps the text', async () => {
    const res = await request(app).post(deleteUrl(chatId, messageId)).send({ userId: bob });
    expect(res.status).toBe(403);
    const doc = await deps.firestore.doc(`chats/${chatId}/messages/${messageId}`).get();
    expect(doc.get('text')).toBe('helo');
  });

  it('rejects a user outside the chat (403)', async () => {
    const res = await request(app).post(deleteUrl(chatId, messageId)).send({ userId: carol });
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown message, a message of another chat, or an unknown chat', async () => {
    const other = await createChat(app, alice, carol);
    const otherMessage = await sendMessage(app, other, alice, 'elsewhere');
    for (const url of [deleteUrl(chatId, 'missing'), deleteUrl(chatId, otherMessage), deleteUrl(UNKNOWN_ID, messageId)]) {
      const res = await request(app).post(url).send({ userId: alice });
      expect(res.status).toBe(404);
    }
  });

  it('rejects a malformed user id (400)', async () => {
    const res = await request(app).post(deleteUrl(chatId, messageId)).send({ userId: 'nope' });
    expect(res.status).toBe(400);
  });

  it('never brings text back when an edit races a delete', async () => {
    await Promise.all([
      request(app).post(editUrl(chatId, messageId)).send({ userId: alice, text: 'edited' }),
      request(app).post(deleteUrl(chatId, messageId)).send({ userId: alice }),
    ]);
    const doc = await deps.firestore.doc(`chats/${chatId}/messages/${messageId}`).get();
    expect(doc.get('text')).toBe('');
    expect(doc.get('deletedAt')).toBeDefined();
  });

  describe('in a group', () => {
    let groupId: string;
    let groupMessage: string;

    beforeEach(async () => {
      groupId = await createGroup(app, alice, [bob, carol]);
      groupMessage = await sendMessage(app, groupId, bob, 'spam');
    });

    it('lets an admin delete another member\'s message', async () => {
      const res = await request(app).post(deleteUrl(groupId, groupMessage)).send({ userId: alice });
      expect(res.status).toBe(200);
      expect(res.body.text).toBe('');
      expect(res.body.senderId).toBe(bob);
    });

    it('does not let an admin edit another member\'s message (403)', async () => {
      const res = await request(app).post(editUrl(groupId, groupMessage)).send({ userId: alice, text: 'nice' });
      expect(res.status).toBe(403);
    });

    it('rejects a non-admin deleting someone else\'s message (403)', async () => {
      const res = await request(app).post(deleteUrl(groupId, groupMessage)).send({ userId: carol });
      expect(res.status).toBe(403);
    });

    it('lets a member delete their own message', async () => {
      const res = await request(app).post(deleteUrl(groupId, groupMessage)).send({ userId: bob });
      expect(res.status).toBe(200);
    });

    it('lets a promoted admin delete, and a removed sender loses even their own message', async () => {
      await request(app).post(`/chat/${groupId}/admins`).send({ actorId: alice, userId: carol });
      await request(app).post(`/chat/${groupId}/members/remove`).send({ actorId: alice, userId: bob });
      const byBob = await request(app).post(deleteUrl(groupId, groupMessage)).send({ userId: bob });
      expect(byBob.status).toBe(403);
      const byCarol = await request(app).post(deleteUrl(groupId, groupMessage)).send({ userId: carol });
      expect(byCarol.status).toBe(200);
    });
  });
});
