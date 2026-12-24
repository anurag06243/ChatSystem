import request from 'supertest';
import { createApp } from '../src/app';
import { buildTestDeps } from './helpers/deps';
import { resetDb } from './helpers/db';
import { createChat, createUser } from './helpers/factories';

const deps = buildTestDeps();
const app = createApp(deps);
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let alice: string;
let bob: string;

beforeEach(async () => {
  await resetDb(deps.prisma);
  alice = await createUser(app, 'Alice');
  bob = await createUser(app, 'Bob');
});
afterAll(() => deps.prisma.$disconnect());

describe('POST /chat/create', () => {
  it('creates a new 1:1 chat with 201', async () => {
    const res = await request(app).post('/chat/create').send({ userAId: alice, userBId: bob });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ chatId: expect.any(String) });
  });

  it('returns the existing chat with 200 on repeat', async () => {
    const first = await request(app).post('/chat/create').send({ userAId: alice, userBId: bob });
    const second = await request(app).post('/chat/create').send({ userAId: alice, userBId: bob });
    expect(second.status).toBe(200);
    expect(second.body.chatId).toBe(first.body.chatId);
  });

  it('returns the same chat when users are swapped', async () => {
    const ab = await createChat(app, alice, bob);
    const ba = await createChat(app, bob, alice);
    expect(ba).toBe(ab);
  });

  it('concurrent creates for the same pair yield one chat', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app).post('/chat/create').send(i % 2 ? { userAId: alice, userBId: bob } : { userAId: bob, userBId: alice }),
      ),
    );
    const ids = new Set(results.map((r) => r.body.chatId));
    expect(ids.size).toBe(1);
    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(await deps.prisma.chat.count()).toBe(1);
  });

  it('rejects chatting with yourself (400)', async () => {
    const res = await request(app).post('/chat/create').send({ userAId: alice, userBId: alice });
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown user', async () => {
    const res = await request(app).post('/chat/create').send({ userAId: alice, userBId: UNKNOWN_ID });
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed id', async () => {
    const res = await request(app).post('/chat/create').send({ userAId: alice, userBId: 'not-a-uuid' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /user/:userId/chats', () => {
  it('lists chats with member ids', async () => {
    const carol = await createUser(app, 'Carol');
    const ab = await createChat(app, alice, bob);
    const ac = await createChat(app, alice, carol);
    await createChat(app, bob, carol);

    const res = await request(app).get(`/user/${alice}/chats`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    const byId = Object.fromEntries(res.body.map((c: { chatId: string }) => [c.chatId, c]));
    expect(byId[ab]).toEqual({
      chatId: ab,
      type: 'DIRECT',
      name: null,
      memberIds: [alice, bob].sort(),
      createdAt: expect.any(String),
    });
    expect(byId[ac].memberIds).toEqual([alice, carol].sort());
  });

  it('returns an empty list for a user with no chats', async () => {
    const res = await request(app).get(`/user/${alice}/chats`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns 404 for an unknown user', async () => {
    const res = await request(app).get(`/user/${UNKNOWN_ID}/chats`);
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed user id', async () => {
    const res = await request(app).get('/user/abc/chats');
    expect(res.status).toBe(400);
  });
});
