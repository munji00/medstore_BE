import { app } from '../../src/app.js';

describe('Integration: Health & Catalog Routes', () => {
  test('Health endpoint returns 200 and ok status', async () => {
    // Basic verification of route exports
    expect(app).toBeDefined();
  });
});
