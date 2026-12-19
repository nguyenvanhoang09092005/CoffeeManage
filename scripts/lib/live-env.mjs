import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

export function maskSecret(value) {
  if (!value || typeof value !== 'string') return '(empty)';
  const trimmed = value.trim();
  if (trimmed.length <= 4) return '****';
  return `${trimmed.slice(0, 4)}…`;
}

export function parseDotEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return { exists: false, vars: {} };
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const vars = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return { exists: true, vars };
}

export function loadLiveEnvFiles() {
  const rootEnvPath = path.join(REPO_ROOT, '.env');
  const webEnvPath = path.join(REPO_ROOT, 'apps', 'web', '.env');
  const apiEnvPath = path.join(REPO_ROOT, 'apps', 'api', '.env');

  const rootEnv = parseDotEnvFile(rootEnvPath);
  const webEnv = parseDotEnvFile(webEnvPath);
  const apiEnv = parseDotEnvFile(apiEnvPath);

  const supabaseUrl =
    webEnv.vars.VITE_SUPABASE_URL ||
    apiEnv.vars.SUPABASE_URL ||
    rootEnv.vars.SUPABASE_URL ||
    rootEnv.vars.VITE_SUPABASE_URL ||
    '';

  const anonKey =
    webEnv.vars.VITE_SUPABASE_ANON_KEY ||
    apiEnv.vars.SUPABASE_ANON_KEY ||
    rootEnv.vars.SUPABASE_ANON_KEY ||
    rootEnv.vars.VITE_SUPABASE_ANON_KEY ||
    '';

  const serviceRoleKey =
    apiEnv.vars.SUPABASE_SERVICE_ROLE_KEY ||
    rootEnv.vars.SUPABASE_SERVICE_ROLE_KEY ||
    '';

  const apiUrl =
    webEnv.vars.VITE_API_URL ||
    rootEnv.vars.VITE_API_URL ||
    'http://127.0.0.1:3001';

  const databaseUrl =
    process.env.LIVE_DATABASE_URL ||
    apiEnv.vars.LIVE_DATABASE_URL ||
    rootEnv.vars.LIVE_DATABASE_URL ||
    apiEnv.vars.DATABASE_URL ||
    rootEnv.vars.DATABASE_URL ||
    '';

  return {
    files: {
      root: { path: rootEnvPath, ...rootEnv },
      web: { path: webEnvPath, ...webEnv },
      api: { path: apiEnvPath, ...apiEnv },
    },
    resolved: {
      supabaseUrl,
      anonKey,
      serviceRoleKey,
      apiUrl,
      databaseUrl,
    },
  };
}

export function decodeJwtMeta(token) {
  if (!token || typeof token !== 'string') {
    return { isJwt: false, format: 'empty' };
  }
  if (token.startsWith('sb_publishable_') || token.startsWith('sb_secret_')) {
    return {
      isJwt: false,
      format: token.startsWith('sb_publishable_') ? 'sb_publishable' : 'sb_secret',
    };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { isJwt: false, format: 'opaque' };
  }
  try {
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
    const payload = JSON.parse(payloadJson);
    return {
      isJwt: true,
      format: 'jwt',
      ref: typeof payload.ref === 'string' ? payload.ref : null,
      role: typeof payload.role === 'string' ? payload.role : null,
      iss: typeof payload.iss === 'string' ? payload.iss : null,
      iat: typeof payload.iat === 'number' ? payload.iat : null,
      exp: typeof payload.exp === 'number' ? payload.exp : null,
    };
  } catch {
    return { isJwt: false, format: 'malformed_jwt' };
  }
}

export function extractProjectRefFromUrl(url) {
  try {
    const parsed = new URL(url);
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}
