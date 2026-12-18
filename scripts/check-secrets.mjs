import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();

const IGNORE_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.vite',
]);

const IGNORE_FILES = new Set([
  'package-lock.json',
]);

const FORBIDDEN_WEB_PATTERNS = [
  /service_role/i,
  /SUPABASE_SERVICE_ROLE_KEY/i,
  /CLOUDINARY_API_SECRET/i,
  /DATABASE_URL/i,
];

const POSTGRES_URL_PATTERN = /\bpostgres(?:ql)?:\/\/([^:\s/'"]+):([^@\s/'"]+)@([^\s'"/]+)/gi;

const ALLOWED_LOCAL_PG_PLACEHOLDERS = new Map([
  ['.env.example', new Set(['postgres@127.0.0.1:54322'])],
  ['.github/workflows/ci.yml', new Set(['postgres_ci_test_only@127.0.0.1:54322'])],
]);

const SECRET_PATTERNS = [
  { name: 'Private Key', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/ },
  { name: 'GitHub Token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b/ },
  { name: 'GitHub Fine-Grained PAT', regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/ },
  { name: 'Stripe Live Key', regex: /\bsk_live_[A-Za-z0-9]{20,}\b/ },
  { name: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Supabase Secret Key', regex: /\bsb_secret_[A-Za-z0-9_-]{16,}\b/ },
  { name: 'Supabase Publishable Key', regex: /\bsb_publishable_[A-Za-z0-9_-]{16,}\b/ },
  { name: 'Hardcoded JWT', regex: /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/ },
];

export function shouldSkipSecretScanFile(relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  const base = normalized.split('/').pop() ?? '';
  if (IGNORE_FILES.has(base)) return true;
  if (normalized === 'scripts/check-secrets.mjs') return true;
  if ((base === '.env' || base.startsWith('.env.')) && !base.endsWith('.example')) return true;
  return false;
}

export function scanContentForSecrets(content, relPath) {
  const normalized = relPath.replace(/\\/g, '/');
  const findings = [];

  for (const { name, regex } of SECRET_PATTERNS) {
    if (regex.test(content)) {
      findings.push(`Potential secret (${name}) found in ${normalized}`);
    }
  }

  const allowedPg = ALLOWED_LOCAL_PG_PLACEHOLDERS.get(normalized);
  POSTGRES_URL_PATTERN.lastIndex = 0;
  let pgMatch;
  while ((pgMatch = POSTGRES_URL_PATTERN.exec(content)) !== null) {
    const passHost = `${pgMatch[2]}@${pgMatch[3]}`;
    if (!allowedPg || !allowedPg.has(passHost)) {
      findings.push(`Potential secret (Postgres Connection String) found in ${normalized}`);
      break;
    }
  }

  if (normalized.startsWith('apps/web/') && !normalized.includes('.test.')) {
    for (const forbidden of FORBIDDEN_WEB_PATTERNS) {
      if (forbidden.test(content)) {
        findings.push(`Server-only secret reference (${forbidden}) found in web file: ${normalized}`);
      }
    }
  }

  return findings;
}

export function resolveMissingGitleaksBehavior(env) {
  if (env.REQUIRE_GITLEAKS === '1') {
    return 'fail';
  }
  if (env.SKIP_GITLEAKS === '1') {
    return 'skip';
  }
  return 'fail';
}

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (IGNORE_DIRS.has(entry)) continue;
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      walk(fullPath, acc);
    } else if (stat.isFile()) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function main() {
  const errors = [];

  // 1. Ensure no .env files (except *.example) are tracked in git
  try {
    const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
      .split(/\r?\n/)
      .filter(Boolean);

    for (const file of tracked) {
      const base = file.split('/').pop() ?? '';
      if ((base === '.env' || base.startsWith('.env.')) && !base.endsWith('.example')) {
        errors.push(`Tracked secret env file detected: ${file}`);
      }
    }
  } catch {
    // Not a git repo or no commits yet; skip tracked-file check
  }

  // 2. Scan repository files for secrets and server-key leaks in web
  for (const fullPath of walk(ROOT)) {
    const rel = relative(ROOT, fullPath).replace(/\\/g, '/');
    if (shouldSkipSecretScanFile(rel)) continue;

    let content;
    try {
      content = readFileSync(fullPath, 'utf8');
    } catch {
      continue;
    }

    errors.push(...scanContentForSecrets(content, rel));
  }

  // 3. Run gitleaks if available (fail-closed by default; skip only with SKIP_GITLEAKS=1)
  let gitleaksAvailable = false;
  try {
    execFileSync('gitleaks', ['version'], { stdio: 'ignore' });
    gitleaksAvailable = true;
  } catch {
    gitleaksAvailable = false;
  }

  if (gitleaksAvailable) {
    try {
      execFileSync(
        'gitleaks',
        ['detect', '--source', ROOT, '--config', join(ROOT, '.gitleaks.toml'), '--no-banner', '--redact'],
        { cwd: ROOT, stdio: 'inherit' },
      );
    } catch {
      errors.push('gitleaks detected potential secrets');
    }
  } else {
    const behavior = resolveMissingGitleaksBehavior(process.env);
    if (behavior === 'skip') {
      console.warn(
        '[check:secrets] WARNING: SKIP_GITLEAKS=1 is set — skipping gitleaks CLI check (built-in secret scan ran). Do NOT bypass in release CI.',
      );
    } else {
      errors.push(
        'gitleaks CLI is not installed (fail-closed). Install gitleaks or pass SKIP_GITLEAKS=1 explicitly for local-only runs.',
      );
    }
  }

  if (errors.length > 0) {
    console.error('[check:secrets] FAILED:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log('[check:secrets] PASS: no secrets or forbidden web references found.');
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  main();
}
