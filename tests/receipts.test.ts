import request from 'supertest';
import { createApp } from '../src/app';
import { buildTestDeps } from './helpers/deps';
import { resetDb } from './helpers/db';
import { createChat, createUser, sendMessage } from './helpers/factories';
import { clearFirestore } from './helpers/firestore';

const deps = buildTestDeps();
const app = createApp(deps);
const UNKNOWN_CHAT = '00000000-0000-4000-8000-000000000000';

let alice: string;
let bob: string;
let carol: string;
let chatId: string;
let msgId: string;

beforeEach(async () => {
  await Promise.all([resetDb(deps.prisma), clearFirestore()]);
  alice = await createUser(app, 'Alice');
  bob = await createUser(app, 'Bob');
  carol = await createUser(app, 'Carol');
  chatId = await createChat(app, alice, bob);
  msgId = await sendMessage(app, chatId, alice, 'hello');
});
afterAll(() => deps.prisma.$disconnect());

const markRead = (c: string, m: string, userId: string) =>
  request(app).post(`/chat/${c}/message/${m}/read`).send({ userId });
const lastSeen = (c: string, userId: string, messageId: string) =>
  request(app).post(`/chat/${c}/lastseen`).send({ userId, messageId });

describe('POST /chat/:chatId/message/:messageId/read', () => {
  it('records a read receipt and returns it', async () => {
    const res = await markRead(chatId, msgId, bob);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ chatId, messageId: msgId, userId: bob, readAt: expect.any(String) });
  });

  it('shows the receipt in GET messages readBy', async () => {
    const { status, body: receipt } = await markRead(chatId, msgId, bob);
    expect(status).toBe(200);
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(res.body[0].readBy).toStrictEqual({ [bob]: receipt.readAt });
  });

  it('is idempotent: a second read keeps the first readAt', async () => {
    const first = await markRead(chatId, msgId, bob);
    await new Promise((r) => setTimeout(r, 20));
    const second = await markRead(chatId, msgId, bob);
    expect(second.status).toBe(200);
    expect(second.body.readAt).toBe(first.body.readAt);
  });

  it('keeps receipts from different users side by side', async () => {
    await markRead(chatId, msgId, bob);
    await markRead(chatId, msgId, alice);
    const res = await request(app).get(`/chat/${chatId}/messages`);
    expect(Object.keys(res.body[0].readBy).sort()).toEqual([alice, bob].sort());
  });

  it('returns 403 for a non-member', async () => {
    expect((await markRead(chatId, msgId, carol)).status).toBe(403);
  });

  it('returns 404 for an unknown message', async () => {
    expect((await markRead(chatId, 'nope123', bob)).status).toBe(404);
  });

  it('returns 404 for a message that belongs to another chat', async () => {
    const otherChat = await createChat(app, bob, carol);
    const otherMsg = await sendMessage(app, otherChat, carol, 'secret');
    expect((await markRead(chatId, otherMsg, bob)).status).toBe(404);
  });

  it('returns 404 for an unknown chat', async () => {
    expect((await markRead(UNKNOWN_CHAT, msgId, bob)).status).toBe(404);
  });

  it('returns 400 for a malformed message id', async () => {
    expect((await markRead(chatId, 'bad id!', bob)).status).toBe(400);
  });
});

describe('POST /chat/:chatId/lastseen', () => {
  it('stores the last seen message for the user in Firestore', async () => {
    const res = await lastSeen(chatId, bob, msgId);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ chatId, userId: bob, lastSeenMessageId: msgId, lastSeenAt: expect.any(String) });
    const doc = await deps.firestore.doc(`chats/${chatId}/members/${bob}`).get();
    expect(doc.get('lastSeenMessageId')).toBe(msgId);
  });

  it('moves forward to a newer message', async () => {
    const newer = await sendMessage(app, chatId, alice, 'newer');
    await lastSeen(chatId, bob, msgId);
    const res = await lastSeen(chatId, bob, newer);
    expect(res.body.lastSeenMessageId).toBe(newer);
  });

  it('never moves backwards to an older message', async () => {
    const newer = await sendMessage(app, chatId, alice, 'newer');
    await lastSeen(chatId, bob, newer);
    const res = await lastSeen(chatId, bob, msgId);
    expect(res.status).toBe(200);
    expect(res.body.lastSeenMessageId).toBe(newer);
  });

  it('tracks each user separately', async () => {
    const newer = await sendMessage(app, chatId, alice, 'newer');
    await lastSeen(chatId, bob, msgId);
    await lastSeen(chatId, alice, newer);
    const bobDoc = await deps.firestore.doc(`chats/${chatId}/members/${bob}`).get();
    expect(bobDoc.get('lastSeenMessageId')).toBe(msgId);
  });

  it('returns 403 for a non-member', async () => {
    expect((await lastSeen(chatId, carol, msgId)).status).toBe(403);
  });

  it('returns 404 for an unknown message', async () => {
    expect((await lastSeen(chatId, bob, 'nope123')).status).toBe(404);
  });

  it('returns 400 when messageId is missing', async () => {
    const res = await request(app).post(`/chat/${chatId}/lastseen`).send({ userId: bob });
    expect(res.status).toBe(400);
  });
});

describe('reserved Firestore ids', () => {
  it('returns 400 (not 500) for a reserved message id on read', async () => {
    expect((await markRead(chatId, '__x__', bob)).status).toBe(400);
  });

  it('returns 400 (not 500) for a reserved message id on lastseen', async () => {
    expect((await lastSeen(chatId, bob, '__x__')).status).toBe(400);
  });

  it('returns 400 (not 500) for a reserved `before` cursor', async () => {
    expect((await request(app).get(`/chat/${chatId}/messages?before=__x__`)).status).toBe(400);
  });
});
