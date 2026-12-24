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

beforeEach(async () => {
  await Promise.all([resetDb(deps.prisma), clearFirestore()]);
  alice = await createUser(app, 'Alice');
  bob = await createUser(app, 'Bob');
  carol = await createUser(app, 'Carol');
  chatId = await createChat(app, alice, bob);
});
afterAll(() => deps.prisma.$disconnect());

describe('POST /chat/:chatId/message/send', () => {
  it('stores the message in Firestore and returns it with 201', async () => {
    const res = await request(app).post(`/chat/${chatId}/message/send`).send({ senderId: alice, text: '  hi Bob  ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      chatId,
      senderId: alice,
      text: 'hi Bob',
      createdAt: expect.any(String),
      readBy: {},
      editedAt: null,
      deletedAt: null,
    });
    expect(Number.isNaN(Date.parse(res.body.createdAt))).toBe(false);

    const doc = await deps.firestore.doc(`chats/${chatId}/messages/${res.body.id}`).get();
    expect(doc.exists).toBe(true);
    expect(doc.get('text')).toBe('hi Bob');
  });

  it('rejects a sender who is not a member (403)', async () => {
    const res = await request(app).post(`/chat/${chatId}/message/send`).send({ senderId: carol, text: 'hey' });
    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown chat', async () => {
    const res = await request(app).post(`/chat/${UNKNOWN_ID}/message/send`).send({ senderId: alice, text: 'hey' });
    expect(res.status).toBe(404);
  });

  it.each([[''], ['   '], ['x'.repeat(4001)]])('rejects invalid text %#', async (text) => {
    const res = await request(app).post(`/chat/${chatId}/message/send`).send({ senderId: alice, text });
    expect(res.status).toBe(400);
  });

  it('returns 400 for a malformed chat id', async () => {
    const res = await request(app).post('/chat/abc/message/send').send({ senderId: alice, text: 'hey' });
    expect(res.status).toBe(400);
  });
});

describe('GET /chat/:chatId/messages', () => {
  it('returns messages oldest-first in send order', async () => {
    for (const text of ['one', 'two', 'three', 'four']) {
      await sendMessage(app, chatId, text === 'two' ? bob : alice, text);
    }
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(res.status).toBe(200);
    expect(res.body.map((m: { text: string }) => m.text)).toEqual(['one', 'two', 'three', 'four']);
  });

  it('returns only the latest `limit` messages', async () => {
    for (const text of ['m1', 'm2', 'm3', 'm4', 'm5']) await sendMessage(app, chatId, alice, text);
    const res = await request(app).get(`/chat/${chatId}/messages?limit=2`);
    expect(res.body.map((m: { text: string }) => m.text)).toEqual(['m4', 'm5']);
  });

  it('pages backwards with `before`', async () => {
    const ids: string[] = [];
    for (const text of ['m1', 'm2', 'm3', 'm4', 'm5']) ids.push(await sendMessage(app, chatId, alice, text));
    const res = await request(app).get(`/chat/${chatId}/messages?limit=2&before=${ids[3]}`);
    expect(res.status).toBe(200);
    expect(res.body.map((m: { text: string }) => m.text)).toEqual(['m2', 'm3']);
  });

  it('returns 404 when `before` is not a message of this chat', async () => {
    const res = await request(app).get(`/chat/${chatId}/messages?before=doesNotExist`);
    expect(res.status).toBe(404);
  });

  it('defaults to 50 messages', async () => {
    const batch = deps.firestore.batch();
    for (let i = 0; i < 55; i++) {
      batch.set(deps.firestore.collection(`chats/${chatId}/messages`).doc(), {
        senderId: alice,
        text: `m${i}`,
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
        readBy: {},
      });
    }
    await batch.commit();
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(res.body).toHaveLength(50);
    expect(res.body[49].text).toBe('m54');
  });

  it('returns an empty list for a chat with no messages', async () => {
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it.each([['0'], ['101'], ['abc'], ['1.5']])('rejects limit=%s with 400', async (limit) => {
    const res = await request(app).get(`/chat/${chatId}/messages?limit=${limit}`);
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown chat', async () => {
    const res = await request(app).get(`/chat/${UNKNOWN_ID}/messages`);
    expect(res.status).toBe(404);
  });
});
