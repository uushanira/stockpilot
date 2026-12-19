import request from 'supertest';
import app from '../src/app';

describe('GET /api/v1/health', () => {
  it('returns the API service health status', async () => {
    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'ok',
      service: 'stockpilot-api',
    });
    expect(response.body.timestamp).toEqual(expect.any(String));
  });
});
