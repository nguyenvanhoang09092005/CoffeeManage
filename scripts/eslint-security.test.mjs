import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

describe('ESLint security rules', () => {
  it('forbids dangerouslySetInnerHTML in web TSX files', async () => {
    const eslint = new ESLint({ cwd: process.cwd() });
    const [result] = await eslint.lintText(
      `export function Unsafe() {
  return <div dangerouslySetInnerHTML={{ __html: '<b>xss</b>' }} />;
}
`,
      { filePath: 'apps/web/src/__eslint_security_fixture__.tsx' },
    );

    expect(result.errorCount).toBeGreaterThan(0);
    expect(
      result.messages.some((msg) => /dangerouslySetInnerHTML/i.test(msg.message)),
    ).toBe(true);
  });

  it('forbids dangerouslySetInnerHTML even when passed via object property', async () => {
    const eslint = new ESLint({ cwd: process.cwd() });
    const [result] = await eslint.lintText(
      `const props = { dangerouslySetInnerHTML: { __html: '<b>xss</b>' } };
export function Unsafe() {
  return <div {...props} />;
}
`,
      { filePath: 'apps/web/src/__eslint_security_fixture__.tsx' },
    );

    expect(result.errorCount).toBeGreaterThan(0);
    expect(
      result.messages.some((msg) => /dangerouslySetInnerHTML/i.test(msg.message)),
    ).toBe(true);
  });
});
