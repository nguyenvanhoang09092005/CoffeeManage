import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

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
  const base = rel.split('/').pop() ?? '';
  if (IGNORE_FILES.has(base)) continue;
  if (rel.startsWith('supabase/tests/')) continue;
  if (rel === 'scripts/check-secrets.mjs' || rel === 'scripts/check-bundle.mjs') continue;

  let content;
  try {
    content = readFileSync(fullPath, 'utf8');
  } catch {
    continue;
  }

  for (const { name, regex } of SECRET_PATTERNS) {
    if (regex.test(content)) {
      errors.push(`Potential secret (${name}) found in ${rel}`);
    }
  }

  if (rel.startsWith('apps/web/') && !rel.includes('.test.')) {
    for (const forbidden of FORBIDDEN_WEB_PATTERNS) {
      if (forbidden.test(content)) {
        errors.push(`Server-only secret reference (${forbidden}) found in web file: ${rel}`);
      }
    }
  }
}

// 3. Run gitleaks if available (or fail if REQUIRE_GITLEAKS=1)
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
} else if (process.env.REQUIRE_GITLEAKS === '1') {
  errors.push('REQUIRE_GITLEAKS=1 is set, but gitleaks CLI is not installed');
} else {
  console.log('[check:secrets] gitleaks CLI not installed locally; ran built-in secret & env-leak checks (CI runs gitleaks-action).');
}

if (errors.length > 0) {
  console.error('[check:secrets] FAILED:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('[check:secrets] PASS: no secrets or forbidden web references found.');
