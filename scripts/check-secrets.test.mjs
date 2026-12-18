import { describe, expect, it } from 'vitest';
import {
  resolveMissingGitleaksBehavior,
  scanContentForSecrets,
  shouldSkipSecretScanFile,
} from './check-secrets.mjs';

describe('check-secrets security rules', () => {
  it('does NOT skip supabase/tests SQL files or .env.example, but skips local untracked .env files', () => {
    expect(shouldSkipSecretScanFile('supabase/tests/rls_foundation.sql')).toBe(false);
    expect(shouldSkipSecretScanFile('supabase/tests/rls_p1_fixes.sql')).toBe(false);
    expect(shouldSkipSecretScanFile('.env.example')).toBe(false);
    expect(shouldSkipSecretScanFile('.env')).toBe(true);
    expect(shouldSkipSecretScanFile('apps/web/.env')).toBe(true);
  });

  it('detects postgres and postgresql connection strings with embedded credentials', () => {
    const pgUrl = ['postgres', '://admin:', 'SuperSecret99!', '@db.example.com:5432/prod'].join('');
    const pgqlUrl = ['postgresql', '://appuser:', 'my_pass_123', '@10.0.0.5:5432/coffee'].join('');

    expect(scanContentForSecrets(pgUrl, 'supabase/tests/leak.sql')).toEqual(
      expect.arrayContaining([expect.stringContaining('Postgres Connection String')]),
    );
    expect(scanContentForSecrets(pgqlUrl, 'apps/api/src/leak.ts')).toEqual(
      expect.arrayContaining([expect.stringContaining('Postgres Connection String')]),
    );
  });

  it('allows explicit CI loopback placeholder in .github/workflows/ci.yml and .env.example', () => {
    const ciUrl = ['postgresql', '://postgres:', 'postgres_ci_test_only', '@127.0.0.1:54322/postgres'].join('');
    const envExampleUrl = ['postgresql', '://postgres:', 'postgres', '@127.0.0.1:54322/postgres'].join('');

    expect(scanContentForSecrets(ciUrl, '.github/workflows/ci.yml')).toEqual([]);
    expect(scanContentForSecrets(envExampleUrl, '.env.example')).toEqual([]);
  });

  it('fails closed when gitleaks is missing by default and only skips with SKIP_GITLEAKS=1', () => {
    expect(resolveMissingGitleaksBehavior({})).toBe('fail');
    expect(resolveMissingGitleaksBehavior({ SKIP_GITLEAKS: '1' })).toBe('skip');
    expect(
      resolveMissingGitleaksBehavior({ REQUIRE_GITLEAKS: '1', SKIP_GITLEAKS: '1' }),
    ).toBe('fail');
  });
});
