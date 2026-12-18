import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const ASSETS_DIR = join(process.cwd(), 'apps', 'web', 'dist', 'assets');
const MAX_TOTAL_GZIP_BYTES = 250 * 1024;
const FORBIDDEN_PATTERNS = [
  /service_role/i,
  /SUPABASE_SERVICE_ROLE_KEY/i,
  /CLOUDINARY_API_SECRET/i,
  /DATABASE_URL/i,
];

let files;
try {
  files = readdirSync(ASSETS_DIR);
} catch {
  console.error(`[check:bundle] FAILED: missing build output at ${ASSETS_DIR}`);
  process.exit(1);
}

const bundleFiles = files.filter((file) => file.endsWith('.js') || file.endsWith('.css'));
if (!bundleFiles.some((file) => file.endsWith('.js'))) {
  console.error('[check:bundle] FAILED: no JavaScript bundle found in apps/web/dist/assets');
  process.exit(1);
}

let totalGzipBytes = 0;
const errors = [];

for (const file of bundleFiles) {
  const buf = readFileSync(join(ASSETS_DIR, file));
  const gzipSize = gzipSync(buf).length;
  totalGzipBytes += gzipSize;
  console.log(`[check:bundle] ${file}: ${(buf.length / 1024).toFixed(1)} KB raw / ${(gzipSize / 1024).toFixed(1)} KB gzip`);

  const text = buf.toString('utf8');
  for (const forbidden of FORBIDDEN_PATTERNS) {
    if (forbidden.test(text)) {
      errors.push(`Forbidden server identifier (${forbidden}) found in built asset ${file}`);
    }
  }
}

if (totalGzipBytes > MAX_TOTAL_GZIP_BYTES) {
  errors.push(
    `Total gzipped bundle size (${(totalGzipBytes / 1024).toFixed(1)} KB) exceeds budget (${MAX_TOTAL_GZIP_BYTES / 1024} KB)`,
  );
}

if (errors.length > 0) {
  console.error('[check:bundle] FAILED:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `[check:bundle] PASS: total ${(totalGzipBytes / 1024).toFixed(1)} KB gzip (budget ${MAX_TOTAL_GZIP_BYTES / 1024} KB).`,
);
