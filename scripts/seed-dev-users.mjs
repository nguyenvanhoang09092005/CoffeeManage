import { randomInt } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import {
  assertNoCliArguments,
  ensureDefaultBranch,
  readRequiredEnv,
  redactSecrets,
  rollbackUser,
} from './create-first-admin.mjs';

const LOWERCASE = 'abcdefghijkmnopqrstuvwxyz';
const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%^&*()-_=+[]{}?';
const ALL_CHARS = LOWERCASE + UPPERCASE + DIGITS + SYMBOLS;

const DEV_USER_SPECS = [
  { email: 'manager.dev@cafe.local', role: 'manager', fullName: 'Quản lý (Dev)' },
  { email: 'staff.dev@cafe.local', role: 'staff', fullName: 'Nhân viên (Dev)' },
];
export const ROLE_DEV_USER_SPECS = [
 {email:'admin.roles@cafe.local',role:'admin',fullName:'Quản trị (Role QA)',position:'standard'},
 {email:'manager.roles@cafe.local',role:'manager',fullName:'Quản lý (Role QA)',position:'standard'},
 {email:'staff.roles@cafe.local',role:'staff',fullName:'Phục vụ (Role QA)',position:'standard'},
 {email:'barista.roles@cafe.local',role:'staff',fullName:'Pha chế (Role QA)',position:'barista'},
 {email:'cashier.roles@cafe.local',role:'staff',fullName:'Thu ngân (Role QA)',position:'cashier'},
];


export function assertLocalDevEnvironment(env = process.env) {
  const appEnv = (env?.APP_ENV ?? '').trim().toLowerCase();
  const nodeEnv = (env?.NODE_ENV ?? '').trim().toLowerCase();

  if (appEnv === 'production' || nodeEnv === 'production') {
    throw new Error('Refusing to seed dev users when APP_ENV/NODE_ENV is production.');
  }

  const rawUrl = env?.SUPABASE_URL?.trim();
  if (!rawUrl) {
    throw new Error('Missing required environment variable: SUPABASE_URL');
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Refusing to seed dev users: SUPABASE_URL must be a valid localhost/127.0.0.1 URL.');
  }

  const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
  const isLocalHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (!isHttp || !isLocalHost) {
    throw new Error('Refusing to seed dev users: SUPABASE_URL must point to localhost or 127.0.0.1.');
  }
}

export function generateStrongRandomPassword(length = 20) {
  if (!Number.isInteger(length) || length < 12) {
    throw new Error('Password length must be an integer >= 12');
  }

  const chars = [
    LOWERCASE[randomInt(LOWERCASE.length)],
    UPPERCASE[randomInt(UPPERCASE.length)],
    DIGITS[randomInt(DIGITS.length)],
    SYMBOLS[randomInt(SYMBOLS.length)],
  ];

  while (chars.length < length) {
    chars.push(ALL_CHARS[randomInt(ALL_CHARS.length)]);
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

export async function seedDevUsers(supabase, options = {}) {
  const env = options.env ?? process.env;
  const logger = options.logger ?? console;
  assertLocalDevEnvironment(env);

  const secretsToRedact = [
    env?.SUPABASE_URL ?? '',
    env?.SUPABASE_SERVICE_ROLE_KEY ?? '',
  ].filter(Boolean);

  const branch = await ensureDefaultBranch(supabase);
  const createdRecords = [];
  const seededUsers = [];

  try {
    for (const spec of (env.ROLE_WORKSPACE_SEED === '1' ? ROLE_DEV_USER_SPECS : DEV_USER_SPECS)) {
      const password = generateStrongRandomPassword(20);
      const { data: createdAuth, error: authError } = await supabase.auth.admin.createUser({
        email: spec.email,
        password,
        email_confirm: true,
      });

      if (authError || !createdAuth?.user?.id) {
        throw new Error(
          `Failed to create dev auth user (${spec.role}): ${authError?.message ?? 'unknown error'}`,
        );
      }

      const userId = createdAuth.user.id;
      const record = { userId, hasProfile: false };
      createdRecords.push(record);

      const { error: profileError } = await supabase.from('profiles').insert({
        id: userId,
        branch_id: branch.id,
        role: spec.role,
        full_name: spec.fullName,
        ...(spec.position ? {permission_template:spec.position} : {}),
        is_active: true,
      });

      if (profileError) {
        throw new Error(`Failed to create dev profile (${spec.role}): ${profileError.message}`);
      }
      record.hasProfile = true;

      const { error: auditError } = await supabase.from('audit_log').insert({
        actor: null,
        actor_role: null,
        source: 'system',
        action: 'SEED_DEV_USER',
        entity: 'profiles',
        entity_id: userId,
        old_data: null,
        new_data: {
          role: spec.role,
          branch_id: branch.id,
          is_active: true,
        },
      });

      if (auditError) {
        throw new Error(`Failed to write audit log (${spec.role}): ${auditError.message}`);
      }

      seededUsers.push({
        userId,
        email: spec.email,
        role: spec.role,
        branchId: branch.id,
        password,
      });
    }
  } catch (err) {
    const causeMessage = err instanceof Error ? err.message : 'Unexpected dev seed error';
    const rollbackErrors = [];
    for (const rec of [...createdRecords].reverse()) {
      const errs = await rollbackUser(supabase, rec.userId, rec.hasProfile);
      rollbackErrors.push(...errs);
    }
    const fullMessage =
      rollbackErrors.length > 0
        ? `${causeMessage} (rollback failed: ${rollbackErrors.join('; ')})`
        : causeMessage;
    throw new Error(redactSecrets(fullMessage, secretsToRedact));
  }

  logger.log(
    redactSecrets(
      `Seeded dev accounts in branch "${branch.name}" (shown ONCE — store safely for local testing only):`,
      secretsToRedact,
    ),
  );
  for (const user of seededUsers) {
    logger.log(
      redactSecrets(`  [${user.role}] ${user.email} | password: ${user.password}`, secretsToRedact),
    );
  }

  return {
    branchId: branch.id,
    branchName: branch.name,
    users: seededUsers,
  };
}

async function main() {
  let secretsToRedact = [];
  try {
    assertNoCliArguments(process.argv.slice(2));
    assertLocalDevEnvironment(process.env);
    const { supabaseUrl, serviceRoleKey } = readRequiredEnv(process.env);
    secretsToRedact = [supabaseUrl, serviceRoleKey];

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    await seedDevUsers(supabase, { env: process.env });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[seed:dev] ${redactSecrets(message, secretsToRedact)}`);
    process.exit(1);
  }
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  main();
}
