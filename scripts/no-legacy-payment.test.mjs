import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const SCAN_DIRS = [join(ROOT, 'apps', 'web', 'src'), join(ROOT, 'apps', 'api', 'src')];

function collectSourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry) && !/\.test\.(ts|tsx|js|mjs)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

describe('AUD-001 static guard: no legacy payment or advance_order(paid) calls', () => {
  const sourceFiles = SCAN_DIRS.flatMap(collectSourceFiles);

  it('forbids calling record_payment RPC anywhere in web/api source code', () => {
    const violations = [];
    for (const file of sourceFiles) {
      const content = readFileSync(file, 'utf8');
      if (/\brecord_payment\b/.test(content) || /\brecordPayment\b/.test(content)) {
        violations.push(relative(ROOT, file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("forbids calling advance_order(..., 'paid') or advanceOrder(..., 'paid') anywhere in web/api source code", () => {
    const violations = [];
    const patterns = [
      /advance_order\s*\([^)]*['"]paid['"]/,
      /advanceOrder\s*\([^)]*['"]paid['"]/,
      /rpc\s*\(\s*['"]advance_order['"][^)]*['"]paid['"]/s,
    ];
    for (const file of sourceFiles) {
      const content = readFileSync(file, 'utf8');
      if (patterns.some((re) => re.test(content))) {
        violations.push(relative(ROOT, file));
      }
    }
    expect(violations).toEqual([]);
  });
});
