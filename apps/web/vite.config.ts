import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { buildSecurityHeaders } from './src/config/security-headers';

const CONFIG_DIR = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, CONFIG_DIR, 'VITE_');
  const supabaseUrl = env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321';
  const apiUrl = env.VITE_API_URL || 'http://127.0.0.1:3001';

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: 'auto',
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon-180.png'],
        manifest: {
          lang: 'vi',
          name: 'Quản lý Quán Cà Phê',
          short_name: 'Cafe ERP',
          description: 'Ứng dụng nội bộ vận hành quán cà phê',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          theme_color: '#1C1917',
          background_color: '#FAFAF9',
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // Precache app shell + CacheFirst for public Cloudinary menu images
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          // Route chunks load on demand; Staff installations do not precache management screens.
          globIgnores: ['**/feature-admin*.js', '**/feature-reports*.js', '**/feature-menu*.js', '**/feature-inventory*.js', '**/feature-scheduling*.js', '**/feature-attendance*.js', '**/admin-*.js', '**/manager-*.js'],
          cleanupOutdatedCaches: true,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/auth\//, /^\/rest\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/res\.cloudinary\.com\/.*\/image\/upload\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'cloudinary-menu-images',
                expiration: {
                  maxEntries: 200,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],
    envPrefix: 'VITE_',
    server: {
      headers: buildSecurityHeaders({
        mode: 'development',
        supabaseUrl,
        apiUrl,
      }),
    },
    preview: {
      headers: buildSecurityHeaders({
        mode: 'preview',
        supabaseUrl,
        apiUrl,
      }),
    },
    esbuild: {
      legalComments: 'none',
    },
    build: {
      minify: 'terser',
      terserOptions: { compress: { passes: 2 }, format: { comments: false } },
      manifest: true,
      sourcemap: false,
      target: 'es2022',
      rollupOptions: {
        onwarn(warning, defaultHandler) {
          if (
            warning.code === 'INVALID_ANNOTATION' &&
            warning.id?.replaceAll('\\', '/').includes('/node_modules/zod/')
          ) {
            return;
          }
          defaultHandler(warning);
        },
        output: {
          manualChunks(id) {
            const norm = id.replaceAll('\\', '/');
            if (norm.includes('node_modules')) {
              if (norm.includes('@supabase/')) return 'vendor-supabase';
              if (norm.includes('@tanstack/react-query')) return 'vendor-query';
              if (norm.includes('react-router')) return 'vendor-router';
              if (norm.includes('react-dom') || norm.includes('/react/')) return 'vendor-react';
              if (norm.includes('/zod/')) return 'vendor-zod';
              if (norm.includes('lucide-react')) return 'vendor-icons';
              return undefined;
            }
            if (norm.includes('/src/features/attendance/device-id')) return 'app-core';
            if (norm.includes('/src/router/role-routes')) return 'app-core';
            if (norm.includes('/src/features/workspaces/workspace-client')) return 'app-core';
            if (norm.includes('/src/features/workspaces/WorkspacePrimitives')) return 'workspace-shared';
            if (norm.includes('/src/features/workspaces/SessionList')) return 'session-controls';
            const rolePage = /\/src\/pages\/(staff|manager|admin)\/([^/]+)\.tsx$/.exec(norm);
            if (rolePage) return `${rolePage[1]}-${rolePage[2]!.toLowerCase()}`;
            if (norm.includes('/src/realtime/') || norm.includes('/src/layouts/')) {
              return 'AuthenticatedShell';
            }
            if (
              norm.includes('/src/auth/') ||
              norm.includes('/src/config/') ||
              norm.includes('/src/components/ui/') ||
              norm.includes('/src/components/PwaRegistration') ||
              norm.includes('-context.tsx') ||
              norm.includes('supabase-operations-client') ||
              norm.includes('/src/features/admin-users/') ||
              norm.includes('/src/features/operations/offline-store') ||
              norm.includes('/src/features/operations/invoice-provider') ||
              norm.includes('/src/features/reports/types')
            ) {
              return 'app-core';
            }
            if (norm.includes('/src/features/inventory/inventory-rules') || norm.includes('/src/features/inventory/types')) return 'inventory-shared';
            if (norm.includes('/src/features/scheduling/schedule-rules') || norm.includes('/src/features/scheduling/types')) return 'scheduling-shared';
            if (norm.includes('/src/pages/AdminPayrollPage')) return 'feature-admin-payroll';
            if (norm.includes('/src/pages/StaffPayslipsPage')) return 'staff-payslip-form';
            if (norm.includes('/src/pages/AdminUsersPage')) return 'feature-admin-users';
            if (norm.includes('/src/components/admin/')) return 'admin-user-controls';
            if (
              norm.includes('/src/pages/AdminPrivacyPage') ||
              norm.includes('/src/pages/AdminBranchesPage') ||
              norm.includes('/src/pages/AdminSettingsPage') ||
              norm.includes('/src/pages/AdminAuditPage')
            ) {
              return 'feature-admin';
            }
            if (
              norm.includes('/src/pages/ReportsDashboardPage') ||
              norm.includes('/src/features/reports/report-metrics') ||
              norm.includes('/src/components/reports/RevenueTrendChart') ||
              norm.includes('/src/components/reports/PeakHoursChart') ||
              norm.includes('/src/components/reports/TopItemsRankingChart') ||
              norm.includes('/src/components/reports/ActionRequiredList')
            ) {
              return 'feature-reports';
            }
            if (norm.includes('/src/pages/AccountPage')) return 'account-security-form';
            if (norm.includes('/src/pages/PrivacyPage')) return 'staff-privacy-form';
            if (norm.includes('/src/pages/LoginPage')) return 'login';
            if (
              norm.includes('/src/pages/MfaPage') ||
              norm.includes('/src/pages/InstallPwaPage') ||
              norm.includes('/src/pages/AuthConfirmPage')
            ) {
              return 'feature-account';
            }
            if (
              norm.includes('/src/pages/InventoryPage') ||
              false
            ) {
              return 'feature-inventory';
            }
            if (
              norm.includes('/src/pages/ManagerSchedulePage') ||
              false
            ) {
              return 'feature-scheduling';
            }
            if (norm.includes('/src/pages/StaffShiftsPage')) return 'staff-shifts-form';
            if (norm.includes('/src/pages/StaffAttendancePage')) return 'staff-attendance-form';
            if (
              norm.includes('/src/pages/ManagerAttendancePage') ||
              false
            ) {
              return 'feature-attendance';
            }
            if (
              norm.includes('/src/components/PosNavTabs') ||
              norm.includes('/src/features/operations/format') ||
              norm.includes('/src/features/operations/use-branch-kds') ||
              norm.includes('/src/features/operations/order-merge')
            ) {
              return 'feature-ops-shared';
            }
            if (
              norm.includes('/src/pages/OrderPage') ||
              norm.includes('/src/features/operations/order/') ||
              norm.includes('/src/features/operations/order-search')
            ) {
              return 'feature-order';
            }
            if (norm.includes('/src/pages/KdsPage')) {
              return 'feature-kds';
            }
            if (norm.includes('/src/pages/CashierPage')) {
              return 'feature-cashier';
            }
            if (
              norm.includes('/src/pages/MenuManagePage') ||
              norm.includes('/src/features/operations/menu/')
            ) {
              return 'feature-menu';
            }
            return undefined;
          },
        },
      },
    },
  };
});
