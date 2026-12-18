import { describe, expect, it, vi } from 'vitest';
import {
  assertLocalDevEnvironment,
  generateStrongRandomPassword,
  seedDevUsers,
} from './seed-dev-users.mjs';
import { validateStrongPassword } from './create-first-admin.mjs';

function createMockSupabase(overrides = {}) {
  const state = {
    branches: overrides.branches ?? [
      { id: '10000000-0000-4000-8000-000000000001', name: 'Chi nhánh 1' },
    ],
    createdAuthUsers: [],
    deletedAuthUserIds: [],
    insertedProfiles: [],
    deletedProfileIds: [],
    insertedAudits: [],
  };

  let authCounter = 1;
  let branchCounter = 1;

  const client = {
    auth: {
      admin: {
        createUser: vi.fn(async (params) => {
          if (overrides.failAuthOnCall && authCounter === overrides.failAuthOnCall) {
            return { data: { user: null }, error: { message: 'auth create failed' } };
          }
          const user = { id: `00000000-0000-4000-8000-00000000010${authCounter++}` };
          state.createdAuthUsers.push({ ...params, id: user.id });
          return { data: { user }, error: null };
        }),
        deleteUser: vi.fn(async (id) => {
          state.deletedAuthUserIds.push(id);
          return { data: {}, error: null };
        }),
      },
    },
    from: vi.fn((table) => {
      if (table === 'branches') {
        return {
          select: vi.fn(() => ({
            order: vi.fn(() => ({
              limit: vi.fn(async () => ({ data: state.branches.slice(0, 1), error: null })),
            })),
          })),
          insert: vi.fn((row) => ({
            select: vi.fn(() => ({
              single: vi.fn(async () => {
                const branch = {
                  id: `10000000-0000-4000-8000-00000000020${branchCounter++}`,
                  ...row,
                };
                state.branches.push(branch);
                return { data: branch, error: null };
              }),
            })),
          })),
        };
      }

      if (table === 'profiles') {
        return {
          insert: vi.fn(async (row) => {
            if (overrides.failProfileForRole === row.role) {
              return { error: { message: `profile insert failed for ${row.role}` } };
            }
            state.insertedProfiles.push(row);
            return { error: null };
          }),
          delete: vi.fn(() => ({
            eq: vi.fn(async (_col, id) => {
              state.deletedProfileIds.push(id);
              return { error: null };
            }),
          })),
        };
      }

      if (table === 'audit_log') {
        return {
          insert: vi.fn(async (row) => {
            if (overrides.failAuditOnCall && state.insertedAudits.length + 1 === overrides.failAuditOnCall) {
              return { error: { message: 'audit write failed' } };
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

describe('seed-dev-users', () => {
  it('refuses to run when APP_ENV=production or NODE_ENV=production', () => {
    expect(() =>
      assertLocalDevEnvironment({
        APP_ENV: 'production',
        SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).toThrow(/production/i);

    expect(() =>
      assertLocalDevEnvironment({
        APP_ENV: 'PRODUCTION',
        SUPABASE_URL: 'http://localhost:54321',
      }),
    ).toThrow(/production/i);

    expect(() =>
      assertLocalDevEnvironment({
        NODE_ENV: 'production',
        SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).toThrow(/production/i);
  });

  it('refuses to run when SUPABASE_URL is remote or not localhost/127.0.0.1', () => {
    expect(() =>
      assertLocalDevEnvironment({
        APP_ENV: 'development',
        SUPABASE_URL: 'https://abcxyz.supabase.co',
      }),
    ).toThrow(/localhost|127\.0\.0\.1/i);

    expect(() =>
      assertLocalDevEnvironment({
        APP_ENV: 'development',
        SUPABASE_URL: 'http://localhost.evil.com:54321',
      }),
    ).toThrow(/localhost|127\.0\.0\.1/i);

    expect(() =>
      assertLocalDevEnvironment({
        APP_ENV: 'development',
        SUPABASE_URL: 'http://10.0.0.5:54321',
      }),
    ).toThrow(/localhost|127\.0\.0\.1/i);

    expect(() =>
      assertLocalDevEnvironment({
        APP_ENV: 'development',
        SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).not.toThrow();

    expect(() =>
      assertLocalDevEnvironment({
        APP_ENV: 'development',
        SUPABASE_URL: 'http://localhost:54321',
      }),
    ).not.toThrow();
  });

  it('generates a 20-character random password containing all 4 character groups', () => {
    const pw1 = generateStrongRandomPassword(20);
    const pw2 = generateStrongRandomPassword(20);
    expect(pw1).toHaveLength(20);
    expect(validateStrongPassword(pw1).valid).toBe(true);
    expect(pw1).not.toBe(pw2);
  });

  it('creates 1 manager and 1 staff in the same branch, prints passwords once, and never prints secrets', async () => {
    const { client, state } = createMockSupabase();
    const logs = [];

    const seeded = await seedDevUsers(client, {
      env: {
        APP_ENV: 'development',
        SUPABASE_URL: 'http://127.0.0.1:54321',
        SUPABASE_SERVICE_ROLE_KEY: 'super-secret-dev-key-999',
      },
      logger: {
        log: (msg) => logs.push(String(msg)),
        error: (msg) => logs.push(String(msg)),
      },
    });

    expect(seeded.users).toHaveLength(2);
    expect(seeded.users.map((u) => u.role)).toEqual(['manager', 'staff']);
    expect(seeded.users[0].branchId).toBe(seeded.branchId);
    expect(seeded.users[1].branchId).toBe(seeded.branchId);
    expect(seeded.users[0].password).toHaveLength(20);
    expect(seeded.users[1].password).toHaveLength(20);
    expect(validateStrongPassword(seeded.users[0].password).valid).toBe(true);
    expect(validateStrongPassword(seeded.users[1].password).valid).toBe(true);

    expect(state.createdAuthUsers).toHaveLength(2);
    expect(state.createdAuthUsers.every((u) => u.email_confirm === true)).toBe(true);
    expect(state.insertedProfiles).toHaveLength(2);
    expect(state.insertedAudits).toHaveLength(2);

    const output = logs.join('\n');
    expect(output).not.toContain('super-secret-dev-key-999');
    expect(output).not.toContain('http://127.0.0.1:54321');
    // Each generated password appears exactly once in terminal output
    expect(output.split(seeded.users[0].password).length - 1).toBe(1);
    expect(output.split(seeded.users[1].password).length - 1).toBe(1);
  });

  it('rolls back created user when profile or audit write fails', async () => {
    const { client, state } = createMockSupabase({
      failProfileForRole: 'staff',
    });

    await expect(
      seedDevUsers(client, {
        env: {
          APP_ENV: 'development',
          SUPABASE_URL: 'http://127.0.0.1:54321',
          SUPABASE_SERVICE_ROLE_KEY: 'super-secret-dev-key-999',
        },
        logger: { log: () => {}, error: () => {} },
      }),
    ).rejects.toThrow(/profile insert failed for staff/i);

    // Staff auth user (2nd created) must be rolled back; manager (1st) also rolled back so seed is atomic
    expect(state.deletedAuthUserIds).toHaveLength(2);
    expect(state.deletedProfileIds).toHaveLength(1);
  });
});
