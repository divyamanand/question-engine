import request from 'supertest';
import { describe, expect, it } from 'vitest';

describe('application bootstrap', () => {
  it('starts a real HTTP listener and closes it', async () => {
    const { createApplication } = await import('../../src/app.js');
    const app = await createApplication();
    try {
      await app.listen(0, '127.0.0.1');
      const url = await app.getUrl();
      expect(app.getHttpServer().listening).toBe(true);
      await request(url).get('/').expect(404);
    } finally {
      await app.close();
    }
    expect(app.getHttpServer().listening).toBe(false);
  });
});
