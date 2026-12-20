import { describe, expect, it } from 'vitest';
import {
  computeRouteBudgets,
  evaluateBundleReport,
  MAX_INITIAL_JS_GZIP_BYTES,
  MAX_ROUTE_GZIP_BYTES,
  MAX_TOTAL_GZIP_BYTES,
} from './check-bundle.mjs';

const KB = 1024;

describe('check-bundle per-route budget calculation', () => {
  const sampleManifest = {
    'index.html': {
      file: 'assets/index-aaa.js',
      name: 'index',
      isEntry: true,
      imports: ['_vendor-react.js', '_app-core.js'],
      dynamicImports: [
        'src/layouts/AuthenticatedShell.tsx',
        '_feature-account.js',
        '_feature-reports.js',
        '_feature-operations.js',
      ],
      css: ['assets/index-aaa.css'],
    },
    '_vendor-react.js': {
      file: 'assets/vendor-react-bbb.js',
      name: 'vendor-react',
    },
    '_app-core.js': {
      file: 'assets/app-core-ccc.js',
      name: 'app-core',
      imports: ['_vendor-react.js'],
      dynamicImports: ['workbox-window.mjs'],
    },
    'workbox-window.mjs': {
      file: 'assets/workbox-window-www.js',
      name: 'workbox-window',
      isDynamicEntry: true,
    },
    'src/layouts/AuthenticatedShell.tsx': {
      file: 'assets/AuthenticatedShell-ddd.js',
      name: 'AuthenticatedShell',
      isDynamicEntry: true,
      imports: ['_vendor-react.js', '_vendor-query.js', '_app-core.js'],
    },
    '_vendor-query.js': {
      file: 'assets/vendor-query-eee.js',
      name: 'vendor-query',
      imports: ['_vendor-react.js'],
    },
    '_feature-account.js': {
      file: 'assets/feature-account-fff.js',
      name: 'feature-account',
      isDynamicEntry: true,
      imports: ['_vendor-react.js', '_app-core.js'],
    },
    '_feature-reports.js': {
      file: 'assets/feature-reports-ggg.js',
      name: 'feature-reports',
      isDynamicEntry: true,
      imports: ['_vendor-react.js', '_app-core.js'],
      dynamicImports: ['_feature-reports-widgets.js', '_feature-reports-widgets.js'],
    },
    '_feature-reports-widgets.js': {
      file: 'assets/feature-reports-widgets-hhh.js',
      name: 'feature-reports-widgets',
      isDynamicEntry: true,
      imports: ['_vendor-react.js', '_feature-reports.js'],
    },
    '_feature-operations.js': {
      file: 'assets/feature-operations-iii.js',
      name: 'feature-operations',
      isDynamicEntry: true,
      imports: ['_vendor-react.js', '_vendor-query.js', '_app-core.js'],
    },
  };

  const sampleSizes = new Map([
    ['index-aaa.js', 10 * KB],
    ['index-aaa.css', 5 * KB],
    ['vendor-react-bbb.js', 100 * KB],
    ['app-core-ccc.js', 50 * KB],
    ['workbox-window-www.js', 2 * KB],
    ['AuthenticatedShell-ddd.js', 2 * KB],
    ['vendor-query-eee.js', 10 * KB],
    ['feature-account-fff.js', 3 * KB],
    ['feature-reports-ggg.js', 15 * KB],
    ['feature-reports-widgets-hhh.js', 6 * KB],
    ['feature-operations-iii.js', 14 * KB],
  ]);

  it('computes initial + shell + route + lazy child widgets without double-counting shared chunks', () => {
    const routes = computeRouteBudgets(sampleManifest, sampleSizes);
    const byName = new Map(routes.map((r) => [r.name, r]));

    // Login / public route: initial (10 + 5 + 100 + 50 = 165) + feature-account (3) = 168 KB
    expect(byName.get('public/login (feature-account)')?.gzipBytes).toBe(168 * KB);

    // Authenticated shell baseline: initial (165) + shell (2) + vendor-query (10) = 177 KB
    // Reports route: 177 + feature-reports (15) + feature-reports-widgets (6) = 198 KB
    expect(byName.get('feature-reports')?.gzipBytes).toBe(198 * KB);

    // Operations route: 177 + feature-operations (14) = 191 KB (vendor-query counted once)
    expect(byName.get('feature-operations')?.gzipBytes).toBe(191 * KB);

    // Account route inside shell: 177 + feature-account (3) = 180 KB
    expect(byName.get('feature-account')?.gzipBytes).toBe(180 * KB);
  });

  it('fails when any single route exceeds MAX_ROUTE_GZIP_BYTES even if initial JS and total are under limits', () => {
    const oversized = new Map(sampleSizes);
    oversized.set('feature-reports-widgets-hhh.js', 80 * KB); // 177 + 15 + 80 = 272 KB > 250 KB

    const routes = computeRouteBudgets(sampleManifest, oversized);
    const errors = evaluateBundleReport({
      initialJsGzipBytes: 160 * KB,
      totalGzipBytes: 290 * KB,
      routes,
    });

    expect(errors).toEqual(
      expect.arrayContaining([expect.stringContaining('Route "feature-reports"')]),
    );
  });

  it('fails when initial JS exceeds MAX_INITIAL_JS_GZIP_BYTES or total exceeds MAX_TOTAL_GZIP_BYTES', () => {
    const routes = computeRouteBudgets(sampleManifest, sampleSizes);
    const errors = evaluateBundleReport({
      initialJsGzipBytes: MAX_INITIAL_JS_GZIP_BYTES + 1,
      totalGzipBytes: MAX_TOTAL_GZIP_BYTES + 1,
      routes,
    });

    expect(errors.length).toBe(2);
    expect(errors[0]).toContain('Initial JS');
    expect(errors[1]).toContain('Total gzipped bundle size');
  });

  it('passes when initial JS <= 200 KB, all routes <= 250 KB, and total <= 330 KB', () => {
    const routes = computeRouteBudgets(sampleManifest, sampleSizes);
    const errors = evaluateBundleReport({
      initialJsGzipBytes: 160 * KB,
      totalGzipBytes: 217 * KB,
      routes,
    });

    expect(errors).toEqual([]);
  });

  it('exposes the documented budget constants', () => {
    expect(MAX_INITIAL_JS_GZIP_BYTES).toBe(200 * KB);
    expect(MAX_ROUTE_GZIP_BYTES).toBe(250 * KB);
    expect(MAX_TOTAL_GZIP_BYTES).toBe(330 * KB);
  });

  it('keeps initial 200KB and each route 250KB even with the approved 330KB whole-app budget', () => {
    expect(evaluateBundleReport({ initialJsGzipBytes: 201 * KB, totalGzipBytes: 320 * KB, routes: [{ name: 'admin', gzipBytes: 251 * KB }] })).toHaveLength(2);
    expect(evaluateBundleReport({ initialJsGzipBytes: 200 * KB, totalGzipBytes: 330 * KB, routes: [{ name: 'admin', gzipBytes: 250 * KB }] })).toEqual([]);
  });
});
