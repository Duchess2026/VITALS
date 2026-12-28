// Runs a private PostgreSQL instance in .pgdata, separate from any server already on this computer.
// Usage: node scripts/db.mjs start|stop|status
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = path.join(root, '.pgdata');
const exe = process.platform === 'win32' ? '.exe' : '';

function binDir() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const bases = ['C:/Program Files/PostgreSQL', '/usr/lib/postgresql', '/opt/homebrew/opt', '/usr/local/opt'];
  for (const base of bases.filter(existsSync)) {
    const versions = readdirSync(base).filter(v => existsSync(path.join(base, v, 'bin', 'initdb' + exe)))
      .sort((a, b) => parseInt(b.replace(/\D/g, '') || '0') - parseInt(a.replace(/\D/g, '') || '0'));
    if (versions.length) return path.join(base, versions[0], 'bin');
  }
  throw new Error('PostgreSQL was not found. Install PostgreSQL 15 or newer, or set PG_BIN in .env.');
}

// stdio is not piped: on Windows the server would inherit the pipe and this process would never exit.
const run = (tool, args, env = {}) =>
  spawnSync(path.join(binDir(), tool + exe), args, { stdio: 'ignore', windowsHide: true, env: { ...process.env, ...env } }).status;

const isRunning = () => run('pg_ctl', ['-D', data, 'status']) === 0;

export function startDb() {
  if (process.env.LOCAL_PG !== '1') return;
  const url = new URL(process.env.DATABASE_URL);
  const user = decodeURIComponent(url.username), pass = decodeURIComponent(url.password), port = url.port || '5432';
  if (!existsSync(path.join(data, 'PG_VERSION'))) {
    console.log('Creating the local database in .pgdata ...');
    const pw = path.join(root, '.pgpw.tmp');
    writeFileSync(pw, pass, { mode: 0o600 });
    try {
      if (run('initdb', ['-D', data, '-U', user, '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C', `--pwfile=${pw}`]) !== 0)
        throw new Error('initdb failed.');
    } finally { rmSync(pw, { force: true }); }
  }
  if (!isRunning()) {
    const code = run('pg_ctl', ['-D', data, '-l', path.join(root, '.pgdata.log'), '-w', '-o', `-p ${port} -c listen_addresses=localhost`, 'start']);
    if (code !== 0) throw new Error(`PostgreSQL did not start on port ${port}. See .pgdata.log.`);
    console.log(`Local database running on port ${port}.`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cmd = process.argv[2];
    if (cmd === 'start') startDb();
    else if (cmd === 'stop') { if (isRunning()) run('pg_ctl', ['-D', data, '-m', 'fast', 'stop']); console.log('Local database stopped.'); }
    else console.log(isRunning() ? 'running' : 'stopped');
  } catch (e) { console.error(e.message); process.exit(1); }
}
