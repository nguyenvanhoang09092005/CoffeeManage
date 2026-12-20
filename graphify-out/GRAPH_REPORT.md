# Graph Report - CoffeeManage  (2026-12-20)

## Corpus Check
- 295 files · ~331,581 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: .example 3, (none) 3, .toml 2)

## Summary
- 2986 nodes · 6735 edges · 156 communities (131 shown, 25 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 95 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `19823bae`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- routes/admin-users.ts
- steps
- email-provider.ts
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
- Alert
- report-metrics.test.ts
- api/src/config/env.ts
- services/payroll.ts
- security-headers.ts
- Card
- AdminUsersClient
- registerPayrollRoutes
- vietqr.ts
- schedule-rules.ts
- OperationsClient
- App.tsx
- scheduling/types.ts
- environment
- CashierPage.tsx
- attendance/types.ts
- createSupabaseAttendanceClient
- AttendanceClient
- react
- kong.yml
- createAuthClientFor
- createFallbackAttendanceClient
- ref_supabase_supabase_js
- web/package.json
- ManagerSchedulePage.tsx
- SchedulingClient
- reports-dashboard-edge-cases.test.tsx
- ReportsDashboardPage.tsx
- createIndexedDbOfflineStore
- rest
- create-first-admin.mjs
- createAuthClientFor
- makeAuthClient
- StaffAttendancePage.tsx
- environment
- run-realtime-calibration.mjs
- scheduling/types.ts
- createFallbackReportsClient
- InventoryClient
- scheduling-context.tsx
- order-kds-e2e.test.tsx
- app.ts
- services/reports.ts
- AdminUserDomainError
- routes/reports.ts
- rules
- realtime
- reports/types.ts
- db
- ref_node_path
- user-permission-matrix.ts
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
- AdminUsersPage.tsx
- caddy
- supabase-inventory-client.ts
- backup
- InventoryPage.tsx
- privacy/types.ts
- RealtimeManager
- interval
- environment
- run-live-e2e.mjs
- storage
- dependencies
- environment
- main.tsx
- InventoryPage.test.tsx
- kong
- attendance-calc.ts
- useAuth
- with
- PayrollClient
- environment
- deploy.yml
- env
- volumes
- grafana
- netdata
- environment
- admin-users-network.mjs
- AdminPayrollPage.tsx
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
- check-bundle.mjs
- restore.sh
- deploy.sh
- migrate.sh
- order-load.js
- entrypoint.sh
- admin-settings.ts
- auth/types.ts
- cloudinary-url.ts
- app-settings.ts
- services/admin-branches.ts
- AuthContextValue
- scripts
- admin-users.test.ts
- createFallbackPayrollClient
- AuthClient
- ReportApiError
- report-metrics.ts
- route-prefetch.ts
- vite.config.ts
- security.yml
- semgrep
- auth/types.ts
- env
- on
- createFallbackOperationsClient
- steps
- createFallbackAdminUsersClient
- createMemoryOfflineStore
- lazyWithPreload
- trivy
- zap-baseline

## God Nodes (most connected - your core abstractions)
1. `vitest` - 76 edges
2. `Button()` - 67 edges
3. `Card()` - 66 edges
4. `CardContent()` - 66 edges
5. `CardHeader()` - 64 edges
6. `react` - 62 edges
7. `CardTitle()` - 60 edges
8. `AuthActor` - 51 edges
9. `Input()` - 44 edges
10. `Alert()` - 43 edges

## Surprising Connections (you probably didn't know these)
- `login()` --calls--> `generateTotp()`  [EXTRACTED]
  tests/e2e-live/admin-users-network.mjs → scripts/lib/totp.mjs
- `main()` --calls--> `loadLiveEnvFiles()`  [EXTRACTED]
  tests/perf/run-realtime-calibration.mjs → scripts/lib/live-env.mjs
- `main()` --calls--> `loadLiveEnvFiles()`  [EXTRACTED]
  tests/perf/run-stepped-load.mjs → scripts/lib/live-env.mjs
- `SchedulingProviderProps` --references--> `SchedulingClient`  [EXTRACTED]
  apps/web/src/features/scheduling/scheduling-context.tsx → apps/web/src/features/scheduling/types.ts
- `SchedulingContextValue` --references--> `SchedulingClient`  [EXTRACTED]
  apps/web/src/features/scheduling/scheduling-context.tsx → apps/web/src/features/scheduling/types.ts

## Import Cycles
- None detected.

## Communities (156 total, 25 thin omitted)

### Community 0 - "routes/admin-users.ts"
Cohesion: 0.11
Nodes (13): extractBearerToken(), registerAdminUserRoutes(), clearAuthFailures(), denyAuth(), getLockoutKey(), isLockedOut(), pruneFailureTracker(), recordAuthFailure() (+5 more)

### Community 1 - "steps"
Cohesion: 0.05
Nodes (43): concurrency, cancel-in-progress, group, DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER (+35 more)

### Community 2 - "email-provider.ts"
Cohesion: 0.16
Nodes (9): ExtendedAdminUsersDeps, buildInviteEmailContent(), createEmailProvider(), EmailProvider, EmailSendResult, InviteEmailPayload, MockFileEmailProvider, SmtpConfig (+1 more)

### Community 3 - "services/admin-users.ts"
Cohesion: 0.06
Nodes (40): AccountStatus, AdminUserDetail, AdminUserListItem, ApprovalStatus, AuditHistoryEntry, BulkImportResult, BulkImportRowInput, ContractInput (+32 more)

### Community 4 - "verify-reports-colors.mjs"
Cohesion: 0.12
Nodes (24): blendAlpha(), checkMode(), contrastRatio(), css, CSS_PATH, CVD_MATRICES, dark, darkFails (+16 more)

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (28): compilerOptions, lib, module, moduleResolution, outDir, rootDir, types, extends (+20 more)

### Community 6 - "check-secrets.mjs"
Cohesion: 0.09
Nodes (26): dependencies, @fastify/cors@^11.0.1, @fastify/helmet@^13.0.1, @fastify/rate-limit@^10.2.2, @supabase/supabase-js@^2.49.4, zod@^4.6.7, devDependencies, tsx@^4.19.3 (+18 more)

### Community 7 - "scripts"
Cohesion: 0.05
Nodes (45): description, devDependencies, eslint@^9.25.0, @eslint/js@^9.25.0, eslint-plugin-react-hooks@^5.2.0, globals@^16.0.0, pg@^8.23.1, typescript@^5.8.3 (+37 more)

### Community 8 - "createSupabaseOperationsClient"
Cohesion: 0.13
Nodes (8): createSupabaseOperationsClient(), loadOrderWithItems(), mapCashShift(), mapCategory(), mapInvoice(), mapMenuItem(), mapOrder(), mapPayment()

### Community 9 - "main.tsx"
Cohesion: 0.11
Nodes (17): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+9 more)

### Community 10 - "main.tsx"
Cohesion: 0.09
Nodes (4): AdminUsersApiError, createApiAdminUsersClient(), getToken(), request()

### Community 11 - "auth-context.tsx"
Cohesion: 0.18
Nodes (16): AuthContext, AuthProvider(), INITIAL_STATE, AuthHarness(), createStubAuthClient(), ChangePasswordSchema, GENERIC_LOGIN_ERROR, GENERIC_MFA_ERROR (+8 more)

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

### Community 23 - "Alert"
Cohesion: 0.12
Nodes (29): runImport(), EmployeeDetailPanel(), handleDeleteConfirm(), handleLifecycleConfirm(), handleResetPassword(), handleSaveProfile(), runQuickAction(), AlertDescription() (+21 more)

### Community 24 - "report-metrics.test.ts"
Cohesion: 0.19
Nodes (16): addDaysIso(), computeComparisonRange(), computeDashboardMetrics(), computeDatePresetRange(), diffDaysInclusive(), extractInventoryAlerts(), fetchInventoryAlertsCached(), formatShortDateVN() (+8 more)

### Community 25 - "api/src/config/env.ts"
Cohesion: 0.07
Nodes (35): buildApp(), LOG_REDACT_PATHS, baseConfig, ApiEnv, AppEnvSchema, isValidOrigin(), isValidTrustedProxyEntry(), parseApiEnv() (+27 more)

### Community 26 - "services/payroll.ts"
Cohesion: 0.05
Nodes (63): AddAdvanceInput, AddDeductionInput, AdvanceRow, AttendanceDayRow, BranchRow, BranchWageSummary, AmountLineInput, AttendanceCalcInput (+55 more)

### Community 27 - "security-headers.ts"
Cohesion: 0.52
Nodes (5): buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin()

### Community 28 - "Card"
Cohesion: 0.14
Nodes (26): getHomePathForRole(), BulkImportPanel(), handleFile(), parseSimpleCsv(), ActionRequiredListProps, Props, State, ActionListSkeleton() (+18 more)

### Community 30 - "registerPayrollRoutes"
Cohesion: 0.11
Nodes (20): AddAdvanceBodySchema, AddDeductionBodySchema, BranchFilterQuerySchema, CreateContractBodySchema, CreatePeriodBodySchema, extractBearerToken(), IdParamsSchema, IsoDateSchema (+12 more)

### Community 31 - "vietqr.ts"
Cohesion: 0.17
Nodes (14): buildVietQrPayload(), crc16Ccitt(), generateQrMatrix(), drawFinder(), setModule(), GF_EXP, GF_LOG, gfMul() (+6 more)

### Community 32 - "schedule-rules.ts"
Cohesion: 0.15
Nodes (16): ApprovedLeaveInput, dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), legalSeverity(), ParsedShift, round2(), ScheduleShiftInput (+8 more)

### Community 35 - "App.tsx"
Cohesion: 0.15
Nodes (32): App(), AppShellRouter(), AuthenticatedShell, RoleHomeRedirect(), RouteLoadingFallback(), unauthClient, AttendanceProvider(), AccountPage (+24 more)

### Community 36 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (8): createSupabaseSchedulingClient(), mapAvailability(), mapLeave(), mapShift(), mapSwap(), mapTemplate(), throwIfError(), trimHm()

### Community 37 - "environment"
Cohesion: 0.08
Nodes (24): environment, API_EXTERNAL_URL, GOTRUE_API_HOST, GOTRUE_API_PORT, GOTRUE_DB_DATABASE_URL, GOTRUE_DB_DRIVER, GOTRUE_DISABLE_SIGNUP, GOTRUE_JWT_ADMIN_ROLES (+16 more)

### Community 38 - "CashierPage.tsx"
Cohesion: 0.10
Nodes (32): POS_TABS, PosNavTabs(), QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView(), buildCloudinaryMenuUrl(), CASH_SHIFT_STATUS_LABELS, formatShortTime() (+24 more)

### Community 39 - "attendance/types.ts"
Cohesion: 0.12
Nodes (25): PunchKind, managerProfile, staffProfile, AlertKind, AlertStatus, ALLOWED_SELFIE_MIMES, AttendanceAlertRecord, AttendanceCorrectionRecord (+17 more)

### Community 40 - "createSupabaseAttendanceClient"
Cohesion: 0.11
Nodes (7): createSupabaseAttendanceClient(), extensionFromMime(), mapAlert(), mapCorrection(), mapDay(), mapDevice(), mapPunch()

### Community 41 - "AttendanceClient"
Cohesion: 0.12
Nodes (4): AttendanceContext, AttendanceContextValue, AttendanceProviderProps, AttendanceClient

### Community 42 - "react"
Cohesion: 0.15
Nodes (19): TargetsDialog(), BadgeProps, badgeVariants, Button(), ButtonProps, buttonVariants, ConfirmDeleteDialog(), ConfirmDeleteDialogProps (+11 more)

### Community 43 - "kong.yml"
Cohesion: 0.09
Nodes (22): acls, consumer, group, allow, hide_credentials, hide_groups_header, consumers, keyauth_credentials (+14 more)

### Community 46 - "ref_supabase_supabase_js"
Cohesion: 0.29
Nodes (10): main(), record(), results, decodeJwtMeta(), __dirname, extractProjectRefFromUrl(), __filename, maskSecret() (+2 more)

### Community 47 - "web/package.json"
Cohesion: 0.12
Nodes (20): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, terser@^5.51.4, @testing-library/jest-dom@^6.6.3, @testing-library/react@^16.3.0, @types/react@^19.1.2 (+12 more)

### Community 48 - "ManagerSchedulePage.tsx"
Cohesion: 0.11
Nodes (21): addDaysToDateKey(), buildVietnamIso(), formatVietnamHm(), getMondayDateKey(), toVietnamDateKey(), useScheduling(), makeStubClient(), buildShiftIsoPair() (+13 more)

### Community 50 - "reports-dashboard-edge-cases.test.tsx"
Cohesion: 0.11
Nodes (28): DeltaBadge(), KpiCardsGrid, KpiCardsGridProps, MiniSparkline(), PeakHoursChartProps, RevenueTrendChartProps, BASE_METRICS, TargetsDialogProps (+20 more)

### Community 51 - "ReportsDashboardPage.tsx"
Cohesion: 0.15
Nodes (22): StatusBanner, WidgetErrorBoundary, StatusBannerSkeleton(), useInventory(), formatTimeVN(), isValidIsoDate(), isValidUuid(), loadReportTargets() (+14 more)

### Community 52 - "createIndexedDbOfflineStore"
Cohesion: 0.40
Nodes (4): createIndexedDbOfflineStore(), withStore(), idbRequest(), openOfflineDb()

### Community 53 - "rest"
Cohesion: 0.11
Nodes (19): deploy, deploy, deploy, deploy, resources, deploy, cpus, memory (+11 more)

### Community 54 - "create-first-admin.mjs"
Cohesion: 0.20
Nodes (18): assertNoCliArguments(), createFirstAdmin(), DEFAULT_ADMIN_NAME, DEFAULT_BRANCH_NAME, ensureDefaultBranch(), main(), promptHidden(), promptLine() (+10 more)

### Community 57 - "StaffAttendancePage.tsx"
Cohesion: 0.17
Nodes (18): useAttendance(), generateRandomDeviceId(), getDefaultDeviceLabel(), getOrCreateLocalDeviceId(), combineVnDateAndTimeToIso(), formatMinutesToHours(), formatVnDateTime(), formatVnTime() (+10 more)

### Community 58 - "environment"
Cohesion: 0.09
Nodes (22): environment, ALLOWED_ORIGINS, API_JWT_SECRET, APP_ENV, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME, DB_AFTER_CONNECT_QUERY (+14 more)

### Community 59 - "run-realtime-calibration.mjs"
Cohesion: 0.24
Nodes (16): claimLoadWindow(), cleanup(), correctedDeliveryLag(), createFixture(), main(), measureClockSkew(), median(), openSubscribers() (+8 more)

### Community 60 - "scheduling/types.ts"
Cohesion: 0.10
Nodes (28): SchedulingContext, SchedulingContextValue, SchedulingProvider(), SchedulingProviderProps, COWORKERS, MANAGER_PROFILE, STAFF_PROFILE, availabilityFormSchema (+20 more)

### Community 61 - "createFallbackReportsClient"
Cohesion: 0.33
Nodes (3): createFallbackReportsClient(), empty(), ReportsProvider()

### Community 62 - "InventoryClient"
Cohesion: 0.14
Nodes (6): createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProvider(), InventoryProviderProps, InventoryClient

### Community 64 - "order-kds-e2e.test.tsx"
Cohesion: 0.15
Nodes (18): ReceiptPrintViewProps, createAuth(), renderWithProviders(), CachedBranchMenu, QueuedOrderEntry, QueuedOrderItem, OperationsProvider(), createAuthClientFor() (+10 more)

### Community 65 - "app.ts"
Cohesion: 0.09
Nodes (20): fastify@^5.3.2, BuildAppOptions, LogDestinationStream, AdminBranchRouteDeps, BranchIdParamsSchema, CreateBranchBodySchema, extractBearerToken(), registerAdminBranchRoutes() (+12 more)

### Community 66 - "services/reports.ts"
Cohesion: 0.08
Nodes (27): createFixture(), makeActors(), SAMPLE_DASHBOARD, TEST_ENV, AttendanceSummaryRow, CacheEntry, CogsMarginRow, createSupabaseReportService() (+19 more)

### Community 67 - "AdminUserDomainError"
Cohesion: 0.28
Nodes (6): AdminUserDomainError, attachExtendedAdminUserMethods(), enforceManagerCreateQuota(), sendInviteForUser(), writeAudit(), assertManagerTargetStaffInBranch()

### Community 68 - "routes/reports.ts"
Cohesion: 0.10
Nodes (26): extractBearerToken(), IsoDateSchema, parseDateRange(), registerReportRoutes(), denyAuth(), resolveScopedBranch(), verifyManagerOrAdmin(), ReportExportQuerySchema (+18 more)

### Community 69 - "rules"
Cohesion: 0.11
Nodes (17): channels, email, telegram, enabled, recipient_env, smtp_host_env, rules, channels (+9 more)

### Community 70 - "realtime"
Cohesion: 0.08
Nodes (23): driver, driver, internal, networks, edge_net, internal_net, cap_drop, container_name (+15 more)

### Community 71 - "reports/types.ts"
Cohesion: 0.11
Nodes (19): isValidDashboardPayload(), mapStatusToErrorKind(), ReportsContext, AttendanceSummaryRow, BranchOption, CogsMarginRow, ExportReportParams, InventoryVarianceRow (+11 more)

### Community 72 - "db"
Cohesion: 0.12
Nodes (16): command, container_name, environment, image, networks, restart, security_opt, user (+8 more)

### Community 73 - "ref_node_path"
Cohesion: 0.08
Nodes (16): loadApiDotEnv(), LoadDotEnvResult, parseDotEnvContent(), ROOT, db, ids, orders, output (+8 more)

### Community 74 - "user-permission-matrix.ts"
Cohesion: 0.17
Nodes (14): AppRole, ADMIN_MAX_BULK_IMPORT_ROWS, assertActionAllowed(), assertCreateUserPayloadInScope(), assertUpdateUserPayloadInScope(), getBulkImportLimit(), MANAGER_CREATE_ALLOWED_FIELDS, MANAGER_MAX_BULK_IMPORT_ROWS (+6 more)

### Community 75 - "run-stepped-load.mjs"
Cohesion: 0.17
Nodes (17): API_PORT, cleanupTestFixtures(), COOLDOWN_MS, diffStatements(), IMMUTABLE_TRIGGERS, main(), openRealtimeSubscribers(), percentile() (+9 more)

### Community 76 - "with"
Cohesion: 0.18
Nodes (11): with, cache, exit-code, fail_action, ignore-unfixed, node-version, scan-ref, scan-type (+3 more)

### Community 77 - "supabase-operations-client.ts"
Cohesion: 0.15
Nodes (18): mapOrderItem(), SignedCloudinaryResponse, CashShiftStatus, CreateMenuCategoryInput, CreateMenuItemInput, InvoiceStatus, OrderItemRecord, OrderShortageSummary (+10 more)

### Community 78 - "run-db-tests.mjs"
Cohesion: 0.05
Nodes (59): buildPublicRlsAuditSql(), createRunner(), evaluateRlsAuditRows(), isCommandAvailable(), isDockerContainerRunning(), main(), parsePgBool(), parseRlsAuditOutput() (+51 more)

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
Cohesion: 0.13
Nodes (17): extractBearerToken(), MediaRouteDeps, registerMediaRoutes(), denyAuth(), requireManagerUp(), SignUploadBodySchema, buildMenuUploadFolder(), CloudinaryConfig (+9 more)

### Community 84 - "operations-context.tsx"
Cohesion: 0.19
Nodes (7): AppProps, AppShellRouterProps, InvoiceProvider, OfflineStore, OperationsContext, OperationsContextValue, OperationsProviderProps

### Community 85 - "AdminUsersPage.tsx"
Cohesion: 0.14
Nodes (18): AUDIT_ACTION_LABELS, CONTRACT_TYPE_LABELS, EmployeeDetailPanelProps, ROLE_OPTIONS, STATUS_LABELS, Alert(), AlertProps, alertVariants (+10 more)

### Community 86 - "caddy"
Cohesion: 0.12
Nodes (16): cap_add, cap_drop, container_name, environment, image, networks, ports, read_only (+8 more)

### Community 87 - "supabase-inventory-client.ts"
Cohesion: 0.07
Nodes (44): ADMIN_VARIANCE_THRESHOLD_VND, calculateWeightedAvgCostVnd(), computeStockAlerts(), ExpiringBatchAlert, LowStockAlert, StockAlertsResult, StocktakePreview, StocktakePreviewLine (+36 more)

### Community 88 - "backup"
Cohesion: 0.15
Nodes (14): build, build, cap_drop, container_name, networks, read_only, restart, security_opt (+6 more)

### Community 89 - "InventoryPage.tsx"
Cohesion: 0.18
Nodes (12): evaluateStocktakePreview(), formatVnd(), getTodayVietnamIso(), validateReceiveLine(), validateWasteInput(), EMPTY_SNAPSHOT, InventoryPage(), handleReceiveSubmit() (+4 more)

### Community 90 - "privacy/types.ts"
Cohesion: 0.07
Nodes (18): createFallbackPrivacyClient(), PrivacyContext, PrivacyProvider(), PrivacyProviderProps, createSupabasePrivacyClient(), mapConsent(), mapDataRequest(), mapRetentionRun() (+10 more)

### Community 91 - "RealtimeManager"
Cohesion: 0.07
Nodes (36): ADM, BRANCH_KEY_MAP, domainRefreshTables(), FAST, FORBIDDEN_REALTIME_TABLES, getDebounceMsForTable(), getQueryKeysForTable(), OPS (+28 more)

### Community 92 - "interval"
Cohesion: 0.49
Nodes (14): healthcheck, healthcheck, healthcheck, healthcheck, healthcheck, interval, retries, start_period (+6 more)

### Community 93 - "environment"
Cohesion: 0.15
Nodes (13): environment, AGE_RECIPIENT, BACKUP_SCHEDULE, OFFSITE_REMOTE, PGDATABASE, PGHOST, PGPASSWORD, PGPORT (+5 more)

### Community 94 - "run-live-e2e.mjs"
Cohesion: 0.14
Nodes (30): cleanupE2eData(), IMMUTABLE_TRIGGERS, maskEmail(), createAdminClient(), createAnonClient(), provisionE2eFixtures(), randomPassword(), loadLiveEnvFiles() (+22 more)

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
Cohesion: 0.05
Nodes (27): PwaRegistration(), PwaUpdateBanner(), PwaUpdateBannerProps, createApiPayrollClient(), call(), token(), coalesced, getWriteScope() (+19 more)

### Community 99 - "InventoryPage.test.tsx"
Cohesion: 0.29
Nodes (5): ADMIN_PROFILE, createAuthClient(), MANAGER_PROFILE, renderPage(), STAFF_PROFILE

### Community 100 - "kong"
Cohesion: 0.11
Nodes (18): condition, auth, realtime, storage, cap_drop, container_name, depends_on, image (+10 more)

### Community 101 - "attendance-calc.ts"
Cohesion: 0.33
Nodes (8): AttendanceCalculationOptions, AttendanceDayCalculation, AttendanceDayStatus, AttendancePunchInput, calculateAttendanceDay(), calculateNightMinutes(), ScheduledShiftWindow, toEpochMs()

### Community 102 - "useAuth"
Cohesion: 0.15
Nodes (20): useAuth(), getRoleLabel(), BackgroundSyncIndicator(), SyncEvent, AppShell(), prefetchOnIntent(), AppShellProps, requestRoutePrefetch() (+12 more)

### Community 103 - "with"
Cohesion: 0.20
Nodes (10): with, cache, exit-code, ignore-unfixed, image-ref, name, node-version, path (+2 more)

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
Cohesion: 0.12
Nodes (13): playwright-core@^1.66.1, playwright-core, apiResponses, credentials, db, failures, lock(), pageErrors (+5 more)

### Community 113 - "AdminPayrollPage.tsx"
Cohesion: 0.16
Nodes (19): useOptionalAdminUsers(), PayrollContext, usePayroll(), formatMinutes(), formatVnd(), STATUS_LABEL, PERIOD, SLIP (+11 more)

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
Cohesion: 0.09
Nodes (27): AppRole, AdminUserDetail, AdminUserItem, AdminUsersContext, ApprovalStatus, AppSettingsSnapshot, AuditHistoryEntry, AuditLogQuery (+19 more)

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

### Community 124 - "check-bundle.mjs"
Cohesion: 0.19
Nodes (14): ASSETS_DIR, collectRouteOwnAssets(), collectStaticGraph(), computeRouteBudgets(), DIST_DIR, evaluateBundleReport(), FORBIDDEN_PATTERNS, INDEX_HTML (+6 more)

### Community 130 - "admin-settings.ts"
Cohesion: 0.15
Nodes (11): AdminSettingsRouteDeps, AuditQuerySchema, CheckPasswordBodySchema, csvCell(), extractBearerToken(), registerAdminSettingsRoutes(), requireAdminAal2(), requireAuthenticated() (+3 more)

### Community 131 - "auth/types.ts"
Cohesion: 0.13
Nodes (7): createAuthClientFromSupabase(), createSharedSupabaseClient(), createSupabaseAuthClient(), isAppRole(), isAssuranceLevel(), AuthStateChangeCallback, MfaState

### Community 132 - "cloudinary-url.ts"
Cohesion: 0.14
Nodes (11): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), IssueInvoiceInput, IssueInvoiceItem (+3 more)

### Community 133 - "app-settings.ts"
Cohesion: 0.18
Nodes (9): AuditLogQuery, AuditLogRow, createSupabaseAppSettingsService(), loadMap(), resolveDefaultPasswordFromMap(), DEFAULTS, parseBool(), parseIntSetting() (+1 more)

### Community 135 - "AuthContextValue"
Cohesion: 0.24
Nodes (4): AuthContextValue, ActionResult, AuthState, TotpEnrollmentResult

### Community 136 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, preview, test, typecheck

### Community 137 - "admin-users.test.ts"
Cohesion: 0.18
Nodes (10): baseConfig, buildTokens(), createStubAdminService(), createStubAuthVerifier(), recentAuthTs(), setupApp(), staleAuthTs(), AuditRecordInput (+2 more)

### Community 140 - "ReportApiError"
Cohesion: 0.45
Nodes (6): createApiReportsClient(), buildQuery(), getAccessToken(), safeFetch(), throwHttpError(), ReportApiError

### Community 141 - "report-metrics.ts"
Cohesion: 0.10
Nodes (24): LEVEL_STYLES, StatusBannerProps, AUTH_SIGNED_OUT_EVENT, CacheEntry, ClassifiedReportError, classifyReportError(), CompareMode, ComparisonRangeResult (+16 more)

### Community 142 - "route-prefetch.ts"
Cohesion: 0.39
Nodes (5): attachRoutePrefetchListener(), createRoutePrefetcher(), normalizeRoutePath(), ROUTE_INTENT_EVENT, RouteLoader

### Community 143 - "vite.config.ts"
Cohesion: 0.17
Nodes (9): @tailwindcss/vite@^4.3.5, vite@^6.3.3, vite-plugin-pwa@^1.3.0, @vitejs/plugin-react@^4.4.1, CONFIG_DIR, @tailwindcss/vite, vite, vite-plugin-pwa (+1 more)

### Community 144 - "security.yml"
Cohesion: 0.22
Nodes (8): concurrency, cancel-in-progress, group, jobs, name, permissions, contents, security-events

### Community 145 - "semgrep"
Cohesion: 0.33
Nodes (6): image, semgrep, container, name, runs-on, timeout-minutes

### Community 146 - "auth/types.ts"
Cohesion: 0.13
Nodes (11): AssuranceLevel, AuthProfile, AuthSessionSummary, AuthStatus, sampleBranches, sampleDetail, SAMPLE_DATA, createFakeAuthClient() (+3 more)

### Community 147 - "env"
Cohesion: 0.33
Nodes (6): ALLOWED_ORIGINS, API_HOST, API_PORT, APP_ENV, TRUST_PROXY, env

### Community 148 - "on"
Cohesion: 0.33
Nodes (6): on, pull_request, push, workflow_dispatch, branches, branches

### Community 150 - "steps"
Cohesion: 0.53
Nodes (6): steps, name, run, uses, steps, steps

### Community 154 - "trivy"
Cohesion: 0.50
Nodes (4): trivy, name, runs-on, timeout-minutes

### Community 155 - "zap-baseline"
Cohesion: 0.50
Nodes (4): zap-baseline, name, runs-on, timeout-minutes

## Knowledge Gaps
- **25 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `api/src/config/env.ts` to `services/admin-users.ts`, `auth/types.ts`, `cloudinary-url.ts`, `scripts`, `admin-users.test.ts`, `auth-context.tsx`, `route-prefetch.ts`, `vite.config.ts`, `auth/types.ts`, `Alert`, `report-metrics.test.ts`, `services/payroll.ts`, `security-headers.ts`, `schedule-rules.ts`, `App.tsx`, `attendance/types.ts`, `react`, `web/package.json`, `reports-dashboard-edge-cases.test.tsx`, `create-first-admin.mjs`, `run-realtime-calibration.mjs`, `scheduling/types.ts`, `order-kds-e2e.test.tsx`, `app.ts`, `services/reports.ts`, `routes/reports.ts`, `ref_node_path`, `user-permission-matrix.ts`, `supabase-operations-client.ts`, `run-db-tests.mjs`, `media.ts`, `supabase-inventory-client.ts`, `privacy/types.ts`, `RealtimeManager`, `main.tsx`, `InventoryPage.test.tsx`, `attendance-calc.ts`, `AdminPayrollPage.tsx`, `check-bundle.mjs`?**
  _High betweenness centrality (0.170) - this node is a cross-community bridge._
- **Should `routes/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10756302521008404 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `auth-context.tsx`, `report-metrics.ts`, `Alert`, `Card`, `App.tsx`, `CashierPage.tsx`, `AttendanceClient`, `web/package.json`, `ManagerSchedulePage.tsx`, `reports-dashboard-edge-cases.test.tsx`, `ReportsDashboardPage.tsx`, `StaffAttendancePage.tsx`, `scheduling/types.ts`, `InventoryClient`, `reports/types.ts`, `operations-context.tsx`, `AdminUsersPage.tsx`, `InventoryPage.tsx`, `privacy/types.ts`, `dependencies`, `main.tsx`, `useAuth`, `AdminPayrollPage.tsx`, `api-admin-users-client.ts`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.049682875264270614 - nodes in this community are weakly interconnected._
- **Why does `ManagerSchedulePage()` connect `ManagerSchedulePage.tsx` to `schedule-rules.ts`, `useAuth`, `CashierPage.tsx`, `react`, `Card`, `AdminUsersPage.tsx`, `Alert`, `StaffAttendancePage.tsx`, `scheduling/types.ts`?**
  _High betweenness centrality (0.020) - this node is a cross-community bridge._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06285714285714286 - nodes in this community are weakly interconnected._
- **Should `verify-reports-colors.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.11692307692307692 - nodes in this community are weakly interconnected._