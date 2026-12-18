import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST_DIR = join(process.cwd(), 'apps', 'web', 'dist');
const ASSETS_DIR = join(DIST_DIR, 'assets');
const INDEX_HTML = join(DIST_DIR, 'index.html');
const MAX_INITIAL_JS_GZIP_BYTES = 200 * 1024;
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

let indexHtml = '';
try {
  indexHtml = readFileSync(INDEX_HTML, 'utf8');
} catch {
  console.error(`[check:bundle] FAILED: missing ${INDEX_HTML}`);
  process.exit(1);
}

const initialJsFiles = new Set();
const assetRefRegex = /(?:src|href)=["']\/?assets\/([^"']+\.js)["']/g;
for (const match of indexHtml.matchAll(assetRefRegex)) {
  initialJsFiles.add(basename(match[1]));
}

const bundleFiles = files.filter((file) => file.endsWith('.js') || file.endsWith('.css'));
if (!bundleFiles.some((file) => file.endsWith('.js'))) {
  console.error('[check:bundle] FAILED: no JavaScript bundle found in apps/web/dist/assets');
  process.exit(1);
}

let totalGzipBytes = 0;
let initialJsGzipBytes = 0;
const errors = [];

for (const file of bundleFiles) {
  const buf = readFileSync(join(ASSETS_DIR, file));
  const gzipSize = gzipSync(buf).length;
  totalGzipBytes += gzipSize;
  const isInitialJs = initialJsFiles.has(file);
  if (isInitialJs) {
    initialJsGzipBytes += gzipSize;
  }
  const tag = isInitialJs ? ' [initial-js]' : '';
  console.log(
    `[check:bundle] ${file}${tag}: ${(buf.length / 1024).toFixed(1)} KB raw / ${(gzipSize / 1024).toFixed(1)} KB gzip`,
  );

  const text = buf.toString('utf8');
  for (const forbidden of FORBIDDEN_PATTERNS) {
    if (forbidden.test(text)) {
      errors.push(`Forbidden server identifier (${forbidden}) found in built asset ${file}`);
    }
  }
}

if (initialJsGzipBytes === 0) {
  errors.push('Could not identify initial JS chunks from apps/web/dist/index.html');
}

if (initialJsGzipBytes > MAX_INITIAL_JS_GZIP_BYTES) {
  errors.push(
    `Initial JS gzipped size (${(initialJsGzipBytes / 1024).toFixed(1)} KB) exceeds budget (${MAX_INITIAL_JS_GZIP_BYTES / 1024} KB)`,
  );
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
  `[check:bundle] PASS: initial JS ${(initialJsGzipBytes / 1024).toFixed(1)} KB gzip (budget ${MAX_INITIAL_JS_GZIP_BYTES / 1024} KB); total ${(totalGzipBytes / 1024).toFixed(1)} KB gzip (budget ${MAX_TOTAL_GZIP_BYTES / 1024} KB).`,
);
