import { sequelize } from '../src/config/database';

beforeEach(() => {
  const testPath = expect.getState().testPath ?? '';
  if (testPath.includes('/tests/integration/')) return;
  jest.spyOn(sequelize.connectionManager, 'getConnection').mockRejectedValue(new Error(`Unexpected MySQL access in mocked suite: ${testPath}`));
});

afterEach(() => { jest.restoreAllMocks(); });
