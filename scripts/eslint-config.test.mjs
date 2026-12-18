import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

describe('eslint.config.mjs ignore rules', () => {
  const eslint = new ESLint({ cwd: process.cwd() });

  it('ignores external .github/modernize runtime hook files', async () => {
    expect(
      await eslint.isPathIgnored('.github/modernize/.runtime/agent-hooks/example.mjs'),
    ).toBe(true);
  });

  it('still lints project files in apps/ and scripts/', async () => {
    expect(await eslint.isPathIgnored('apps/web/src/App.tsx')).toBe(false);
    expect(await eslint.isPathIgnored('apps/api/src/app.ts')).toBe(false);
    expect(await eslint.isPathIgnored('scripts/ci.mjs')).toBe(false);
  });
});
