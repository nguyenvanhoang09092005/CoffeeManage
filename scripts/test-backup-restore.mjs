import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { AUTH_STUB_SQL, buildTestDatabaseUrl } from './db-test-utils.mjs';

const ROOT = process.cwd();
const databaseUrl = process.env.DATABASE_URL?.trim();
const dockerContainer = process.env.DOCKER_PG_CONTAINER?.trim() || 'coffee-manage-postgres-dev';
const dockerPgUser = process.env.DOCKER_PG_USER?.trim() || 'postgres';
const suffix = `${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
const sourceDb = `cafe_backup_src_${suffix}`;
const restoreDb = `cafe_backup_dst_${suffix}`;
const migrationsDir = join(ROOT, 'supabase', 'migrations');

function hasCmd(cmd, args) {
  const res = spawnSync(cmd, args, { encoding: 'utf8' });
  return !res.error && res.status === 0;
}

function isDockerRunning(name) {
  const res = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', name], {
    encoding: 'utf8',
  });
  return !res.error && res.status === 0 && res.stdout.trim() === 'true';
}

function createPgRunner() {
  if (hasCmd('psql', ['--version']) && hasCmd('pg_dump', ['--version']) && databaseUrl) {
    return {
      mode: 'psql',
      runSql(dbName, sql) {
        const url = dbName === 'postgres' ? databaseUrl : buildTestDatabaseUrl(databaseUrl, dbName);
        return spawnSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-t', '-A'], {
          input: sql,
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        });
      },
      runSqlFile(dbName, filePath) {
        const url = dbName === 'postgres' ? databaseUrl : buildTestDatabaseUrl(databaseUrl, dbName);
        return spawnSync('psql', [url, '-v', 'ON_ERROR_STOP=1', '-t', '-A', '-f', filePath], {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        });
      },
      dumpSql(dbName) {
        const url = buildTestDatabaseUrl(databaseUrl, dbName);
        return spawnSync('pg_dump', ['--no-owner', '--no-privileges', url], {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        });
      },
    };
  }

  if (isDockerRunning(dockerContainer)) {
    return {
      mode: `docker:${dockerContainer}`,
      runSql(dbName, sql) {
        return spawnSync(
          'docker',
          ['exec', '-i', dockerContainer, 'psql', '-U', dockerPgUser, '-d', dbName, '-v', 'ON_ERROR_STOP=1', '-t', '-A'],
          { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
        );
      },
      dumpSql(dbName) {
        return spawnSync(
          'docker',
          ['exec', '-i', dockerContainer, 'pg_dump', '-U', dockerPgUser, '-d', dbName, '--no-owner', '--no-privileges'],
          { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
        );
      },
    };
  }

  return null;
}

function assertOk(res, step) {
  if (res.error || res.status !== 0) {
    const parts = [res.stderr?.trim(), res.error?.message?.trim(), res.stdout?.trim()].filter(Boolean);
    const detail = parts.join('\n') || 'unknown error';
    console.error(`[test:backup-restore] FAILED at ${step}:`);
    console.error(detail);
    if (process.env.GITHUB_ACTIONS === 'true') {
      const summary = detail.split(/\r?\n/).slice(0, 6).join(' | ');
      console.error(`::error::[test:backup-restore] FAILED at ${step}: ${summary}`);
    }
    process.exit(1);
  }
}

function encryptAndDecrypt(plaintext, workDir) {
  if (hasCmd('age', ['--version']) && hasCmd('age-keygen', ['--version'])) {
    const keyFile = join(workDir, 'test.age.key');
    const plainFile = join(workDir, 'dump.sql');
    const encFile = join(workDir, 'dump.sql.age');
    const decFile = join(workDir, 'dump.restored.sql');

    writeFileSync(plainFile, plaintext, 'utf8');
    const keygen = spawnSync('age-keygen', ['-o', keyFile], { encoding: 'utf8' });
    assertOk(keygen, 'age-keygen');
    const pubKeyLine = (keygen.stderr || keygen.stdout)
      .split('\n')
      .find((line) => line.startsWith('Public key:'));
    const pubKey = pubKeyLine?.replace('Public key:', '').trim();
    if (!pubKey) {
      throw new Error('Could not parse public key from age-keygen output');
    }

    assertOk(spawnSync('age', ['-r', pubKey, '-o', encFile, plainFile], { encoding: 'utf8' }), 'age encrypt');
    assertOk(spawnSync('age', ['-d', '-i', keyFile, '-o', decFile, encFile], { encoding: 'utf8' }), 'age decrypt');
    return { cipher: 'age', recovered: readFileSync(decFile, 'utf8') };
  }

  // Fallback encryption round-trip when `age` binary is not installed locally
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  return { cipher: 'aes-256-gcm-fallback', recovered: decrypted };
}

const runner = createPgRunner();
if (!runner) {
  console.error(
    `[test:backup-restore] FAILED: neither local psql/pg_dump+DATABASE_URL nor Docker container (${dockerContainer}) is available.`,
  );
  process.exit(1);
}

const startedAt = Date.now();
const workDir = mkdtempSync(join(tmpdir(), 'cafe-erp-backup-test-'));

try {
  console.log(`[test:backup-restore] Using runner: ${runner.mode}`);

  assertOk(
    runner.runSql('postgres', `CREATE DATABASE ${sourceDb}; CREATE DATABASE ${restoreDb};`),
    'create temp databases',
  );

  // Apply auth stub + all migrations on source DB
  assertOk(runner.runSql(sourceDb, AUTH_STUB_SQL), 'apply auth stub');
  const migrationFiles = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const file of migrationFiles) {
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    assertOk(runner.runSql(sourceDb, sql), `apply migration ${file}`);
  }

  // Insert a sentinel branch row to confirm data round-trip
  assertOk(
    runner.runSql(
      sourceDb,
      `INSERT INTO public.branches (name, address, geofence_m) VALUES ('DR Restore Verification Branch', 'UAT District 1', 100);`,
    ),
    'seed sentinel row',
  );

  // pg_dump -> encrypt -> decrypt -> restore into restoreDb
  const dumpRes = runner.dumpSql(sourceDb);
  assertOk(dumpRes, 'pg_dump');

  const { cipher, recovered } = encryptAndDecrypt(dumpRes.stdout, workDir);
  if (recovered !== dumpRes.stdout) {
    throw new Error('Decrypted backup payload does not match original pg_dump output');
  }

  const restoreFile = join(workDir, 'restore.sql');
  writeFileSync(restoreFile, recovered, 'utf8');
  const restoreRes = runner.runSqlFile
    ? runner.runSqlFile(restoreDb, restoreFile)
    : runner.runSql(restoreDb, recovered);
  assertOk(restoreRes, 'restore into temp DB');

  // Verify RLS table count and sentinel row match between source and restored DB
  const verifySql = `
    SELECT
      (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true) AS rls_tables,
      (SELECT count(*) FROM public.branches WHERE name = 'DR Restore Verification Branch') AS sentinel_rows;
  `;
  const srcCheck = runner.runSql(sourceDb, verifySql);
  const dstCheck = runner.runSql(restoreDb, verifySql);
  assertOk(srcCheck, 'verify source DB');
  assertOk(dstCheck, 'verify restored DB');

  const srcVal = srcCheck.stdout.trim();
  const dstVal = dstCheck.stdout.trim();
  if (srcVal !== dstVal || !dstVal.endsWith('|1')) {
    throw new Error(`Restore mismatch: source="${srcVal}" vs restored="${dstVal}"`);
  }

  const elapsedMs = Date.now() - startedAt;
  console.log(
    `[test:backup-restore] PASS (${elapsedMs}ms, cipher=${cipher}, verified=${dstVal} [rls_tables|sentinel_rows])`,
  );
} finally {
  runner.runSql(
    'postgres',
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('${sourceDb}', '${restoreDb}') AND pid <> pg_backend_pid();
     DROP DATABASE IF EXISTS ${sourceDb};
     DROP DATABASE IF EXISTS ${restoreDb};`,
  );
  rmSync(workDir, { recursive: true, force: true });
}
