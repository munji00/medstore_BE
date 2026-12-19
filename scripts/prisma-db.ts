import { spawn } from 'node:child_process';
import path from 'node:path';
import { ENV } from '../src/config/env.js';
import { resolveDatabaseConnection } from '../src/infrastructure/database/pg-bridge.js';

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Usage: tsx scripts/prisma-db.ts <prisma|tsx> [args...]');
  process.exit(1);
}

const [runner, ...runnerArgs] = args;
const MIGRATION_SUBCOMMANDS = new Set(['migrate', 'db', 'introspect', 'studio']);
const forMigration = runner === 'prisma' && MIGRATION_SUBCOMMANDS.has(runnerArgs[0] || '');

const rawUrl = forMigration && process.env.DIRECT_URL ? process.env.DIRECT_URL : ENV.DATABASE_URL;
const resolved = await resolveDatabaseConnection(rawUrl, { forMigration });

let entrypoint: string;
if (runner === 'prisma') {
  entrypoint = path.resolve(process.cwd(), 'node_modules/prisma/build/index.js');
} else if (runner === 'tsx') {
  entrypoint = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
} else {
  console.error(`Unsupported runner "${runner}". Expected "prisma" or "tsx".`);
  await resolved.close();
  process.exit(1);
}

const child = spawn(process.execPath, [entrypoint, ...runnerArgs], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL: resolved.url
  }
});

child.on('exit', async (code, signal) => {
  await resolved.close().catch(() => {});
  if (signal) {
    process.kill(process.pid, signal);
  }
  process.exit(code ?? 1);
});
