import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function parseDotEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match?.[1]) continue;
    const key = match[1];
    let value = (match[2] ?? '').trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

export interface LoadDotEnvResult {
  loadedFiles: string[];
  loadedKeys: string[];
}

/**
 * Loads `.env` files for the API server without overriding variables already
 * present in `targetEnv` (e.g. Docker / systemd / shell environment).
 * Lookup order (highest precedence first):
 *   1. Existing `targetEnv`
 *   2. `apps/api/.env`
 *   3. Monorepo root `.env`
 */
export function loadApiDotEnv(
  targetEnv: Record<string, string | undefined> = process.env,
  candidatePaths?: string[],
): LoadDotEnvResult {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  // Works from both `apps/api/src/config/` (tsx) and `apps/api/dist/config/` (node)
  const apiRoot = path.resolve(currentDir, '../..');
  const repoRoot = path.resolve(apiRoot, '../..');

  const files = candidatePaths ?? [
    path.join(apiRoot, '.env'),
    path.join(repoRoot, '.env'),
  ];

  const loadedFiles: string[] = [];
  const loadedKeys: string[] = [];

  for (const filePath of files) {
    if (!fs.existsSync(filePath)) continue;
    let content: string;
    try {
      content = fs.readFileSync(filePath, 'utf8');
    } catch {
      continue;
    }
    const parsed = parseDotEnvContent(content);
    loadedFiles.push(filePath);
    for (const [key, value] of Object.entries(parsed)) {
      if (targetEnv[key] === undefined || targetEnv[key] === '') {
        targetEnv[key] = value;
        loadedKeys.push(key);
      }
    }
  }

  return { loadedFiles, loadedKeys };
}
