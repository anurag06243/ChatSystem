import request from 'supertest';
import { createApp } from '../src/app';
import { buildTestDeps } from './helpers/deps';
import { resetDb } from './helpers/db';
import { createChat, createGroup, createUser, sendMessage } from './helpers/factories';
import { clearFirestore } from './helpers/firestore';

const deps = buildTestDeps();
const app = createApp(deps);
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let alice: string; // creator / admin
let bob: string;
let carol: string;
let dave: string;
let groupId: string;

beforeEach(async () => {
  await Promise.all([resetDb(deps.prisma), clearFirestore()]);
  alice = await createUser(app, 'Alice');
  bob = await createUser(app, 'Bob');
  carol = await createUser(app, 'Carol');
  dave = await createUser(app, 'Dave');
  groupId = await createGroup(app, alice, [bob, carol], 'Team');
});
afterAll(() => deps.prisma.$disconnect());

const post = (path: string, body: object) => request(app).post(`/chat/${groupId}${path}`).send(body);
const roles = (body: { members: { userId: string; role: string }[] }) =>
  Object.fromEntries(body.members.map((m) => [m.userId, m.role]));

describe('POST /chat/:chatId/members/add', () => {
  it('lets an admin add members', async () => {
    const res = await post('/members/add', { actorId: alice, userIds: [dave] });
    expect(res.status).toBe(200);
    expect(roles(res.body)[dave]).toBe('MEMBER');
    expect(res.body.members).toHaveLength(4);
  });

  it('skips users who are already members', async () => {
    const res = await post('/members/add', { actorId: alice, userIds: [bob, dave, dave] });
    expect(res.status).toBe(200);
    expect(res.body.members).toHaveLength(4);
  });

  it('forbids non-admins (403)', async () => {
    expect((await post('/members/add', { actorId: bob, userIds: [dave] })).status).toBe(403);
  });

  it('returns 404 for an unknown user', async () => {
    expect((await post('/members/add', { actorId: alice, userIds: [UNKNOWN_ID] })).status).toBe(404);
  });

  it('returns 400 on a 1:1 chat', async () => {
    const direct = await createChat(app, alice, bob);
    const res = await request(app).post(`/chat/${direct}/members/add`).send({ actorId: alice, userIds: [dave] });
    expect(res.status).toBe(400);
  });

  it('rejects going over 100 members and adds nobody', async () => {
    const extra = [];
    for (let i = 0; i < 97; i++) extra.push((await deps.prisma.user.create({ data: { name: `u${i}` } })).id);
    expect((await post('/members/add', { actorId: alice, userIds: extra })).status).toBe(200); // 3 + 97 = 100
    const over = await post('/members/add', { actorId: alice, userIds: [dave] });
    expect(over.status).toBe(400);
    expect(await deps.prisma.chatMember.count({ where: { chatId: groupId } })).toBe(100);
  });
});

describe('POST /chat/:chatId/members/remove', () => {
  it('lets an admin remove a member, who then loses access', async () => {
    const msg = await sendMessage(app, groupId, alice, 'hello');
    await post('/lastseen', { userId: carol, messageId: msg });

    const res = await post('/members/remove', { actorId: alice, userId: carol });
    expect(res.status).toBe(200);
    expect(roles(res.body)[carol]).toBeUndefined();

    expect((await post('/message/send', { senderId: carol, text: 'still here?' })).status).toBe(403);
    expect((await post(`/message/${msg}/read`, { userId: carol })).status).toBe(403);
    const lastSeen = await deps.firestore.doc(`chats/${groupId}/members/${carol}`).get();
    expect(lastSeen.exists).toBe(false);
  });

  it('forbids non-admins (403)', async () => {
    expect((await post('/members/remove', { actorId: bob, userId: carol })).status).toBe(403);
  });

  it('returns 404 when the user is not in the group', async () => {
    expect((await post('/members/remove', { actorId: alice, userId: dave })).status).toBe(404);
  });

  it('treats an admin removing themselves as leaving (promotes someone)', async () => {
    const res = await post('/members/remove', { actorId: alice, userId: alice });
    expect(res.status).toBe(200);
    expect(Object.values(roles(res.body))).toContain('ADMIN');
  });
});

describe('POST /chat/:chatId/leave', () => {
  it('lets a member leave', async () => {
    const res = await post('/leave', { userId: bob });
    expect(res.status).toBe(200);
    expect(roles(res.body)[bob]).toBeUndefined();
  });

  it('promotes the longest-standing member when the last admin leaves', async () => {
    await new Promise((r) => setTimeout(r, 15));
    await post('/members/add', { actorId: alice, userIds: [dave] }); // dave joins later than bob/carol
    const res = await post('/leave', { userId: alice });
    const expected = [bob, carol].sort()[0] as string; // bob and carol joined together: tie broken by id
    expect(roles(res.body)).toEqual({ [bob]: expected === bob ? 'ADMIN' : 'MEMBER', [carol]: expected === carol ? 'ADMIN' : 'MEMBER', [dave]: 'MEMBER' });
  });

  it('keeps the other admin when one of two admins leaves', async () => {
    await post('/admins', { actorId: alice, userId: bob });
    const res = await post('/leave', { userId: alice });
    expect(roles(res.body)).toEqual({ [bob]: 'ADMIN', [carol]: 'MEMBER' });
  });

  it('returns 403 for a non-member', async () => {
    expect((await post('/leave', { userId: dave })).status).toBe(403);
  });

  it('returns 400 on a 1:1 chat', async () => {
    const direct = await createChat(app, alice, bob);
    expect((await request(app).post(`/chat/${direct}/leave`).send({ userId: bob })).status).toBe(400);
  });
});

describe('POST /chat/:chatId/rename', () => {
  it('lets an admin rename the group', async () => {
    const res = await post('/rename', { actorId: alice, name: '  New name ' });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe('New name');
    expect((await request(app).get(`/chat/${groupId}`)).body.name).toBe('New name');
  });

  it('forbids non-admins (403)', async () => {
    expect((await post('/rename', { actorId: bob, name: 'Mine' })).status).toBe(403);
  });

  it('rejects a blank name (400)', async () => {
    expect((await post('/rename', { actorId: alice, name: ' ' })).status).toBe(400);
  });
});

describe('POST /chat/:chatId/admins', () => {
  it('lets an admin promote a member', async () => {
    const res = await post('/admins', { actorId: alice, userId: bob });
    expect(res.status).toBe(200);
    expect(roles(res.body)[bob]).toBe('ADMIN');
  });

  it('returns 404 when the user is not in the group', async () => {
    expect((await post('/admins', { actorId: alice, userId: dave })).status).toBe(404);
  });

  it('forbids non-admins (403)', async () => {
    expect((await post('/admins', { actorId: bob, userId: carol })).status).toBe(403);
  });
});

describe('concurrent membership changes', () => {
  it('never leaves a group without an admin when two admins leave at once', async () => {
    for (let round = 0; round < 5; round++) {
      const g = await createGroup(app, alice, [bob, carol, dave], `Round ${round}`);
      await request(app).post(`/chat/${g}/admins`).send({ actorId: alice, userId: bob });
      await Promise.all([
        request(app).post(`/chat/${g}/leave`).send({ userId: alice }),
        request(app).post(`/chat/${g}/leave`).send({ userId: bob }),
      ]);
      const admins = await deps.prisma.chatMember.count({ where: { chatId: g, role: 'ADMIN' } });
      expect(admins).toBeGreaterThan(0);
    }
  });
});
