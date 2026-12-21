# Graph Report - CoffeeManage  (2026-12-21)

## Corpus Check
- 425 files · ~390,656 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 12 file(s) not represented in the graph (top: (none) 6, .example 3, .toml 2)

## Summary
- 3594 nodes · 8669 edges · 191 communities (146 shown, 45 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 138 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0652db57`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- routes/admin-users.ts
- steps
- floorplan/types.ts
- services/admin-users.ts
- verify-reports-colors.mjs
- package.json
- check-secrets.mjs
- scripts
- createSupabaseOperationsClient
- main.tsx
- main.tsx
- auth-context.tsx
- PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)
- Cafe ERP Builder
- Kiến trúc & khởi tạo (P0)
- Cơ sở dữ liệu & phân quyền (P1 trở đi)
- Pháp lý Việt Nam (cập nhật đến 12/2026) — KHÔNG phải tư vấn pháp lý
- Hướng dẫn cài 5 skill + bộ skill quán cà phê
- Triển khai & hiệu năng (P10; làm sớm các mục hiệu năng từ P2)
- Bảo mật (áp dụng liên tục; P9 = nghiệm thu)
- AGENTS.md
- README.md
- README.md
- Input
- MenuManagePage.tsx
- cacheAuthVerifier
- services/payroll.ts
- vite.config.ts
- Card
- AdminUsersClient
- registerPayrollRoutes
- vietqr.ts
- schedule-rules.ts
- OperationsClient
- App.tsx
- scheduling/types.ts
- environment
- OrderPage.tsx
- attendance/types.ts
- createSupabaseAttendanceClient
- AttendanceClient
- order-redesign-edit-kds.test.tsx
- kong.yml
- createAuthClientFor
- createFallbackAttendanceClient
- ref_supabase_supabase_js
- web/package.json
- ManagerSchedulePage
- SchedulingClient
- ReportsDashboardPage.tsx
- offline-store.ts
- rest
- create-first-admin.mjs
- createAuthClientFor
- makeAuthClient
- StaffAttendancePage.tsx
- environment
- run-realtime-calibration.mjs
- scheduling/types.ts
- ReportsClient
- InventoryClient
- scheduling-context.tsx
- Button
- routes/admin-branches.ts
- vitest
- WorkspaceFrame
- routes/reports.ts
- rules
- realtime
- reports/types.ts
- db
- ref_node_path
- auth/types.ts
- run-stepped-load.mjs
- with
- supabase-operations-client.ts
- run-db-tests.mjs
- api
- makeAuthClient
- routes/admin-users.ts
- auth
- media.ts
- operations-context.tsx
- services/floorplan.ts
- caddy
- supabase-inventory-client.ts
- backup
- updates
- privacy/types.ts
- RealtimeManager
- interval
- environment
- run-live-e2e.mjs
- storage
- dependencies
- environment
- main.tsx
- reports-dashboard-edge-cases.test.tsx
- kong
- attendance-calc.ts
- AppShell.tsx
- with
- payroll/types.ts
- environment
- deploy.yml
- env
- volumes
- grafana
- netdata
- environment
- admin-users-network.mjs
- floorplan-api.ts
- resources
- healthcheck
- uptime-kuma
- image_tag
- steps
- api-admin-users-client.ts
- backup.sh
- environment
- build-and-scan
- deploy
- routes/floorplan.ts
- restore.sh
- deploy.sh
- migrate.sh
- order-load.js
- entrypoint.sh
- admin-settings.ts
- auth/types.ts
- body
- app-settings.ts
- check-secrets.mjs
- AuthContextValue
- scripts
- body
- WorkspacePrimitives.tsx
- email-provider.ts
- navigation.ts
- check-bundle.mjs
- route-loaders.ts
- computeDashboardMetrics
- security.yml
- semgrep
- FloorplanManagePage.tsx
- env
- on
- privacy/types.ts
- steps
- createFallbackAdminUsersClient
- AdminUserDomainError
- user-permission-matrix.ts
- trivy
- zap-baseline
- services/reports.ts
- security-headers.ts
- cloudinary-url.ts
- createSupabasePrivacyClient
- role-harness.tsx
- test-setup.ts
- createApiPayrollClient
- clientFor
- GuardedActions
- PwaUpdateBanner.tsx
- StatusBanner.tsx
- web/src/config/env.ts
- lazy-service.test.ts
- createFallbackPayrollClient
- createWorkspaceClient
- admin/AccountPage.tsx
- admin/DevicesPage.tsx
- manager/AccountPage.tsx
- manager/DevicesPage.tsx
- ManagerPreferences.tsx
- staff/AccountPage.tsx
- staff/DevicesPage.tsx
- staff/SettingsPage.tsx
- admin/AuditPage.tsx
- admin/OrderPage.tsx
- manager/BranchesPage.tsx
- manager/InventoryPage.tsx
- manager/MenuPage.tsx
- manager/OrderPage.tsx
- manager/OverviewPage.tsx
- manager/PayrollPage.tsx
- staff/CashierPage.tsx
- staff/KdsPage.tsx
- staff/OverviewPage.tsx
- staff/PrivacyPage.tsx

## God Nodes (most connected - your core abstractions)
1. `WorkspaceFrame()` - 111 edges
2. `Button()` - 103 edges
3. `react` - 96 edges
4. `vitest` - 88 edges
5. `Alert()` - 69 edges
6. `Card()` - 68 edges
7. `CardContent()` - 68 edges
8. `CardHeader()` - 66 edges
9. `AuthActor` - 65 edges
10. `CardTitle()` - 62 edges

## Surprising Connections (you probably didn't know these)
- `login()` --calls--> `generateTotp()`  [EXTRACTED]
  tests/e2e-live/admin-users-network.mjs → scripts/lib/totp.mjs
- `main()` --calls--> `loadLiveEnvFiles()`  [EXTRACTED]
  tests/perf/run-realtime-calibration.mjs → scripts/lib/live-env.mjs
- `main()` --calls--> `loadLiveEnvFiles()`  [EXTRACTED]
  tests/perf/run-stepped-load.mjs → scripts/lib/live-env.mjs
- `AuthHarness()` --calls--> `useAuth()`  [EXTRACTED]
  apps/web/src/auth/auth-context.test.tsx → apps/web/src/auth/auth-context.tsx
- `SchedulingProviderProps` --references--> `SchedulingClient`  [EXTRACTED]
  apps/web/src/features/scheduling/scheduling-context.tsx → apps/web/src/features/scheduling/types.ts

## Import Cycles
- None detected.

## Communities (191 total, 45 thin omitted)

### Community 0 - "routes/admin-users.ts"
Cohesion: 0.11
Nodes (13): extractBearerToken(), registerAdminUserRoutes(), clearAuthFailures(), denyAuth(), getLockoutKey(), isLockedOut(), pruneFailureTracker(), recordAuthFailure() (+5 more)

### Community 1 - "steps"
Cohesion: 0.05
Nodes (44): concurrency, cancel-in-progress, group, DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+36 more)

### Community 2 - "floorplan/types.ts"
Cohesion: 0.08
Nodes (37): FloorplanCanvasProps, FloorplanTableProps, buildDefaultFloorplan(), computeTableStatuses(), FREE, LOCKED, OCCUPIED, orderStatusToTableStatus() (+29 more)

### Community 3 - "services/admin-users.ts"
Cohesion: 0.05
Nodes (38): baseConfig, buildTokens(), createStubAdminService(), createStubAuthVerifier(), recentAuthTs(), setupApp(), staleAuthTs(), AccountStatus (+30 more)

### Community 4 - "verify-reports-colors.mjs"
Cohesion: 0.12
Nodes (24): blendAlpha(), checkMode(), contrastRatio(), css, CSS_PATH, CVD_MATRICES, dark, darkFails (+16 more)

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (28): compilerOptions, lib, module, moduleResolution, outDir, rootDir, types, extends (+20 more)

### Community 6 - "check-secrets.mjs"
Cohesion: 0.09
Nodes (27): dependencies, fastify@^5.3.2, @fastify/cors@^11.0.1, @fastify/helmet@^13.0.1, @fastify/rate-limit@^10.2.2, @supabase/supabase-js@^2.49.4, zod@^4.6.7, devDependencies (+19 more)

### Community 7 - "scripts"
Cohesion: 0.05
Nodes (45): description, devDependencies, eslint@^9.25.0, @eslint/js@^9.25.0, eslint-plugin-react-hooks@^5.2.0, globals@^16.0.0, typescript@^5.8.3, typescript-eslint@^8.31.0 (+37 more)

### Community 8 - "createSupabaseOperationsClient"
Cohesion: 0.10
Nodes (9): createSupabaseOperationsClient(), loadOrderWithItems(), mapCashShift(), mapCategory(), mapInvoice(), mapMenuItem(), mapOrder(), mapOrderItem() (+1 more)

### Community 9 - "main.tsx"
Cohesion: 0.11
Nodes (17): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+9 more)

### Community 10 - "main.tsx"
Cohesion: 0.09
Nodes (4): AdminUsersApiError, createApiAdminUsersClient(), getToken(), request()

### Community 11 - "auth-context.tsx"
Cohesion: 0.18
Nodes (14): AuthHarness(), createStubAuthClient(), AuthStateChangeCallback, ChangePasswordSchema, GENERIC_LOGIN_ERROR, GENERIC_MFA_ERROR, GENERIC_PASSWORD_ERROR, LoginSchema (+6 more)

### Community 12 - "PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng)"
Cohesion: 0.22
Nodes (8): §Báo cáo (P8), §Chấm công (P4), §Kho (P6), §Lương (P7) — chỉ viết khi đã có `legal_params`, §Lịch (P5), §Order (P3) — đường găng của quán, §UI (P2), Đặc tả module (đọc đúng mục của phase đang làm)

### Community 13 - "Cafe ERP Builder"
Cohesion: 0.22
Nodes (8): Backlog (ý tưởng ngoài phạm vi hiện tại), Bẫy / lưu ý đã gặp, Checklist phase, Lệnh hay dùng, PROGRESS — đọc file này ĐẦU TIÊN, cập nhật SAU MỖI task (giữ ≤60 dòng), Quyết định đã chốt (không hỏi lại), Trạng thái, Vấn đề mở cần người dùng quyết

### Community 14 - "Kiến trúc & khởi tạo (P0)"
Cohesion: 0.25
Nodes (7): 1. Giao thức mỗi phiên (BẮT BUỘC, tiết kiệm token), 2. Phân vai các skill (đã giải quyết xung đột — không đổi nếu không có lý do), 3. Quyết định đã chốt (mặc định), 4. Phase (mỗi phase đọc đúng 1 file tham chiếu), 5. Định nghĩa "xong" cho mọi task, 6. Việc KHÔNG làm (tránh tốn token), Cafe ERP Builder

### Community 15 - "Cơ sở dữ liệu & phân quyền (P1 trở đi)"
Cohesion: 0.29
Nodes (6): Biến môi trường (file `.env.example` được commit, `.env` thì không), CI tối thiểu (`npm run ci`), Cấu trúc repo, Kiến trúc & khởi tạo (P0), Luồng dữ liệu, Quy ước

### Community 16 - "Pháp lý Việt Nam (cập nhật đến 12/2026) — KHÔNG phải tư vấn pháp lý"
Cohesion: 0.29
Nodes (6): Bảng cần tạo (tên gợi ý), Cơ sở dữ liệu & phân quyền (P1 trở đi), Khuôn bảng mới, Ma trận quyền mặc định, Quy tắc đúng-đắn dữ liệu, Test bắt buộc cho mỗi bảng mới

### Community 17 - "Hướng dẫn cài 5 skill + bộ skill quán cà phê"
Cohesion: 0.29
Nodes (6): 1. Dữ liệu cá nhân (nhân viên + khách nếu có), 2. Lao động – lương (Bộ luật Lao động 2019 và văn bản hướng dẫn), 3. Thuế & hóa đơn điện tử, 4. An ninh mạng & hệ thống, 5. Checklist trước khi chạy thật, Pháp lý Việt Nam (cập nhật đến 12/2026) — KHÔNG phải tư vấn pháp lý

### Community 18 - "Triển khai & hiệu năng (P10; làm sớm các mục hiệu năng từ P2)"
Cohesion: 0.29
Nodes (6): 1. Cài đặt (đúng nguồn), 2. Xung đột đã xử lý — chọn gì, bỏ gì, 3. Cài bộ skill quán cà phê, 4. Cách làm việc để tiết kiệm token, 5. Việc bạn phải tự làm (Claude không làm thay được), Hướng dẫn cài 5 skill + bộ skill quán cà phê

### Community 19 - "Bảo mật (áp dụng liên tục; P9 = nghiệm thu)"
Cohesion: 0.33
Nodes (5): Giám sát & backup (xem security.md §A), Hiệu năng ("mở ngay trên mọi máy, dữ liệu mới hiện tức thì"), Máy chủ thật, Triển khai & hiệu năng (P10; làm sớm các mục hiệu năng từ P2), UAT & bàn giao

### Community 20 - "AGENTS.md"
Cohesion: 0.33
Nodes (5): A. Chống sập, quá tải, DoS/DDoS, B. Chống lộ dữ liệu & chiếm quyền, Bảo mật (áp dụng liên tục; P9 = nghiệm thu), C. Chuỗi cung ứng & vận hành, Nghiệm thu P9 (tick hết mới qua phase)

### Community 23 - "Input"
Cohesion: 0.07
Nodes (54): runImport(), EmployeeDetailPanel(), handleDeleteConfirm(), handleLifecycleConfirm(), handleResetPassword(), handleSaveProfile(), runQuickAction(), AlertDescription() (+46 more)

### Community 24 - "MenuManagePage.tsx"
Cohesion: 0.17
Nodes (15): Label(), buildCloudinaryMenuUrl(), getCategoryGradient(), MenuItemCard(), MenuItemDrawer(), OrderMenuCard, useDebouncedValue(), ToggleSwitch() (+7 more)

### Community 26 - "services/payroll.ts"
Cohesion: 0.05
Nodes (63): AuditRecordInput, AddAdvanceInput, AddDeductionInput, AdvanceRow, AttendanceDayRow, BranchRow, BranchWageSummary, AmountLineInput (+55 more)

### Community 27 - "vite.config.ts"
Cohesion: 0.15
Nodes (9): @tailwindcss/vite@^4.3.5, vite@^6.3.3, vite-plugin-pwa@^1.3.0, @vitejs/plugin-react@^4.4.1, CONFIG_DIR, @tailwindcss/vite, vite, vite-plugin-pwa (+1 more)

### Community 28 - "Card"
Cohesion: 0.12
Nodes (32): getHomePathForRole(), getRoleLabel(), BulkImportPanel(), handleFile(), parseSimpleCsv(), AUDIT_ACTION_LABELS, CONTRACT_TYPE_LABELS, ROLE_OPTIONS (+24 more)

### Community 30 - "registerPayrollRoutes"
Cohesion: 0.11
Nodes (20): AddAdvanceBodySchema, AddDeductionBodySchema, BranchFilterQuerySchema, CreateContractBodySchema, CreatePeriodBodySchema, extractBearerToken(), IdParamsSchema, IsoDateSchema (+12 more)

### Community 31 - "vietqr.ts"
Cohesion: 0.17
Nodes (14): buildVietQrPayload(), crc16Ccitt(), generateQrMatrix(), drawFinder(), setModule(), GF_EXP, GF_LOG, gfMul() (+6 more)

### Community 32 - "schedule-rules.ts"
Cohesion: 0.10
Nodes (28): addDaysToDateKey(), ApprovedLeaveInput, buildVietnamIso(), dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), getMondayDateKey(), legalSeverity() (+20 more)

### Community 35 - "App.tsx"
Cohesion: 0.19
Nodes (18): App(), AppProps, AppShellRouter(), AuthenticatedShell, IdentityBoundary(), LegacyPersonalRedirect(), RoleHomeRedirect(), RouteLoadingFallback() (+10 more)

### Community 36 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (8): createSupabaseSchedulingClient(), mapAvailability(), mapLeave(), mapShift(), mapSwap(), mapTemplate(), throwIfError(), trimHm()

### Community 37 - "environment"
Cohesion: 0.08
Nodes (24): environment, API_EXTERNAL_URL, GOTRUE_API_HOST, GOTRUE_API_PORT, GOTRUE_DB_DATABASE_URL, GOTRUE_DB_DRIVER, GOTRUE_DISABLE_SIGNUP, GOTRUE_JWT_ADMIN_ROLES (+16 more)

### Community 38 - "OrderPage.tsx"
Cohesion: 0.05
Nodes (68): AuthContext, INITIAL_STATE, useAuth(), POS_TABS, PosNavTabs(), QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView() (+60 more)

### Community 39 - "attendance/types.ts"
Cohesion: 0.12
Nodes (26): PunchKind, managerProfile, staffProfile, AlertKind, AlertStatus, ALLOWED_SELFIE_MIMES, AttendanceAlertRecord, AttendanceCorrectionRecord (+18 more)

### Community 40 - "createSupabaseAttendanceClient"
Cohesion: 0.11
Nodes (7): createSupabaseAttendanceClient(), extensionFromMime(), mapAlert(), mapCorrection(), mapDay(), mapDevice(), mapPunch()

### Community 41 - "AttendanceClient"
Cohesion: 0.12
Nodes (4): AttendanceContext, AttendanceContextValue, AttendanceProviderProps, AttendanceClient

### Community 42 - "order-redesign-edit-kds.test.tsx"
Cohesion: 0.22
Nodes (10): AuthProvider(), createAuthClient(), renderWithProviders(), matchesVietnameseSearch(), normalizeVietnamese(), PersistedDraftLine, PersistedOrderDraft, saveOrderDraft() (+2 more)

### Community 43 - "kong.yml"
Cohesion: 0.09
Nodes (22): acls, consumer, group, allow, hide_credentials, hide_groups_header, consumers, keyauth_credentials (+14 more)

### Community 46 - "ref_supabase_supabase_js"
Cohesion: 0.29
Nodes (10): main(), record(), results, decodeJwtMeta(), __dirname, extractProjectRefFromUrl(), __filename, maskSecret() (+2 more)

### Community 47 - "web/package.json"
Cohesion: 0.14
Nodes (18): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, terser@^5.51.4, @testing-library/react@^16.3.0, @types/react@^19.1.2, @types/react-dom@^19.1.2 (+10 more)

### Community 48 - "ManagerSchedulePage"
Cohesion: 0.11
Nodes (13): ConfirmDeleteDialog(), ConfirmDeleteDialogProps, formatVietnamHm(), useScheduling(), DAY_LABELS, LEAVE_KIND_LABEL, ManagerSchedulePage(), monthRangeForWeek() (+5 more)

### Community 51 - "ReportsDashboardPage.tsx"
Cohesion: 0.14
Nodes (22): WidgetErrorBoundary, ActionListSkeleton(), ChartCardSkeleton(), KpiGridSkeleton(), StatusBannerSkeleton(), CompareMode, DatePreset, EMPTY_INVENTORY_ALERTS (+14 more)

### Community 52 - "offline-store.ts"
Cohesion: 0.16
Nodes (7): createIndexedDbOfflineStore(), withStore(), createMemoryOfflineStore(), idbRequest(), openOfflineDb(), QueuedOrderEntry, QueuedOrderItem

### Community 53 - "rest"
Cohesion: 0.11
Nodes (19): deploy, deploy, deploy, deploy, resources, deploy, cpus, memory (+11 more)

### Community 54 - "create-first-admin.mjs"
Cohesion: 0.19
Nodes (19): assertNoCliArguments(), createFirstAdmin(), DEFAULT_ADMIN_NAME, DEFAULT_BRANCH_NAME, ensureDefaultBranch(), main(), promptHidden(), promptLine() (+11 more)

### Community 57 - "StaffAttendancePage.tsx"
Cohesion: 0.22
Nodes (14): useAttendance(), combineVnDateAndTimeToIso(), formatMinutesToHours(), formatVnDateTime(), formatVnTime(), getTodayVnDateString(), alertKindLabel(), ManagerAttendancePage() (+6 more)

### Community 58 - "environment"
Cohesion: 0.09
Nodes (22): environment, ALLOWED_ORIGINS, API_JWT_SECRET, APP_ENV, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME, DB_AFTER_CONNECT_QUERY (+14 more)

### Community 59 - "run-realtime-calibration.mjs"
Cohesion: 0.25
Nodes (15): cleanup(), correctedDeliveryLag(), createFixture(), main(), measureClockSkew(), median(), openSubscribers(), percentile() (+7 more)

### Community 60 - "scheduling/types.ts"
Cohesion: 0.12
Nodes (24): COWORKERS, MANAGER_PROFILE, STAFF_PROFILE, availabilityFormSchema, AvailabilityRecord, BranchCoworker, CreateTemplateInput, LeaveKind (+16 more)

### Community 61 - "ReportsClient"
Cohesion: 0.14
Nodes (6): createFallbackReportsClient(), empty(), ReportsContext, useReports(), ReportDashboardData, ReportsClient

### Community 62 - "InventoryClient"
Cohesion: 0.15
Nodes (5): createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProviderProps, InventoryClient

### Community 63 - "scheduling-context.tsx"
Cohesion: 0.14
Nodes (5): createFallbackSchedulingClient(), SchedulingContext, SchedulingContextValue, SchedulingProvider(), SchedulingProviderProps

### Community 64 - "Button"
Cohesion: 0.08
Nodes (49): Props, State, Alert(), AlertProps, alertVariants, Button(), ButtonProps, buttonVariants (+41 more)

### Community 65 - "routes/admin-branches.ts"
Cohesion: 0.10
Nodes (17): AdminBranchRouteDeps, BranchIdParamsSchema, CreateBranchBodySchema, extractBearerToken(), registerAdminBranchRoutes(), requireAuth(), baseConfig, sampleBranch (+9 more)

### Community 66 - "vitest"
Cohesion: 0.06
Nodes (39): buildApp(), fastify, FastifyContextConfig, LOG_REDACT_PATHS, LogDestinationStream, baseConfig, ApiEnv, AppEnvSchema (+31 more)

### Community 67 - "WorkspaceFrame"
Cohesion: 0.09
Nodes (18): WorkspaceFrame(), AdminAttendancePage(), AdminBranchesPage(), AdminNotificationsPage(), AdminOverviewPage(), AdminPayrollPage(), AdminUsersPage(), ManagerAttendancePage() (+10 more)

### Community 68 - "routes/reports.ts"
Cohesion: 0.08
Nodes (32): BuildAppOptions, extractBearerToken(), IsoDateSchema, parseDateRange(), registerReportRoutes(), denyAuth(), resolveScopedBranch(), verifyManagerOrAdmin() (+24 more)

### Community 69 - "rules"
Cohesion: 0.11
Nodes (17): channels, email, telegram, enabled, recipient_env, smtp_host_env, rules, channels (+9 more)

### Community 70 - "realtime"
Cohesion: 0.08
Nodes (23): driver, driver, internal, networks, edge_net, internal_net, cap_drop, container_name (+15 more)

### Community 71 - "reports/types.ts"
Cohesion: 0.13
Nodes (21): createApiReportsClient(), buildQuery(), getAccessToken(), safeFetch(), throwHttpError(), isValidDashboardPayload(), mapStatusToErrorKind(), AttendanceSummaryRow (+13 more)

### Community 72 - "db"
Cohesion: 0.12
Nodes (16): command, container_name, environment, image, networks, restart, security_opt, user (+8 more)

### Community 73 - "ref_node_path"
Cohesion: 0.07
Nodes (22): isValidOrigin(), parseApiEnv(), loadApiDotEnv(), LoadDotEnvResult, parseDotEnvContent(), start(), manifest, ROOT (+14 more)

### Community 74 - "auth/types.ts"
Cohesion: 0.08
Nodes (15): AuthProviderProps, AssuranceLevel, AuthClient, AuthProfile, AuthSessionSummary, AuthStatus, InventoryProvider(), sampleBranches (+7 more)

### Community 75 - "run-stepped-load.mjs"
Cohesion: 0.16
Nodes (17): API_PORT, cleanupTestFixtures(), COOLDOWN_MS, diffStatements(), IMMUTABLE_TRIGGERS, main(), openRealtimeSubscribers(), percentile() (+9 more)

### Community 76 - "with"
Cohesion: 0.17
Nodes (12): with, allow_issue_writing, cache, exit-code, fail_action, ignore-unfixed, node-version, scan-ref (+4 more)

### Community 77 - "supabase-operations-client.ts"
Cohesion: 0.07
Nodes (43): ReceiptPrintViewProps, MenuItemCardProps, MenuItemDrawerProps, CachedBranchMenu, createAuthClientFor(), InMemoryRealtimeBackend, renderClientView(), OrderCartLine (+35 more)

### Community 78 - "run-db-tests.mjs"
Cohesion: 0.07
Nodes (45): buildPublicRlsAuditSql(), createRunner(), evaluateRlsAuditRows(), isCommandAvailable(), isDockerContainerRunning(), main(), parsePgBool(), parseRlsAuditOutput() (+37 more)

### Community 79 - "api"
Cohesion: 0.12
Nodes (16): cap_drop, condition, container_name, depends_on, image, networks, read_only, restart (+8 more)

### Community 81 - "routes/admin-users.ts"
Cohesion: 0.07
Nodes (27): AdminUserRouteDeps, BulkImportBodySchema, CccdSchema, ContractInputSchema, ContractTypeSchema, CreateUserBodySchema, csvCell(), DeleteBodySchema (+19 more)

### Community 82 - "auth"
Cohesion: 0.12
Nodes (16): cap_drop, container_name, depends_on, deploy, image, networks, read_only, restart (+8 more)

### Community 83 - "media.ts"
Cohesion: 0.18
Nodes (14): extractBearerToken(), MediaRouteDeps, registerMediaRoutes(), denyAuth(), requireManagerUp(), SignUploadBodySchema, AuthVerifier, buildMenuUploadFolder() (+6 more)

### Community 84 - "operations-context.tsx"
Cohesion: 0.08
Nodes (14): AppShellRouterProps, createAuth(), renderWithProviders(), InvoiceProvider, IssueInvoiceInput, IssueInvoiceItem, IssueInvoiceResult, MockInvoiceProvider (+6 more)

### Community 85 - "services/floorplan.ts"
Cohesion: 0.11
Nodes (28): ACTORS, BASE_CONFIG, buildTestApp(), makeStubService(), SAMPLE_TABLE, SAMPLE_ZONE, BranchFloorplanSnapshot, BulkCreateTablesInput (+20 more)

### Community 86 - "caddy"
Cohesion: 0.12
Nodes (16): cap_add, cap_drop, container_name, environment, image, networks, ports, read_only (+8 more)

### Community 87 - "supabase-inventory-client.ts"
Cohesion: 0.06
Nodes (49): ADMIN_VARIANCE_THRESHOLD_VND, calculateWeightedAvgCostVnd(), computeStockAlerts(), evaluateStocktakePreview(), ExpiringBatchAlert, LowStockAlert, StockAlertsResult, StocktakePreview (+41 more)

### Community 88 - "backup"
Cohesion: 0.15
Nodes (14): build, build, cap_drop, container_name, networks, read_only, restart, security_opt (+6 more)

### Community 89 - "updates"
Cohesion: 0.11
Nodes (18): prefix, default-days, dependency-type, update-types, dev-dependencies, day, interval, time (+10 more)

### Community 90 - "privacy/types.ts"
Cohesion: 0.10
Nodes (5): createFallbackPrivacyClient(), PrivacyContext, PrivacyProvider(), PrivacyProviderProps, PrivacyClient

### Community 91 - "RealtimeManager"
Cohesion: 0.06
Nodes (37): ADM, BRANCH_KEY_MAP, domainRefreshTables(), FAST, FORBIDDEN_REALTIME_TABLES, getDebounceMsForTable(), getQueryKeysForTable(), OPS (+29 more)

### Community 92 - "interval"
Cohesion: 0.49
Nodes (14): healthcheck, healthcheck, healthcheck, healthcheck, healthcheck, interval, retries, start_period (+6 more)

### Community 93 - "environment"
Cohesion: 0.15
Nodes (13): environment, AGE_RECIPIENT, BACKUP_SCHEDULE, OFFSITE_REMOTE, PGDATABASE, PGHOST, PGPASSWORD, PGPORT (+5 more)

### Community 94 - "run-live-e2e.mjs"
Cohesion: 0.14
Nodes (31): pg@^8.23.1, pg, cleanupE2eData(), IMMUTABLE_TRIGGERS, maskEmail(), createAdminClient(), createAnonClient(), provisionE2eFixtures() (+23 more)

### Community 95 - "storage"
Cohesion: 0.15
Nodes (13): rest, condition, storage, cap_drop, container_name, depends_on, deploy, image (+5 more)

### Community 96 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.511.0, react@^19.1.0, react-dom@^19.1.0, react-router@^7.18.8, @supabase/supabase-js@^2.120.1 (+8 more)

### Community 97 - "environment"
Cohesion: 0.10
Nodes (20): ANON_KEY, DATABASE_URL, FILE_SIZE_LIMIT, FILE_STORAGE_BACKEND_PATH, GLOBAL_S3_BUCKET, PGRST_DB_ANON_ROLE, PGRST_DB_MAX_ROWS, PGRST_DB_POOL (+12 more)

### Community 98 - "main.tsx"
Cohesion: 0.13
Nodes (18): coalesced, getWriteScope(), guardedActions, guardWriteClient(), rpcMethods, setWriteScope(), guardSupabase(), writes (+10 more)

### Community 99 - "reports-dashboard-edge-cases.test.tsx"
Cohesion: 0.09
Nodes (31): DeltaBadge(), KpiCardsGrid, KpiCardsGridProps, MiniSparkline(), PeakHoursChartProps, RevenueTrendChartProps, BASE_METRICS, TargetsDialogProps (+23 more)

### Community 100 - "kong"
Cohesion: 0.11
Nodes (18): condition, auth, realtime, storage, cap_drop, container_name, depends_on, image (+10 more)

### Community 101 - "attendance-calc.ts"
Cohesion: 0.33
Nodes (8): AttendanceCalculationOptions, AttendanceDayCalculation, AttendanceDayStatus, AttendancePunchInput, calculateAttendanceDay(), calculateNightMinutes(), ScheduledShiftWindow, toEpochMs()

### Community 102 - "AppShell.tsx"
Cohesion: 0.17
Nodes (19): BackgroundSyncIndicator(), SyncEvent, AdminShell(), AppShell(), prefetchOnIntent(), toggleSidebarCollapsed(), AppShellProps, RAPID_OP_ROUTES (+11 more)

### Community 103 - "with"
Cohesion: 0.20
Nodes (10): with, cache, exit-code, ignore-unfixed, image-ref, name, node-version, path (+2 more)

### Community 104 - "payroll/types.ts"
Cohesion: 0.12
Nodes (10): STATUS_LABEL, PERIOD, SLIP, CreatePeriodInput, PayrollClient, PayrollPeriod, PayrollStatus, Payslip (+2 more)

### Community 105 - "environment"
Cohesion: 0.22
Nodes (9): GF_SECURITY_ADMIN_PASSWORD, GF_SECURITY_ADMIN_USER, GF_SMTP_ENABLED, GF_SMTP_FROM_ADDRESS, GF_SMTP_HOST, GF_SMTP_PASSWORD, GF_SMTP_USER, GF_USERS_ALLOW_SIGN_UP (+1 more)

### Community 106 - "deploy.yml"
Cohesion: 0.22
Nodes (8): concurrency, cancel-in-progress, group, jobs, name, permissions, contents, packages

### Community 107 - "env"
Cohesion: 0.18
Nodes (11): GHCR_TOKEN, GHCR_USER, IMAGE_REF, INPUT_IMAGE_TAG, REPO_OWNER, SERVER_HOST, SERVER_PORT, SERVER_USER (+3 more)

### Community 108 - "volumes"
Cohesion: 0.25
Nodes (7): services, volumes, grafana_data, netdata_cache, netdata_config, netdata_lib, uptime_kuma_data

### Community 109 - "grafana"
Cohesion: 0.25
Nodes (8): container_name, image, ports, restart, security_opt, user, volumes, grafana

### Community 110 - "netdata"
Cohesion: 0.25
Nodes (8): cap_add, container_name, image, ports, restart, security_opt, volumes, netdata

### Community 111 - "environment"
Cohesion: 0.18
Nodes (11): KONG_ADMIN_ACCESS_LOG, KONG_ADMIN_ERROR_LOG, KONG_DATABASE, KONG_DECLARATIVE_CONFIG, KONG_DNS_ORDER, KONG_PLUGINS, KONG_PROXY_ACCESS_LOG, KONG_PROXY_ERROR_LOG (+3 more)

### Community 112 - "admin-users-network.mjs"
Cohesion: 0.07
Nodes (20): playwright-core@^1.66.1, playwright-core, denials, executablePath, output, results, root, sessions (+12 more)

### Community 113 - "floorplan-api.ts"
Cohesion: 0.20
Nodes (12): createApiFloorplanClient(), request(), decorToApi(), FloorplanApiError, mapDecor(), mapSnapshot(), mapTable(), mapZone() (+4 more)

### Community 114 - "resources"
Cohesion: 0.29
Nodes (7): resources, deploy, cpus, memory, deploy, limits, deploy

### Community 115 - "healthcheck"
Cohesion: 0.57
Nodes (7): healthcheck, interval, retries, test, timeout, healthcheck, healthcheck

### Community 116 - "uptime-kuma"
Cohesion: 0.29
Nodes (7): uptime-kuma, container_name, image, ports, restart, security_opt, volumes

### Community 117 - "image_tag"
Cohesion: 0.29
Nodes (7): description, required, type, image_tag, on, workflow_dispatch, inputs

### Community 118 - "steps"
Cohesion: 0.47
Nodes (6): steps, steps, id, name, run, uses

### Community 119 - "api-admin-users-client.ts"
Cohesion: 0.08
Nodes (29): AppRole, EmployeeDetailPanelProps, AdminUserDetail, AdminUserItem, AdminUsersContext, ApprovalStatus, AppSettingsSnapshot, AuditHistoryEntry (+21 more)

### Community 120 - "backup.sh"
Cohesion: 0.50
Nodes (3): notify_telegram(), on_error(), backup.sh script

### Community 121 - "environment"
Cohesion: 0.40
Nodes (5): DEFAULT_RECIPIENT_EMAIL, DEFAULT_RECIPIENT_TELEGRAM, SEND_EMAIL, TELEGRAM_BOT_TOKEN, environment

### Community 122 - "build-and-scan"
Cohesion: 0.33
Nodes (6): name, outputs, runs-on, timeout-minutes, build-and-scan, image_ref

### Community 123 - "deploy"
Cohesion: 0.33
Nodes (6): environment, name, needs, runs-on, timeout-minutes, deploy

### Community 124 - "routes/floorplan.ts"
Cohesion: 0.11
Nodes (18): BranchQuerySchema, BulkCreateTablesBodySchema, ColorSchema, CreateTableBodySchema, CreateZoneBodySchema, DecorKindSchema, extractBearerToken(), FloorplanRouteDeps (+10 more)

### Community 130 - "admin-settings.ts"
Cohesion: 0.13
Nodes (13): AdminSettingsRouteDeps, AuditQuerySchema, CheckPasswordBodySchema, csvCell(), extractBearerToken(), KdsSettingQuerySchema, registerAdminSettingsRoutes(), requireAdminAal2() (+5 more)

### Community 131 - "auth/types.ts"
Cohesion: 0.13
Nodes (10): createAuthClientFromSupabase(), createSharedSupabaseClient(), createSupabaseAuthClient(), isAppRole(), isAssuranceLevel(), MfaState, generateRandomDeviceId(), getDefaultDeviceLabel() (+2 more)

### Community 132 - "body"
Cohesion: 0.14
Nodes (13): description, label, options, placeholder, body, attributes, id, type (+5 more)

### Community 133 - "app-settings.ts"
Cohesion: 0.10
Nodes (22): createAdminServicesFromClient(), writeAudit(), createSupabaseAdminClients(), assertNotLastActiveAdmin(), upsertCccd(), writeAudit(), scrubAuditJson(), AuditLogQuery (+14 more)

### Community 134 - "check-secrets.mjs"
Cohesion: 0.16
Nodes (14): ALLOWED_LOCAL_PG_PLACEHOLDERS, FORBIDDEN_WEB_PATTERNS, IGNORE_DIRS, IGNORE_FILES, main(), resolveMissingGitleaksBehavior(), ROOT, scanContentForSecrets() (+6 more)

### Community 135 - "AuthContextValue"
Cohesion: 0.22
Nodes (4): AuthContextValue, ActionResult, AuthState, TotpEnrollmentResult

### Community 136 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, preview, test, typecheck

### Community 137 - "body"
Cohesion: 0.15
Nodes (12): description, label, placeholder, body, attributes, id, type, validations (+4 more)

### Community 138 - "WorkspacePrimitives.tsx"
Cohesion: 0.11
Nodes (10): WorkspaceData, cell(), Column, AdminFloorplanPage(), AdminKdsPage(), AdminMenuPage(), AdminReportsPage(), ManagerPrivacyPage() (+2 more)

### Community 139 - "email-provider.ts"
Cohesion: 0.16
Nodes (8): ExtendedAdminUsersDeps, buildInviteEmailContent(), EmailProvider, EmailSendResult, InviteEmailPayload, MockFileEmailProvider, SmtpConfig, SmtpEmailProvider

### Community 140 - "navigation.ts"
Cohesion: 0.19
Nodes (12): ADMIN_NAV, getPrimaryNavForRole(), getSidebarNavForRole(), icons, MANAGER_NAV, NavItem, STAFF_TABS, roles (+4 more)

### Community 141 - "check-bundle.mjs"
Cohesion: 0.21
Nodes (14): ASSETS_DIR, collectRouteOwnAssets(), collectStaticGraph(), computeRouteBudgets(), DIST_DIR, evaluateBundleReport(), FORBIDDEN_PATTERNS, INDEX_HTML (+6 more)

### Community 142 - "route-loaders.ts"
Cohesion: 0.15
Nodes (10): AdminPrivacyPage(), ManagerSchedulePage(), StaffAttendancePage(), lazyWithPreload(), PreloadableComponent, attachRoutePrefetchListener(), createRoutePrefetcher(), normalizeRoutePath() (+2 more)

### Community 143 - "computeDashboardMetrics"
Cohesion: 0.09
Nodes (36): ActionRequiredListProps, InventorySnapshot, ActionAlertItem, addDaysIso(), AUTH_SIGNED_OUT_EVENT, CacheEntry, classifyReportError(), clearInventoryAlertCache() (+28 more)

### Community 144 - "security.yml"
Cohesion: 0.22
Nodes (8): concurrency, cancel-in-progress, group, jobs, name, permissions, contents, security-events

### Community 145 - "semgrep"
Cohesion: 0.33
Nodes (6): image, semgrep, container, name, runs-on, timeout-minutes

### Community 146 - "FloorplanManagePage.tsx"
Cohesion: 0.13
Nodes (18): Draft, DraftDecor, DraftTable, EMPTY_ZONES, FloorplanManagePage(), addDecor(), addTable(), alignSelected() (+10 more)

### Community 147 - "env"
Cohesion: 0.33
Nodes (6): ALLOWED_ORIGINS, API_HOST, API_PORT, APP_ENV, TRUST_PROXY, env

### Community 148 - "on"
Cohesion: 0.33
Nodes (6): on, pull_request, push, workflow_dispatch, branches, branches

### Community 149 - "privacy/types.ts"
Cohesion: 0.25
Nodes (10): ConsentRecord, CreateDataRequestSchema, CURRENT_CONSENT_VERSION, DataRequestKind, DataRequestRecord, DataRequestStatus, DEFAULT_CONSENT_PURPOSE, ResolveDataRequestSchema (+2 more)

### Community 150 - "steps"
Cohesion: 0.53
Nodes (6): steps, name, run, uses, steps, steps

### Community 152 - "AdminUserDomainError"
Cohesion: 0.28
Nodes (6): AdminUserDomainError, attachExtendedAdminUserMethods(), enforceManagerCreateQuota(), sendInviteForUser(), writeAudit(), assertManagerTargetStaffInBranch()

### Community 153 - "user-permission-matrix.ts"
Cohesion: 0.17
Nodes (14): AppRole, ADMIN_MAX_BULK_IMPORT_ROWS, assertActionAllowed(), assertCreateUserPayloadInScope(), assertUpdateUserPayloadInScope(), getBulkImportLimit(), MANAGER_CREATE_ALLOWED_FIELDS, MANAGER_MAX_BULK_IMPORT_ROWS (+6 more)

### Community 154 - "trivy"
Cohesion: 0.50
Nodes (4): trivy, name, runs-on, timeout-minutes

### Community 155 - "zap-baseline"
Cohesion: 0.50
Nodes (4): zap-baseline, name, runs-on, timeout-minutes

### Community 156 - "services/reports.ts"
Cohesion: 0.08
Nodes (28): createFixture(), makeActors(), SAMPLE_DASHBOARD, TEST_ENV, AttendanceSummaryRow, CacheEntry, CogsMarginRow, createSupabaseReportService() (+20 more)

### Community 157 - "security-headers.ts"
Cohesion: 0.52
Nodes (5): buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin()

### Community 158 - "cloudinary-url.ts"
Cohesion: 0.17
Nodes (10): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, CloudinaryTransformOptions, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), handleFileChange() (+2 more)

### Community 159 - "createSupabasePrivacyClient"
Cohesion: 0.23
Nodes (4): createSupabasePrivacyClient(), mapConsent(), mapDataRequest(), mapRetentionRun()

### Community 160 - "role-harness.tsx"
Cohesion: 0.15
Nodes (6): auth, client, params, role, sid, WorkspaceClient

### Community 162 - "createApiPayrollClient"
Cohesion: 0.22
Nodes (3): createApiPayrollClient(), call(), token()

### Community 165 - "PwaUpdateBanner.tsx"
Cohesion: 0.43
Nodes (3): PwaRegistration(), PwaUpdateBanner(), PwaUpdateBannerProps

### Community 166 - "StatusBanner.tsx"
Cohesion: 0.33
Nodes (6): LEVEL_STYLES, StatusBanner, StatusBannerProps, ClassifiedReportError, StoreHealthLevel, ReportErrorKind

### Community 167 - "web/src/config/env.ts"
Cohesion: 0.40
Nodes (4): AppEnvSchema, parseWebEnv(), WebEnv, WebEnvSchema

## Knowledge Gaps
- **45 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `floorplan/types.ts`, `services/admin-users.ts`, `app-settings.ts`, `check-secrets.mjs`, `scripts`, `auth-context.tsx`, `navigation.ts`, `check-bundle.mjs`, `route-loaders.ts`, `computeDashboardMetrics`, `privacy/types.ts`, `Input`, `MenuManagePage.tsx`, `user-permission-matrix.ts`, `cacheAuthVerifier`, `services/payroll.ts`, `services/reports.ts`, `security-headers.ts`, `Card`, `vite.config.ts`, `schedule-rules.ts`, `test-setup.ts`, `App.tsx`, `GuardedActions`, `PwaUpdateBanner.tsx`, `web/src/config/env.ts`, `attendance/types.ts`, `lazy-service.test.ts`, `order-redesign-edit-kds.test.tsx`, `ManagerSchedulePage`, `create-first-admin.mjs`, `run-realtime-calibration.mjs`, `scheduling/types.ts`, `routes/admin-branches.ts`, `routes/reports.ts`, `ref_node_path`, `auth/types.ts`, `supabase-operations-client.ts`, `run-db-tests.mjs`, `operations-context.tsx`, `services/floorplan.ts`, `supabase-inventory-client.ts`, `RealtimeManager`, `main.tsx`, `reports-dashboard-edge-cases.test.tsx`, `attendance-calc.ts`, `payroll/types.ts`?**
  _High betweenness centrality (0.160) - this node is a cross-community bridge._
- **Should `routes/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10756302521008404 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Button` to `floorplan/types.ts`, `WorkspacePrimitives.tsx`, `route-loaders.ts`, `FloorplanManagePage.tsx`, `Input`, `MenuManagePage.tsx`, `Card`, `App.tsx`, `PwaUpdateBanner.tsx`, `OrderPage.tsx`, `StatusBanner.tsx`, `AttendanceClient`, `web/package.json`, `ManagerSchedulePage`, `staff/SettingsPage.tsx`, `ReportsDashboardPage.tsx`, `StaffAttendancePage.tsx`, `ReportsClient`, `InventoryClient`, `scheduling-context.tsx`, `supabase-operations-client.ts`, `operations-context.tsx`, `privacy/types.ts`, `dependencies`, `main.tsx`, `reports-dashboard-edge-cases.test.tsx`, `AppShell.tsx`, `api-admin-users-client.ts`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.048484848484848485 - nodes in this community are weakly interconnected._
- **Why does `OperationsClient` connect `OperationsClient` to `floorplan/types.ts`, `App.tsx`, `order-redesign-edit-kds.test.tsx`, `supabase-operations-client.ts`, `.createClient`, `operations-context.tsx`?**
  _High betweenness centrality (0.027) - this node is a cross-community bridge._
- **Should `floorplan/types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07862679955703211 - nodes in this community are weakly interconnected._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.048701298701298704 - nodes in this community are weakly interconnected._