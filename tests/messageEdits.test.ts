import request from 'supertest';
import { createApp } from '../src/app';
import { buildTestDeps } from './helpers/deps';
import { resetDb } from './helpers/db';
import { createChat, createUser, sendMessage } from './helpers/factories';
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
