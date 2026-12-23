import request from 'supertest';
import { createApp } from '../src/app';
import { buildTestDeps } from './helpers/deps';
import { resetDb } from './helpers/db';

const deps = buildTestDeps();
const app = createApp(deps);

beforeEach(() => resetDb(deps.prisma));
afterAll(() => deps.prisma.$disconnect());

describe('POST /users', () => {
  it('creates a user and returns 201', async () => {
    const res = await request(app).post('/users').send({ name: '  Alice ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(String), name: 'Alice', createdAt: expect.any(String) });
  });

  it('rejects an empty name with 400', async () => {
    const res = await request(app).post('/users').send({ name: '   ' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a missing body with 400', async () => {
    const res = await request(app).post('/users');
    expect(res.status).toBe(400);
  });
});
