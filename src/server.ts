import app from './app';
import { sequelize } from './config/database';
import { env } from './config/env';

const start = async (): Promise<void> => {
  try {
    await sequelize.authenticate();
    console.log('MySQL connection established');
  } catch (error) {
    console.error('Unable to connect to MySQL. Check that the server is running and the DB_HOST, DB_PORT, DB_NAME, DB_USER, and DB_PASSWORD settings are correct.');
    console.error(error instanceof Error ? error.message || error.name : 'Unknown database connection error');
    process.exitCode = 1;
    return;
  }

  const server = app.listen(env.PORT, () => {
    console.log(`StockPilot API listening on port ${env.PORT}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`${signal} received; closing HTTP server`);
    server.close(() => {
      void sequelize.close().finally(() => process.exit(0));
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

void start();
