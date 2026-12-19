import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadApiDotEnv } from './load-env.js';

describe('loadApiDotEnv', () => {
  const tmpDirs: string[] = [];

  afterEach(() => {
    for (const dir of tmpDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads missing keys from candidate files without overriding existing env', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'api-dotenv-'));
    tmpDirs.push(dir);
    const localEnv = path.join(dir, 'api.env');
    const rootEnv = path.join(dir, 'root.env');

    fs.writeFileSync(localEnv, 'API_PORT=3005\nSUPABASE_URL="https://local.supabase.co"\n');
    fs.writeFileSync(
      rootEnv,
      '# comment\nAPI_PORT=3001\nSUPABASE_URL=https://root.supabase.co\nSUPABASE_SERVICE_ROLE_KEY=test-key\n',
    );

    const target: Record<string, string | undefined> = {
      API_PORT: '4000',
    };

    const result = loadApiDotEnv(target, [localEnv, rootEnv]);

    expect(result.loadedFiles).toEqual([localEnv, rootEnv]);
    expect(target.API_PORT).toBe('4000');
    expect(target.SUPABASE_URL).toBe('https://local.supabase.co');
    expect(target.SUPABASE_SERVICE_ROLE_KEY).toBe('test-key');
  });
});
