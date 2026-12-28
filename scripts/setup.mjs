// First-time setup, safe to run again: .env -> database -> migrations -> reference and demo data.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
if (!existsSync('.env')) {
  writeFileSync('.env', readFileSync('.env.example', 'utf8')
    .replace('change-me', randomBytes(18).toString('hex'))
    .replace('replace-with-a-long-random-secret', randomBytes(32).toString('hex')), { mode: 0o600 });
  console.log('Created .env with random secrets.');
}
process.loadEnvFile('.env');
const { startDb } = await import('./db.mjs');
startDb();
for (const args of [['node_modules/prisma/build/index.js', 'migrate', 'deploy'], ['node_modules/prisma/build/index.js', 'generate'], ['prisma/seed.mjs']]) {
  if (spawnSync(process.execPath, args, { stdio: 'inherit' }).status !== 0) process.exit(1);
}
console.log('\nReady. Run `npm run dev` and open http://localhost:3000');
