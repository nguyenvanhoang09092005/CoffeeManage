import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const DIST_DIR = join(process.cwd(), 'apps', 'web', 'dist');
const ASSETS_DIR = join(DIST_DIR, 'assets');
const INDEX_HTML = join(DIST_DIR, 'index.html');
const MANIFEST_PATH = join(DIST_DIR, '.vite', 'manifest.json');

// Primary user-facing budgets:
// - Initial JS parsed/executed on cold load (from dist/index.html) <= 200 KB gzip
// - Any individual route (initial JS + CSS + AuthenticatedShell + route lazy chunks + lazy child widgets) <= 260 KB gzip
//   (enforces .agent/skills/dashboard-charts/SKILL.md §8 for Reports and protects all other routes)
// Secondary whole-app guardrail:
// - Whole-app budget includes all lazy routes even though users load one at a time.
// - Role separation adds 54 isolated route entries and session/device controls.
// - Allow 400 KB for the complete application; retain the 200 KB initial and 260 KB route limits.
export const MAX_INITIAL_JS_GZIP_BYTES = 200 * 1024;
export const MAX_ROUTE_GZIP_BYTES = 260 * 1024;
export const MAX_TOTAL_GZIP_BYTES = 400 * 1024;

const FORBIDDEN_PATTERNS = [
  /service_role/i,
  /SUPABASE_SERVICE_ROLE_KEY/i,
  /CLOUDINARY_API_SECRET/i,
  /DATABASE_URL/i,
];

function collectStaticGraph(manifest, startKeys) {
  const visitedKeys = new Set();
  const assets = new Set();
  const queue = [...startKeys];

  while (queue.length > 0) {
    const key = queue.shift();
    if (!key || visitedKeys.has(key)) continue;
    visitedKeys.add(key);
    const entry = manifest[key];
    if (!entry) continue;
    if (entry.file) assets.add(basename(entry.file));
    for (const css of entry.css ?? []) {
      assets.add(basename(css));
    }
    for (const imp of entry.imports ?? []) {
      if (!visitedKeys.has(imp)) queue.push(imp);
    }
  }

  return { visitedKeys, assets };
}

function collectRouteOwnAssets(manifest, startKey, initialKeys) {
  const visitedKeys = new Set();
  const assets = new Set();
  const queue = [startKey];

  while (queue.length > 0) {
    const key = queue.shift();
    if (!key || visitedKeys.has(key)) continue;
    visitedKeys.add(key);
    const entry = manifest[key];
    if (!entry) continue;
    if (entry.file) assets.add(basename(entry.file));
    for (const css of entry.css ?? []) {
      assets.add(basename(css));
    }
    for (const imp of entry.imports ?? []) {
      if (!visitedKeys.has(imp)) queue.push(imp);
    }
    // Follow lazy child widgets of the route (e.g. feature-reports -> feature-reports-widgets),
    // but do not pull background app-core dynamic chunks (e.g. workbox-window) into route render cost.
    if (!initialKeys.has(key)) {
      for (const dyn of entry.dynamicImports ?? []) {
        if (!visitedKeys.has(dyn)) queue.push(dyn);
      }
    }
  }

  return assets;
}

function sumAssetGzipBytes(assetSet, assetGzipSizes) {
  let total = 0;
  for (const file of assetSet) {
    const size = assetGzipSizes.get(file);
    if (size === undefined) {
      throw new Error(`Manifest referenced asset "${file}" which was not found in dist/assets`);
    }
    total += size;
  }
  return total;
}

export function computeRouteBudgets(manifest, assetGzipSizes) {
  const entryPair = Object.entries(manifest).find(([, entry]) => entry.isEntry);
  if (!entryPair) {
    throw new Error('Could not locate Vite entry chunk (isEntry: true) in .vite/manifest.json');
  }

  const [entryKey, entryChunk] = entryPair;
  const initialGraph = collectStaticGraph(manifest, [entryKey]);

  const dynamicKeys = [...new Set(entryChunk.dynamicImports ?? [])];
  const shellKey = dynamicKeys.find((key) => {
    const chunk = manifest[key];
    return chunk?.name === 'AuthenticatedShell' || key.includes('AuthenticatedShell');
  });

  const shellGraph = shellKey
    ? collectStaticGraph(manifest, [shellKey])
    : { visitedKeys: new Set(), assets: new Set() };

  const routeKeys = dynamicKeys.filter((key) => key !== shellKey);
  if (routeKeys.length === 0) {
    throw new Error('No lazy route chunks found in .vite/manifest.json dynamicImports');
  }

  const routes = [];
  for (const routeKey of routeKeys) {
    const chunk = manifest[routeKey];
    const name = chunk?.name || routeKey;
    const routeOwnAssets = collectRouteOwnAssets(manifest, routeKey, initialGraph.visitedKeys);

    // Public unauthenticated entry (login / mfa) loads initial + feature-account without AuthenticatedShell
    if (name === 'feature-account') {
      const publicAssets = new Set([...initialGraph.assets, ...routeOwnAssets]);
      routes.push({
        name: 'public/login (feature-account)',
        assets: [...publicAssets].sort(),
        gzipBytes: sumAssetGzipBytes(publicAssets, assetGzipSizes),
      });
    }

    const authenticatedAssets = new Set([
      ...initialGraph.assets,
      ...shellGraph.assets,
      ...routeOwnAssets,
    ]);
    routes.push({
      name,
      assets: [...authenticatedAssets].sort(),
      gzipBytes: sumAssetGzipBytes(authenticatedAssets, assetGzipSizes),
    });
  }

  return routes.sort((a, b) => b.gzipBytes - a.gzipBytes);
}

export function evaluateBundleReport({ initialJsGzipBytes, totalGzipBytes, routes }) {
  const errors = [];

  if (initialJsGzipBytes === 0) {
    errors.push('Could not identify initial JS chunks from apps/web/dist/index.html');
  }

  if (initialJsGzipBytes > MAX_INITIAL_JS_GZIP_BYTES) {
    errors.push(
      `Initial JS gzipped size (${(initialJsGzipBytes / 1024).toFixed(1)} KB) exceeds budget (${MAX_INITIAL_JS_GZIP_BYTES / 1024} KB)`,
    );
  }

  for (const route of routes) {
    if (route.gzipBytes > MAX_ROUTE_GZIP_BYTES) {
      errors.push(
        `Route "${route.name}" gzipped size (${(route.gzipBytes / 1024).toFixed(1)} KB) exceeds per-route budget (${MAX_ROUTE_GZIP_BYTES / 1024} KB)`,
      );
    }
  }

  if (totalGzipBytes > MAX_TOTAL_GZIP_BYTES) {
    errors.push(
      `Total gzipped bundle size (${(totalGzipBytes / 1024).toFixed(1)} KB) exceeds whole-app safety budget (${MAX_TOTAL_GZIP_BYTES / 1024} KB)`,
    );
  }

  return errors;
}

function main() {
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

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    console.error(
      `[check:bundle] FAILED: missing or invalid Vite manifest at ${MANIFEST_PATH} (ensure build.manifest: true in apps/web/vite.config.ts)`,
    );
    process.exit(1);
  }

  const initialJsFiles = new Set();
  const assetRefRegex = /(?:src|href)=["']\/?assets\/([^"']+\.js)["']/g;
  for (const match of indexHtml.matchAll(assetRefRegex)) {
    initialJsFiles.add(basename(match[1]));
  }

  const bundleFiles = files.filter((file) => file.endsWith('.js') || file.endsWith('.css')).sort();
  if (!bundleFiles.some((file) => file.endsWith('.js'))) {
    console.error('[check:bundle] FAILED: no JavaScript bundle found in apps/web/dist/assets');
    process.exit(1);
  }

  let totalGzipBytes = 0;
  let initialJsGzipBytes = 0;
  const assetGzipSizes = new Map();
  const errors = [];

  for (const file of bundleFiles) {
    const buf = readFileSync(join(ASSETS_DIR, file));
    const gzipSize = gzipSync(buf).length;
    assetGzipSizes.set(file, gzipSize);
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

  let routes = [];
  try {
    routes = computeRouteBudgets(manifest, assetGzipSizes);
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  console.log('[check:bundle] Per-route gzipped budgets (initial JS+CSS + shell + route lazy chunks):');
  for (const route of routes) {
    console.log(
      `[check:bundle]   route ${route.name}: ${(route.gzipBytes / 1024).toFixed(1)} KB gzip (budget ${MAX_ROUTE_GZIP_BYTES / 1024} KB)`,
    );
  }

  errors.push(...evaluateBundleReport({ initialJsGzipBytes, totalGzipBytes, routes }));

  if (errors.length > 0) {
    console.error('[check:bundle] FAILED:');
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  const heaviestRoute = routes[0];
  console.log(
    `[check:bundle] PASS: initial JS ${(initialJsGzipBytes / 1024).toFixed(1)} KB (<= ${MAX_INITIAL_JS_GZIP_BYTES / 1024} KB); heaviest route "${heaviestRoute.name}" ${(heaviestRoute.gzipBytes / 1024).toFixed(1)} KB (<= ${MAX_ROUTE_GZIP_BYTES / 1024} KB); total app ${(totalGzipBytes / 1024).toFixed(1)} KB (<= ${MAX_TOTAL_GZIP_BYTES / 1024} KB).`,
  );
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  main();
}
