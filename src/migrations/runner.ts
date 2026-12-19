import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DataTypes, QueryInterface, QueryTypes, Sequelize } from 'sequelize';
import { sequelize } from '../config/database';

interface Migration {
  up(queryInterface: QueryInterface, sequelize: Sequelize): Promise<void>;
  down(queryInterface: QueryInterface, sequelize: Sequelize): Promise<void>;
}

const migrationsDirectory = __dirname;
const metadataTable = 'SequelizeMeta';

const ensureMetadataTable = async (): Promise<void> => {
  const tables = await sequelize.getQueryInterface().showAllTables();
  const exists = tables.some((table) => String(table).toLowerCase() === metadataTable.toLowerCase());

  if (!exists) {
    await sequelize.getQueryInterface().createTable(metadataTable, {
      name: { type: DataTypes.STRING(255), allowNull: false, primaryKey: true },
    });
  }
};

const getMigrationFiles = async (): Promise<string[]> => {
  const files = await readdir(migrationsDirectory);
  return files.filter((file) => /^\d.+\.ts$/.test(file)).sort();
};

const loadMigration = async (file: string): Promise<Migration> => {
  const module = await import(pathToFileURL(path.join(migrationsDirectory, file)).href);
  if (typeof module.up !== 'function' || typeof module.down !== 'function') {
    throw new Error(`Migration ${file} must export async up() and down() functions`);
  }
  return module as Migration;
};

const getAppliedMigrations = async (): Promise<Set<string>> => {
  const rows = await sequelize.query(`SELECT name FROM \`${metadataTable}\``, {
    type: QueryTypes.SELECT,
  }) as { name: string }[];
  return new Set(rows.map((row) => row.name));
};

const run = async (direction: 'up' | 'down'): Promise<void> => {
  await sequelize.authenticate();
  await ensureMetadataTable();

  const files = await getMigrationFiles();
  const applied = await getAppliedMigrations();
  const pending = direction === 'up'
    ? files.filter((file) => !applied.has(file))
    : files.filter((file) => applied.has(file)).reverse().slice(0, 1);

  if (pending.length === 0) {
    console.log(direction === 'up' ? 'No pending migrations' : 'No migrations to revert');
    return;
  }

  for (const file of pending) {
    const migration = await loadMigration(file);
    await migration[direction](sequelize.getQueryInterface(), sequelize);
    if (direction === 'up') {
      await sequelize.getQueryInterface().bulkInsert(metadataTable, [{ name: file }], {});
      console.log(`Applied ${file}`);
    } else {
      await sequelize.getQueryInterface().bulkDelete(metadataTable, { name: file }, {});
      console.log(`Reverted ${file}`);
    }
  }
};

const direction = process.argv[2];
if (direction !== 'up' && direction !== 'down') {
  console.error('Usage: npm run migrate -- <up|down>');
  process.exitCode = 1;
} else {
  void run(direction)
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message || error.name : String(error);
      console.error('Migration command failed:', message);
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}
