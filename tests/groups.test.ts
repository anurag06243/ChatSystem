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
let dave: string;

beforeEach(async () => {
  await Promise.all([resetDb(deps.prisma), clearFirestore()]);
  alice = await createUser(app, 'Alice');
  bob = await createUser(app, 'Bob');
  carol = await createUser(app, 'Carol');
  dave = await createUser(app, 'Dave');
});
afterAll(() => deps.prisma.$disconnect());

const roles = (body: { members: { userId: string; role: string }[] }) =>
  Object.fromEntries(body.members.map((m) => [m.userId, m.role]));

describe('POST /chat/group/create', () => {
  it('creates a group with the creator as admin', async () => {
    const res = await request(app)
      .post('/chat/group/create')
      .send({ creatorId: alice, name: '  Weekend trip ', memberIds: [bob, carol] });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ chatId: expect.any(String) });

    const details = await request(app).get(`/chat/${res.body.chatId}`);
    expect(details.status).toBe(200);
    expect(details.body).toMatchObject({ chatId: res.body.chatId, type: 'GROUP', name: 'Weekend trip' });
    expect(roles(details.body)).toEqual({ [alice]: 'ADMIN', [bob]: 'MEMBER', [carol]: 'MEMBER' });
  });

  it('ignores the creator and duplicates inside memberIds', async () => {
    const chatId = await createGroup(app, alice, [alice, bob, bob]);
    const details = await request(app).get(`/chat/${chatId}`);
    expect(details.body.members).toHaveLength(2);
  });

  it('needs at least one member besides the creator (400)', async () => {
    const res = await request(app).post('/chat/group/create').send({ creatorId: alice, name: 'Solo', memberIds: [alice] });
    expect(res.status).toBe(400);
  });

  it('rejects more than 100 members in total (400)', async () => {
    const ids = Array.from({ length: 100 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
    const res = await request(app).post('/chat/group/create').send({ creatorId: alice, name: 'Big', memberIds: ids });
    expect(res.status).toBe(400);
  });

  it('returns 404 when a member does not exist', async () => {
    const res = await request(app).post('/chat/group/create').send({ creatorId: alice, name: 'X', memberIds: [bob, UNKNOWN_ID] });
    expect(res.status).toBe(404);
  });

  it('rejects a blank name (400)', async () => {
    const res = await request(app).post('/chat/group/create').send({ creatorId: alice, name: '  ', memberIds: [bob] });
    expect(res.status).toBe(400);
  });

  it('shows up in each member chat list with its name', async () => {
    const chatId = await createGroup(app, alice, [bob, carol], 'Team');
    const res = await request(app).get(`/user/${carol}/chats`);
    expect(res.body).toEqual([
      { chatId, type: 'GROUP', name: 'Team', memberIds: [alice, bob, carol].sort(), createdAt: expect.any(String) },
    ]);
  });

  it('lets members send and read messages, but not outsiders', async () => {
    const chatId = await createGroup(app, alice, [bob, carol]);
    await sendMessage(app, chatId, alice, 'hi all');
    await sendMessage(app, chatId, carol, 'hey');
    const list = await request(app).get(`/chat/${chatId}/messages`);
    expect(list.body.map((m: { text: string }) => m.text)).toEqual(['hi all', 'hey']);

    const outsider = await request(app).post(`/chat/${chatId}/message/send`).send({ senderId: dave, text: 'let me in' });
    expect(outsider.status).toBe(403);
  });
});

describe('GET /chat/:chatId', () => {
  it('returns 1:1 chats with type DIRECT and no name', async () => {
    const chatId = await createChat(app, alice, bob);
    const res = await request(app).get(`/chat/${chatId}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ chatId, type: 'DIRECT', name: null });
    expect(res.body.members.map((m: { userId: string }) => m.userId).sort()).toEqual([alice, bob].sort());
  });

  it('returns 404 for an unknown chat', async () => {
    expect((await request(app).get(`/chat/${UNKNOWN_ID}`)).status).toBe(404);
  });
});
