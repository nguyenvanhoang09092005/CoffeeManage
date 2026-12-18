import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const DEFAULT_BRANCH_NAME = 'Chi nhánh 1';
export const DEFAULT_ADMIN_NAME = 'Quản trị viên';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function assertNoCliArguments(argv = process.argv.slice(2)) {
  if (Array.isArray(argv) && argv.length > 0) {
    throw new Error(
      'Command-line arguments are not allowed. Run interactively so passwords never enter shell history.',
    );
  }
}

export function readRequiredEnv(env = process.env) {
  const supabaseUrl = env?.SUPABASE_URL?.trim();
  if (!supabaseUrl) {
    throw new Error('Missing required environment variable: SUPABASE_URL');
  }

  const serviceRoleKey = env?.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!serviceRoleKey) {
    throw new Error('Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY');
  }

  return { supabaseUrl, serviceRoleKey };
}

export function validateAdminEmail(email) {
  if (typeof email !== 'string') {
    return { valid: false, reason: 'Email must be a string' };
  }
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    return { valid: false, reason: 'Invalid email address' };
  }
  return { valid: true, value: trimmed.toLowerCase() };
}

export function validateStrongPassword(password) {
  if (typeof password !== 'string') {
    return { valid: false, reason: 'Password must be a string' };
  }
  if (password.length < 12) {
    return { valid: false, reason: 'Password must be at least 12 characters long' };
  }
  if (password.length > 128) {
    return { valid: false, reason: 'Password must be at most 128 characters long' };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, reason: 'Password must include a lowercase letter' };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, reason: 'Password must include an uppercase letter' };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, reason: 'Password must include a digit' };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, reason: 'Password must include a special character' };
  }
  return { valid: true };
}

export function redactSecrets(message, secrets = []) {
  let sanitized = String(message ?? '');
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length > 0) {
      sanitized = sanitized.split(secret).join('[REDACTED]');
    }
  }
  return sanitized;
}

export async function ensureDefaultBranch(supabase) {
  const { data: existingBranches, error: selectError } = await supabase
    .from('branches')
    .select('id, name')
    .order('created_at', { ascending: true })
    .limit(1);

  if (selectError) {
    throw new Error(`Failed to query branches: ${selectError.message}`);
  }

  if (Array.isArray(existingBranches) && existingBranches.length > 0) {
    return existingBranches[0];
  }

  const { data: createdBranch, error: insertError } = await supabase
    .from('branches')
    .insert({ name: DEFAULT_BRANCH_NAME })
    .select('id, name')
    .single();

  if (insertError || !createdBranch) {
    throw new Error(
      `Failed to create default branch: ${insertError?.message ?? 'unknown error'}`,
    );
  }

  return createdBranch;
}

export async function rollbackUser(supabase, userId, removeProfile) {
  const rollbackErrors = [];

  if (removeProfile) {
    const { error: profileDeleteError } = await supabase
      .from('profiles')
      .delete()
      .eq('id', userId);
    if (profileDeleteError) {
      rollbackErrors.push(`profile delete: ${profileDeleteError.message}`);
    }
  }

  const { error: authDeleteError } = await supabase.auth.admin.deleteUser(userId);
  if (authDeleteError) {
    rollbackErrors.push(`auth delete: ${authDeleteError.message}`);
  }

  return rollbackErrors;
}

export async function createFirstAdmin(supabase, input, options = {}) {
  const logger = options.logger ?? console;
  const secretsToRedact = [
    ...(options.secretsToRedact ?? []),
    input?.password ?? '',
  ].filter(Boolean);

  const safeLog = (msg) => logger.log(redactSecrets(msg, secretsToRedact));

  const emailCheck = validateAdminEmail(input?.email);
  if (!emailCheck.valid) {
    throw new Error(emailCheck.reason);
  }

  const passwordCheck = validateStrongPassword(input?.password);
  if (!passwordCheck.valid) {
    throw new Error(passwordCheck.reason);
  }

  const fullName =
    typeof input?.fullName === 'string' && input.fullName.trim().length > 0
      ? input.fullName.trim().slice(0, 120)
      : DEFAULT_ADMIN_NAME;

  const { data: existingAdmins, error: checkError } = await supabase
    .from('profiles')
    .select('id')
    .eq('role', 'admin')
    .limit(1);

  if (checkError) {
    throw new Error(
      redactSecrets(`Failed to check existing admin accounts: ${checkError.message}`, secretsToRedact),
    );
  }

  if (Array.isArray(existingAdmins) && existingAdmins.length > 0) {
    throw new Error('An admin account already exists. Refusing to create another first admin.');
  }

  const branch = await ensureDefaultBranch(supabase);

  const { data: createdAuth, error: authError } = await supabase.auth.admin.createUser({
    email: emailCheck.value,
    password: input.password,
    email_confirm: true,
  });

  if (authError || !createdAuth?.user?.id) {
    throw new Error(
      redactSecrets(
        `Failed to create auth user: ${authError?.message ?? 'unknown error'}`,
        secretsToRedact,
      ),
    );
  }

  const userId = createdAuth.user.id;
  let profileCreated = false;

  try {
    const { error: profileError } = await supabase.from('profiles').insert({
      id: userId,
      branch_id: branch.id,
      role: 'admin',
      full_name: fullName,
      is_active: true,
    });

    if (profileError) {
      throw new Error(`Failed to create admin profile: ${profileError.message}`);
    }
    profileCreated = true;

    const { error: auditError } = await supabase.from('audit_log').insert({
      actor: userId,
      actor_role: 'admin',
      source: 'system',
      action: 'BOOTSTRAP_FIRST_ADMIN',
      entity: 'profiles',
      entity_id: userId,
      old_data: null,
      new_data: {
        role: 'admin',
        branch_id: branch.id,
        is_active: true,
      },
    });

    if (auditError) {
      throw new Error(`Failed to write audit log: ${auditError.message}`);
    }
  } catch (err) {
    const causeMessage = err instanceof Error ? err.message : 'Unexpected bootstrap error';
    const rollbackErrors = await rollbackUser(supabase, userId, profileCreated);
    const fullMessage =
      rollbackErrors.length > 0
        ? `${causeMessage} (rollback failed: ${rollbackErrors.join('; ')})`
        : causeMessage;
    throw new Error(redactSecrets(fullMessage, secretsToRedact));
  }

  safeLog(
    `Created first admin account (${emailCheck.value}) in branch "${branch.name}". Enable TOTP MFA on first login.`,
  );

  return {
    userId,
    email: emailCheck.value,
    branchId: branch.id,
    branchName: branch.name,
    role: 'admin',
  };
}

function promptLine(question, input = process.stdin, output = process.stdout) {
  return new Promise((resolvePrompt) => {
    const rl = createInterface({ input, output });
    rl.question(question, (answer) => {
      rl.close();
      resolvePrompt(answer);
    });
  });
}

function promptHidden(question, input = process.stdin, output = process.stdout) {
  return new Promise((resolvePrompt, rejectPrompt) => {
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      const rl = createInterface({ input, output, terminal: false });
      output.write(question);
      rl.once('line', (line) => {
        rl.close();
        output.write('\n');
        resolvePrompt(line);
      });
      return;
    }

    output.write(question);
    const wasRaw = input.isRaw;
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');

    let value = '';
    const cleanup = () => {
      input.removeListener('data', onData);
      input.setRawMode(Boolean(wasRaw));
      input.pause();
    };

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\u0003') {
          cleanup();
          output.write('\n');
          rejectPrompt(new Error('Aborted by user'));
          return;
        }
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          cleanup();
          output.write('\n');
          resolvePrompt(value);
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value.length > 0) {
            value = value.slice(0, -1);
          }
          continue;
        }
        value += ch;
      }
    };

    input.on('data', onData);
  });
}

async function main() {
  let secretsToRedact = [];
  try {
    assertNoCliArguments(process.argv.slice(2));
    const { supabaseUrl, serviceRoleKey } = readRequiredEnv(process.env);
    secretsToRedact = [supabaseUrl, serviceRoleKey];

    const email = await promptLine('Admin email: ');
    const fullName = await promptLine(`Admin full name [${DEFAULT_ADMIN_NAME}]: `);
    const password = await promptHidden('Admin password (>=12 chars, upper/lower/digit/symbol): ');
    secretsToRedact.push(password);
    const confirmPassword = await promptHidden('Confirm password: ');
    secretsToRedact.push(confirmPassword);

    if (password !== confirmPassword) {
      throw new Error('Password confirmation does not match.');
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    await createFirstAdmin(
      supabase,
      { email, fullName, password },
      { secretsToRedact },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error(`[create:admin] ${redactSecrets(message, secretsToRedact)}`);
    process.exit(1);
  }
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  main();
}
