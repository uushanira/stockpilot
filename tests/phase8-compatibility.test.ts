import bcrypt from 'bcrypt';
import { env } from '../src/config/env';
import { getQueue, initializeQueues } from '../src/services/queues';

describe('bcrypt 6 compatibility with legacy password hashes', () => {
  // Generated with bcrypt@5.1.1 from a synthetic password; no user data is used.
  const legacyHash = '$2b$10$wTJHRR0ALi0rbMs4P60iV.8868GW0vg9ZQoEv/xFUHH35O9AwREsq';

  it('accepts the matching password and rejects an incorrect password', async () => {
    await expect(bcrypt.compare('Synthetic-legacy-password-42', legacyHash)).resolves.toBe(true);
    await expect(bcrypt.compare('Synthetic-legacy-password-wrong', legacyHash)).resolves.toBe(false);
  });

  it('keeps Redis queues disabled in ordinary test runs', () => {
    expect(env.QUEUE_ENABLED).toBe(false);
    initializeQueues();
    expect(getQueue('business-check')).toBeUndefined();
  });
});
