// Builds the app and tests it over HTTP against a throwaway database named <your database>_test.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';
import { startDb } from './db.mjs';

const PORT = 3100, BASE = `http://localhost:${PORT}`;
startDb();
const url = new URL(process.env.DATABASE_URL), name = url.pathname.slice(1) + '_test';
const admin = new PrismaClient();
await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
await admin.$disconnect();
url.pathname = '/' + name;

const env = { ...process.env, DATABASE_URL: url.href, STORAGE_DIR: './storage-test', NEXT_DIST_DIR: '.next-test', APP_BASE_URL: BASE, BASE_URL: BASE, SEED_PASSWORD: 'Test-Pass-2026',
  // tests/modules.test.mjs runs a stand-in PACS and messaging gateway on this port.
  PACS_DICOMWEB_URL: 'http://localhost:3199/dicom', PACS_VIEWER_URL: 'https://viewer.example/?s={studyUid}', NOTIFY_WEBHOOK_URL: 'http://localhost:3199/messages', NOTIFY_WEBHOOK_SECRET: 'test-secret' };
const run = (...args) => new Promise((ok, no) => spawn(process.execPath, args, { stdio: 'inherit', env }).on('exit', c => (c ? no(new Error(`${args[0]} failed`)) : ok())));
await Promise.all([
  run('node_modules/next/dist/bin/next', 'build'),
  run('node_modules/prisma/build/index.js', 'migrate', 'deploy').then(() => run('prisma/seed.mjs')),
]);

const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', String(PORT)], { stdio: 'inherit', env });
let code = 1;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/health`).then(r => r.ok, () => false)) break;
    if (i > 60) throw new Error('The test server did not start.');
    await new Promise(r => setTimeout(r, 250));
  }
  code = spawnSync(process.execPath, ['--test', 'tests/flow.test.mjs', 'tests/access.test.mjs', 'tests/rules.test.mjs', 'tests/modules.test.mjs'], { stdio: 'inherit', env }).status ?? 1;
} finally { server.kill(); rmSync('storage-test', { recursive: true, force: true }); }
process.exit(code);
