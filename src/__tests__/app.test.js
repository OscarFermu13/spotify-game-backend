const request = require('supertest');
const app = require('../app');

// Mock Prisma para aislar el test de la base de datos
jest.mock('../prisma/client', () => ({
  $queryRaw: jest.fn(),
}));

const prisma = require('../prisma/client');

describe('GET /health', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('returns 200 with ok status when DB is reachable', async () => {
    prisma.$queryRaw.mockResolvedValue([{ '1': 1 }]);

    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok' });
    expect(res.body).toHaveProperty('timestamp');
  });

  it('returns 503 with degraded status when DB is unreachable', async () => {
    prisma.$queryRaw.mockRejectedValue(new Error('Connection refused'));

    const res = await request(app).get('/health');

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'degraded', db: 'error' });
    expect(res.body).toHaveProperty('timestamp');
  });
});
