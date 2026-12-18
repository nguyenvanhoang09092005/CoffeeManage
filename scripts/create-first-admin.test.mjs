import { describe, expect, it, vi } from 'vitest';
import {
  assertNoCliArguments,
  createFirstAdmin,
  readRequiredEnv,
  validateAdminEmail,
  validateStrongPassword,
} from './create-first-admin.mjs';

function createMockSupabase(overrides = {}) {
  const state = {
    admins: overrides.admins ?? [],
    branches: overrides.branches ?? [],
    createdAuthUsers: [],
    deletedAuthUserIds: [],
    insertedProfiles: [],
    deletedProfileIds: [],
    insertedAudits: [],
  };

  let authIdCounter = 1;
  let branchIdCounter = 1;

  const client = {
    auth: {
      admin: {
        createUser: vi.fn(async (params) => {
          if (overrides.createAuthUserError) {
            return { data: { user: null }, error: { message: overrides.createAuthUserError } };
          }
          const user = { id: `00000000-0000-4000-8000-00000000000${authIdCounter++}` };
          state.createdAuthUsers.push({ ...params, id: user.id });
          return { data: { user }, error: null };
        }),
        deleteUser: vi.fn(async (id) => {
          state.deletedAuthUserIds.push(id);
          if (overrides.deleteAuthUserError) {
            return { data: null, error: { message: overrides.deleteAuthUserError } };
          }
          return { data: {}, error: null };
        }),
      },
    },
    from: vi.fn((table) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((_col, val) => ({
              limit: vi.fn(async () => {
                if (overrides.checkAdminError) {
                  return { data: null, error: { message: overrides.checkAdminError } };
                }
                const matches = val === 'admin' ? state.admins : [];
                return { data: matches, error: null };
              }),
            })),
          })),
          insert: vi.fn(async (row) => {
            if (overrides.insertProfileError) {
              return { error: { message: overrides.insertProfileError } };
            }
            state.insertedProfiles.push(row);
            return { error: null };
          }),
          delete: vi.fn(() => ({
            eq: vi.fn(async (_col, id) => {
              state.deletedProfileIds.push(id);
              if (overrides.deleteProfileError) {
                return { error: { message: overrides.deleteProfileError } };
              }
              return { error: null };
            }),
          })),
        };
      }

      if (table === 'branches') {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: vi.fn(async () => {
                if (overrides.selectBranchError) {
                  return { data: null, error: { message: overrides.selectBranchError } };
                }
                return { data: state.branches.slice(0, 1), error: null };
              }),
            })),
          })),
          insert: vi.fn((row) => ({
            select: vi.fn(() => ({
              single: vi.fn(async () => {
                if (overrides.insertBranchError) {
                  return { data: null, error: { message: overrides.insertBranchError } };
                }
                const branch = {
                  id: `10000000-0000-4000-8000-00000000000${branchIdCounter++}`,
                  ...row,
                };
                state.branches.push(branch);
                return { data: branch, error: null };
              }),
            })),
          })),
        };
      }

      if (table === 'audit_log') {
        return {
          insert: vi.fn(async (row) => {
            if (overrides.insertAuditError) {
              return { error: { message: overrides.insertAuditError } };
            }
            state.insertedAudits.push(row);
            return { error: null };
          }),
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    }),
  };

  return { client, state };
}

describe('create-first-admin', () => {
  it('rejects weak passwords (<12 chars or missing any of the 4 character groups)', () => {
    expect(validateStrongPassword('Ab1!short').valid).toBe(false);
    expect(validateStrongPassword('alllowercase123!').valid).toBe(false);
    expect(validateStrongPassword('ALLUPPERCASE123!').valid).toBe(false);
    expect(validateStrongPassword('NoDigitsHere!!').valid).toBe(false);
    expect(validateStrongPassword('NoSymbolsHere123').valid).toBe(false);
    expect(validateStrongPassword('StrongPass123!').valid).toBe(true);
  });

  it('rejects invalid email addresses', () => {
    expect(validateAdminEmail('').valid).toBe(false);
    expect(validateAdminEmail('not-an-email').valid).toBe(false);
    expect(validateAdminEmail('admin@cafe.local').valid).toBe(true);
  });

  it('rejects CLI arguments so passwords cannot be passed via command line', () => {
    expect(() => assertNoCliArguments([])).not.toThrow();
    expect(() => assertNoCliArguments(['--password=Secret123!'])).toThrow(/command-line/i);
  });

  it('reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY without exposing secrets in errors', () => {
    expect(() => readRequiredEnv({})).toThrow(/SUPABASE_URL/);
    expect(() =>
      readRequiredEnv({ SUPABASE_URL: 'http://127.0.0.1:54321' }),
    ).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);

    const env = readRequiredEnv({
      SUPABASE_URL: 'http://127.0.0.1:54321',
      SUPABASE_SERVICE_ROLE_KEY: 'super-secret-service-role-key-value',
    });
    expect(env.supabaseUrl).toBe('http://127.0.0.1:54321');
    expect(env.serviceRoleKey).toBe('super-secret-service-role-key-value');
  });

  it('refuses to run when an admin account already exists', async () => {
    const { client, state } = createMockSupabase({
      admins: [{ id: 'existing-admin-id' }],
    });

    await expect(
      createFirstAdmin(client, {
        email: 'admin@cafe.local',
        password: 'StrongPassword1!',
        fullName: 'Chủ quán',
      }),
    ).rejects.toThrow(/already exists/i);

    expect(state.createdAuthUsers).toHaveLength(0);
    expect(state.insertedProfiles).toHaveLength(0);
  });

  it('creates default branch "Chi nhánh 1", auth user (email_confirm=true), admin profile, and audit_log', async () => {
    const { client, state } = createMockSupabase();
    const logs = [];

    const result = await createFirstAdmin(
      client,
      {
        email: 'admin@cafe.local',
        password: 'StrongPassword1!',
        fullName: 'Chủ quán',
      },
      {
        logger: {
          log: (msg) => logs.push(String(msg)),
          error: (msg) => logs.push(String(msg)),
        },
        secretsToRedact: ['http://127.0.0.1:54321', 'secret-service-role-key-xyz'],
      },
    );

    expect(state.branches).toHaveLength(1);
    expect(state.branches[0].name).toBe('Chi nhánh 1');
    expect(state.createdAuthUsers).toHaveLength(1);
    expect(state.createdAuthUsers[0]).toMatchObject({
      email: 'admin@cafe.local',
      email_confirm: true,
    });
    expect(state.insertedProfiles).toHaveLength(1);
    expect(state.insertedProfiles[0]).toMatchObject({
      id: result.userId,
      branch_id: result.branchId,
      role: 'admin',
      full_name: 'Chủ quán',
      is_active: true,
    });
    expect(state.insertedAudits).toHaveLength(1);
    expect(state.insertedAudits[0]).toMatchObject({
      actor: result.userId,
      actor_role: 'admin',
      source: 'system',
      action: 'BOOTSTRAP_FIRST_ADMIN',
      entity: 'profiles',
      entity_id: result.userId,
    });

    const combinedOutput = logs.join('\n');
    expect(combinedOutput).not.toContain('StrongPassword1!');
    expect(combinedOutput).not.toContain('secret-service-role-key-xyz');
    expect(combinedOutput).not.toContain('http://127.0.0.1:54321');
  });

  it('reuses an existing branch instead of creating a duplicate', async () => {
    const existingBranch = { id: '20000000-0000-4000-8000-000000000001', name: 'Chi nhánh chính' };
    const { client, state } = createMockSupabase({
      branches: [existingBranch],
    });

    const result = await createFirstAdmin(client, {
      email: 'admin@cafe.local',
      password: 'StrongPassword1!',
    });

    expect(result.branchId).toBe(existingBranch.id);
    expect(state.branches).toHaveLength(1);
  });

  it('rolls back Auth user when profile insertion fails', async () => {
    const { client, state } = createMockSupabase({
      insertProfileError: 'profiles constraint error',
    });

    await expect(
      createFirstAdmin(client, {
        email: 'admin@cafe.local',
        password: 'StrongPassword1!',
      }),
    ).rejects.toThrow(/profiles constraint error/i);

    expect(state.createdAuthUsers).toHaveLength(1);
    expect(state.deletedAuthUserIds).toEqual([state.createdAuthUsers[0].id]);
    expect(state.deletedProfileIds).toHaveLength(0);
  });

  it('rolls back both profile and Auth user when audit_log insertion fails', async () => {
    const { client, state } = createMockSupabase({
      insertAuditError: 'audit_log unavailable',
    });

    await expect(
      createFirstAdmin(client, {
        email: 'admin@cafe.local',
        password: 'StrongPassword1!',
      }),
    ).rejects.toThrow(/audit_log unavailable/i);

    expect(state.createdAuthUsers).toHaveLength(1);
    const createdId = state.createdAuthUsers[0].id;
    expect(state.deletedProfileIds).toEqual([createdId]);
    expect(state.deletedAuthUserIds).toEqual([createdId]);
  });
});
