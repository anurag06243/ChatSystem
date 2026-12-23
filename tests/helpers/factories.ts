import request from 'supertest';
import type { Express } from 'express';

export async function createUser(app: Express, name = 'user'): Promise<string> {
  const res = await request(app).post('/users').send({ name });
  if (res.status !== 201) throw new Error(`createUser failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id as string;
}

export async function createChat(app: Express, userAId: string, userBId: string): Promise<string> {
  const res = await request(app).post('/chat/create').send({ userAId, userBId });
  if (res.status !== 201 && res.status !== 200) {
    throw new Error(`createChat failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return res.body.chatId as string;
}
