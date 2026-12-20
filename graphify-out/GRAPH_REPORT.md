# Graph Report - CoffeeManage  (2026-12-20)

## Corpus Check
- 256 files · ~286,092 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: .example 3, (none) 3, .toml 2)

## Summary
- 2821 nodes · 6334 edges · 154 communities (128 shown, 26 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 94 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `a5691520`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- routes/admin-users.ts
- steps
- devDependencies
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
- report-metrics.ts
- api/src/config/env.ts
- createSupabasePayrollService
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
- media.ts
- attendance/types.ts
- createSupabaseAttendanceClient
- AttendanceClient
- Button
- kong.yml
- createAuthClientFor
- createFallbackAttendanceClient
- Card
- dependencies
- ManagerSchedulePage.tsx
- SchedulingClient
- run-live-e2e.mjs
- cashier-menu.test.tsx
- offline-store.ts
- rest
- create-first-admin.mjs
- createAuthClientFor
- makeAuthClient
- StaffAttendancePage.tsx
- environment
- Alert
- scheduling/types.ts
- reports-dashboard-edge-cases.test.tsx
- InventoryClient
- scheduling-context.tsx
- Button
- AuthVerifier
- services/reports.ts
- AdminPayrollPage.tsx
- report-export.ts
- rules
- environment
- reports/types.ts
- db
- ref_node_path
- check-secrets.mjs
- createFallbackPrivacyClient
- with
- supabase-operations-client.ts
- reports-context.tsx
- api
- makeAuthClient
- routes/admin-users.ts
- auth
- InventoryPage.tsx
- order-kds-e2e.test.tsx
- run-db-tests.mjs
- caddy
- supabase-inventory-client.ts
- backup
- ReportsDashboardPage.tsx
- cloudinary-url.ts
- RealtimeManager
- interval
- environment
- test-backup-restore.mjs
- db
- services/payroll.ts
- environment
- payroll-calculator.ts
- check-bundle.mjs
- kong
- attendance-calc.ts
- scripts
- with
- test-inventory-concurrency.mjs
- environment
- deploy.yml
- env
- volumes
- grafana
- netdata
- admin-users.test.ts
- user-permission-matrix.ts
- main.tsx
- resources
- healthcheck
- uptime-kuma
- image_tag
- steps
- AdminUsersPage.tsx
- backup.sh
- environment
- build-and-scan
- deploy
- createFallbackAdminUsersClient
- restore.sh
- deploy.sh
- migrate.sh
- order-load.js
- entrypoint.sh
- admin-settings.ts
- auth/types.ts
- AppShell.tsx
- app-settings.ts
- email-provider.ts
- AuthContextValue
- AdminUserDomainError
- createSupabasePrivacyClient
- verifyAccess
- vite.config.ts
- createApiPayrollClient
- PrivacyPage.tsx
- live-env.mjs
- routes/payroll.test.ts
- PrivacyClient
- PayrollClient
- AuthClient
- resources
- web/package.json
- createFallbackOperationsClient
- volumes
- device-id.ts
- createFallbackPayrollClient
- services/payroll.test.ts

## God Nodes (most connected - your core abstractions)
1. `Card()` - 66 edges
2. `CardContent()` - 66 edges
3. `CardHeader()` - 64 edges
4. `Button()` - 63 edges
5. `vitest` - 63 edges
6. `CardTitle()` - 60 edges
7. `react` - 57 edges
8. `AuthActor` - 49 edges
9. `Input()` - 44 edges
10. `Alert()` - 43 edges

## Surprising Connections (you probably didn't know these)
- `main()` --calls--> `cleanupE2eData()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/cleanup-e2e.mjs
- `main()` --calls--> `cleanupE2eData()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/cleanup-e2e.mjs
- `loginWeb()` --calls--> `generateTotp()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/lib/totp.mjs
- `signInApiClient()` --calls--> `createAnonClient()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/lib/e2e-fixtures.mjs
- `signInApiClient()` --calls--> `generateTotp()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/lib/totp.mjs

## Import Cycles
- None detected.

## Communities (154 total, 26 thin omitted)

### Community 1 - "steps"
Cohesion: 0.06
Nodes (38): DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, REQUIRE_DB_TESTS, SKIP_GITLEAKS, name (+30 more)

### Community 2 - "devDependencies"
Cohesion: 0.15
Nodes (12): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, @testing-library/jest-dom@^6.6.3, @testing-library/react@^16.3.0, @types/react-dom@^19.1.2, jsdom (+4 more)

### Community 3 - "services/admin-users.ts"
Cohesion: 0.06
Nodes (41): AccountStatus, AdminUserDetail, AdminUserListItem, AppRole, ApprovalStatus, AuditHistoryEntry, BulkImportResult, BulkImportRowInput (+33 more)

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
Nodes (46): description, devDependencies, eslint@^9.25.0, @eslint/js@^9.25.0, eslint-plugin-react-hooks@^5.2.0, globals@^16.0.0, pg@^8.23.1, playwright-core@^1.66.1 (+38 more)

### Community 8 - "createSupabaseOperationsClient"
Cohesion: 0.12
Nodes (9): createSupabaseOperationsClient(), loadOrderWithItems(), mapCashShift(), mapCategory(), mapInvoice(), mapMenuItem(), mapOrder(), mapOrderItem() (+1 more)

### Community 9 - "main.tsx"
Cohesion: 0.11
Nodes (17): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+9 more)

### Community 10 - "main.tsx"
Cohesion: 0.09
Nodes (4): AdminUsersApiError, createApiAdminUsersClient(), getToken(), request()

### Community 11 - "auth-context.tsx"
Cohesion: 0.19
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
Nodes (21): runImport(), EmployeeDetailPanel(), handleLifecycleConfirm(), handleResetPassword(), handleSaveProfile(), runQuickAction(), translateAdminUserError(), handleExport() (+13 more)

### Community 24 - "report-metrics.ts"
Cohesion: 0.10
Nodes (32): InventorySnapshot, addDaysIso(), AUTH_SIGNED_OUT_EVENT, CacheEntry, classifyReportError(), clearInventoryAlertCache(), ComparisonRangeResult, computeComparisonRange() (+24 more)

### Community 25 - "api/src/config/env.ts"
Cohesion: 0.07
Nodes (31): buildApp(), LOG_REDACT_PATHS, baseConfig, ApiEnv, AppEnvSchema, isValidOrigin(), isValidTrustedProxyEntry(), parseApiEnv() (+23 more)

### Community 26 - "createSupabasePayrollService"
Cohesion: 0.23
Nodes (10): createSupabasePayrollService(), hydratePayslips(), loadBranchMap(), loadLegalParamsForDate(), loadPeriodOrThrow(), loadProfileMap(), mapPeriodSummary(), writeAudit() (+2 more)

### Community 27 - "security-headers.ts"
Cohesion: 0.52
Nodes (5): buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin()

### Community 28 - "Card"
Cohesion: 0.20
Nodes (18): DeltaBadge(), KpiCardsGrid, KpiCardsGridProps, MiniSparkline(), BASE_METRICS, TargetsDialogProps, TopItemsRankingChartProps, computeDashboardMetrics() (+10 more)

### Community 30 - "registerPayrollRoutes"
Cohesion: 0.11
Nodes (22): AddAdvanceBodySchema, AddDeductionBodySchema, BranchFilterQuerySchema, CreateContractBodySchema, CreatePeriodBodySchema, extractBearerToken(), IdParamsSchema, IsoDateSchema (+14 more)

### Community 31 - "vietqr.ts"
Cohesion: 0.17
Nodes (14): buildVietQrPayload(), crc16Ccitt(), generateQrMatrix(), drawFinder(), setModule(), GF_EXP, GF_LOG, gfMul() (+6 more)

### Community 32 - "schedule-rules.ts"
Cohesion: 0.15
Nodes (16): ApprovedLeaveInput, dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), legalSeverity(), ParsedShift, round2(), ScheduleShiftInput (+8 more)

### Community 35 - "App.tsx"
Cohesion: 0.11
Nodes (35): AccountPage, AdminAuditPage, AdminBranchesPage, AdminPayrollPage, AdminPrivacyPage, AdminSettingsPage, AdminUsersPage, App() (+27 more)

### Community 36 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (8): createSupabaseSchedulingClient(), mapAvailability(), mapLeave(), mapShift(), mapSwap(), mapTemplate(), throwIfError(), trimHm()

### Community 37 - "environment"
Cohesion: 0.08
Nodes (24): environment, API_EXTERNAL_URL, GOTRUE_API_HOST, GOTRUE_API_PORT, GOTRUE_DB_DATABASE_URL, GOTRUE_DB_DRIVER, GOTRUE_DISABLE_SIGNUP, GOTRUE_JWT_ADMIN_ROLES (+16 more)

### Community 38 - "media.ts"
Cohesion: 0.17
Nodes (16): fastify@^5.3.2, LogDestinationStream, extractBearerToken(), MediaRouteDeps, registerMediaRoutes(), denyAuth(), requireManagerUp(), SignUploadBodySchema (+8 more)

### Community 39 - "attendance/types.ts"
Cohesion: 0.17
Nodes (16): PunchKind, AlertStatus, ALLOWED_SELFIE_MIMES, AttendanceCorrectionValues, AttendanceDayDbStatus, AttendancePunchRecord, CorrectionRequestSchema, CorrectionStatus (+8 more)

### Community 40 - "createSupabaseAttendanceClient"
Cohesion: 0.11
Nodes (7): createSupabaseAttendanceClient(), extensionFromMime(), mapAlert(), mapCorrection(), mapDay(), mapDevice(), mapPunch()

### Community 41 - "AttendanceClient"
Cohesion: 0.11
Nodes (5): AttendanceContext, AttendanceContextValue, AttendanceProviderProps, useAttendance(), AttendanceClient

### Community 42 - "Button"
Cohesion: 0.09
Nodes (32): POS_TABS, PosNavTabs(), QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView(), buildCloudinaryMenuUrl(), CASH_SHIFT_STATUS_LABELS, formatShortTime() (+24 more)

### Community 43 - "kong.yml"
Cohesion: 0.09
Nodes (22): acls, consumer, group, allow, hide_credentials, hide_groups_header, consumers, keyauth_credentials (+14 more)

### Community 46 - "Card"
Cohesion: 0.18
Nodes (24): BulkImportPanel(), handleFile(), parseSimpleCsv(), ActionRequiredListProps, PeakHoursChartProps, RevenueTrendChartProps, Props, State (+16 more)

### Community 47 - "dependencies"
Cohesion: 0.14
Nodes (14): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.511.0, react@^19.1.0, react-dom@^19.1.0, react-router@^7.18.8, tailwind-merge@^3.7.3 (+6 more)

### Community 48 - "ManagerSchedulePage.tsx"
Cohesion: 0.11
Nodes (23): addDaysToDateKey(), buildVietnamIso(), formatVietnamHm(), getMondayDateKey(), toVietnamDateKey(), SchedulingContext, SchedulingContextValue, SchedulingProviderProps (+15 more)

### Community 50 - "run-live-e2e.mjs"
Cohesion: 0.14
Nodes (29): cleanupE2eData(), IMMUTABLE_TRIGGERS, maskEmail(), createAdminClient(), createAnonClient(), provisionE2eFixtures(), randomPassword(), loadLiveEnvFiles() (+21 more)

### Community 51 - "cashier-menu.test.tsx"
Cohesion: 0.14
Nodes (7): AppProps, AppShellRouterProps, InvoiceProvider, OfflineStore, OperationsContextValue, OperationsProviderProps, ReportsClient

### Community 52 - "offline-store.ts"
Cohesion: 0.16
Nodes (7): createIndexedDbOfflineStore(), withStore(), createMemoryOfflineStore(), idbRequest(), openOfflineDb(), QueuedOrderEntry, QueuedOrderItem

### Community 53 - "rest"
Cohesion: 0.11
Nodes (18): PGRST_DB_ANON_ROLE, PGRST_DB_MAX_ROWS, PGRST_DB_POOL, PGRST_DB_POOL_ACQUISITION_TIMEOUT, PGRST_DB_SCHEMAS, PGRST_DB_URI, PGRST_DB_USE_LEGACY_GUCS, PGRST_JWT_SECRET (+10 more)

### Community 54 - "create-first-admin.mjs"
Cohesion: 0.20
Nodes (18): assertNoCliArguments(), createFirstAdmin(), DEFAULT_ADMIN_NAME, DEFAULT_BRANCH_NAME, ensureDefaultBranch(), main(), promptHidden(), promptLine() (+10 more)

### Community 57 - "StaffAttendancePage.tsx"
Cohesion: 0.14
Nodes (20): managerProfile, staffProfile, combineVnDateAndTimeToIso(), formatMinutesToHours(), formatVnDateTime(), formatVnTime(), getTodayVnDateString(), AlertKind (+12 more)

### Community 58 - "environment"
Cohesion: 0.09
Nodes (22): environment, ALLOWED_ORIGINS, APP_ENV, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME, HOST, KONG_ADMIN_ACCESS_LOG (+14 more)

### Community 59 - "Alert"
Cohesion: 0.20
Nodes (12): useAuth(), getHomePathForRole(), getRoleLabel(), Alert(), AlertProps, alertVariants, Label(), useOptionalAdminUsers() (+4 more)

### Community 60 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (26): COWORKERS, MANAGER_PROFILE, STAFF_PROFILE, availabilityFormSchema, AvailabilityRecord, BranchCoworker, CreateTemplateInput, LeaveKind (+18 more)

### Community 61 - "reports-dashboard-edge-cases.test.tsx"
Cohesion: 0.11
Nodes (15): LEVEL_STYLES, StatusBanner, StatusBannerProps, ClassifiedReportError, DEFAULT_REPORT_TARGETS, StoreHealthLevel, ReportErrorKind, ADMIN_PROFILE (+7 more)

### Community 62 - "InventoryClient"
Cohesion: 0.10
Nodes (11): createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProvider(), InventoryProviderProps, InventoryClient, ADMIN_PROFILE, createAuthClient() (+3 more)

### Community 64 - "Button"
Cohesion: 0.25
Nodes (14): TargetsDialog(), Badge(), BadgeProps, badgeVariants, Button(), ButtonProps, buttonVariants, Input() (+6 more)

### Community 65 - "AuthVerifier"
Cohesion: 0.19
Nodes (10): BuildAppOptions, AdminBranchRouteDeps, BranchIdParamsSchema, CreateBranchBodySchema, extractBearerToken(), registerAdminBranchRoutes(), requireAuth(), UpdateBranchBodySchema (+2 more)

### Community 66 - "services/reports.ts"
Cohesion: 0.07
Nodes (32): extractBearerToken(), IsoDateSchema, parseDateRange(), registerReportRoutes(), denyAuth(), resolveScopedBranch(), verifyManagerOrAdmin(), ReportExportQuerySchema (+24 more)

### Community 67 - "AdminPayrollPage.tsx"
Cohesion: 0.15
Nodes (20): PayrollContext, usePayroll(), formatMinutes(), formatVnd(), STATUS_LABEL, PERIOD, SLIP, CreatePeriodInput (+12 more)

### Community 68 - "report-export.ts"
Cohesion: 0.22
Nodes (13): buildCsvBuffer(), buildWorksheetXml(), buildXlsxBuffer(), buildZip(), columnLetter(), crc32(), CRC32_TABLE, escapeCsvCell() (+5 more)

### Community 69 - "rules"
Cohesion: 0.11
Nodes (17): channels, email, telegram, enabled, recipient_env, smtp_host_env, rules, channels (+9 more)

### Community 70 - "environment"
Cohesion: 0.10
Nodes (20): API_JWT_SECRET, DB_AFTER_CONNECT_QUERY, DB_HOST, DB_NAME, DB_PASSWORD, DB_PORT, DB_USER, ERL_AFLAGS (+12 more)

### Community 71 - "reports/types.ts"
Cohesion: 0.13
Nodes (21): createApiReportsClient(), buildQuery(), getAccessToken(), safeFetch(), throwHttpError(), isValidDashboardPayload(), mapStatusToErrorKind(), AttendanceSummaryRow (+13 more)

### Community 72 - "db"
Cohesion: 0.12
Nodes (17): command, container_name, deploy, environment, image, networks, restart, security_opt (+9 more)

### Community 73 - "ref_node_path"
Cohesion: 0.10
Nodes (13): loadApiDotEnv(), LoadDotEnvResult, parseDotEnvContent(), start(), eslint, vitest, ROOT, collectSourceFiles() (+5 more)

### Community 74 - "check-secrets.mjs"
Cohesion: 0.15
Nodes (14): ALLOWED_LOCAL_PG_PLACEHOLDERS, FORBIDDEN_WEB_PATTERNS, IGNORE_DIRS, IGNORE_FILES, main(), resolveMissingGitleaksBehavior(), ROOT, scanContentForSecrets() (+6 more)

### Community 76 - "with"
Cohesion: 0.05
Nodes (45): image, ALLOWED_ORIGINS, API_HOST, API_PORT, APP_ENV, TRUST_PROXY, jobs, semgrep (+37 more)

### Community 77 - "supabase-operations-client.ts"
Cohesion: 0.18
Nodes (18): SignedCloudinaryResponse, CashShiftStatus, CreateMenuCategoryInput, CreateMenuItemInput, InvoiceStatus, OrderItemRecord, OrderRealtimeEvent, OrderShortageSummary (+10 more)

### Community 79 - "api"
Cohesion: 0.12
Nodes (16): cap_drop, condition, container_name, depends_on, image, networks, read_only, restart (+8 more)

### Community 81 - "routes/admin-users.ts"
Cohesion: 0.07
Nodes (26): BulkImportBodySchema, CccdSchema, ContractInputSchema, ContractTypeSchema, CreateUserBodySchema, csvCell(), DeleteBodySchema, DeleteQuerySchema (+18 more)

### Community 82 - "auth"
Cohesion: 0.11
Nodes (17): cap_drop, container_name, deploy, image, networks, read_only, restart, security_opt (+9 more)

### Community 83 - "InventoryPage.tsx"
Cohesion: 0.13
Nodes (14): evaluateStocktakePreview(), formatVnd(), getTodayVietnamIso(), validateReceiveLine(), validateWasteInput(), EMPTY_SNAPSHOT, InventoryPage(), handleReceiveSubmit() (+6 more)

### Community 84 - "order-kds-e2e.test.tsx"
Cohesion: 0.17
Nodes (15): ReceiptPrintViewProps, createAuth(), renderWithProviders(), CachedBranchMenu, createAuthClientFor(), InMemoryRealtimeBackend, renderClientView(), CashShiftRecord (+7 more)

### Community 85 - "run-db-tests.mjs"
Cohesion: 0.14
Nodes (23): buildPublicRlsAuditSql(), createRunner(), evaluateRlsAuditRows(), isCommandAvailable(), isDockerContainerRunning(), main(), parsePgBool(), parseRlsAuditOutput() (+15 more)

### Community 86 - "caddy"
Cohesion: 0.12
Nodes (16): cap_add, cap_drop, container_name, environment, image, networks, ports, read_only (+8 more)

### Community 87 - "supabase-inventory-client.ts"
Cohesion: 0.07
Nodes (44): ADMIN_VARIANCE_THRESHOLD_VND, calculateWeightedAvgCostVnd(), computeStockAlerts(), ExpiringBatchAlert, LowStockAlert, StockAlertsResult, StocktakePreview, StocktakePreviewLine (+36 more)

### Community 88 - "backup"
Cohesion: 0.15
Nodes (14): build, build, cap_drop, container_name, networks, read_only, restart, security_opt (+6 more)

### Community 89 - "ReportsDashboardPage.tsx"
Cohesion: 0.13
Nodes (23): WidgetErrorBoundary, StatusBannerSkeleton(), useInventory(), CompareMode, DatePreset, EMPTY_INVENTORY_ALERTS, formatTimeVN(), InventoryAlertsData (+15 more)

### Community 90 - "cloudinary-url.ts"
Cohesion: 0.14
Nodes (11): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), IssueInvoiceInput, IssueInvoiceItem (+3 more)

### Community 91 - "RealtimeManager"
Cohesion: 0.07
Nodes (38): ADM, BRANCH_KEY_MAP, FAST, FORBIDDEN_REALTIME_TABLES, getDebounceMsForTable(), getQueryKeysForTable(), OPS, resolveDomainTables() (+30 more)

### Community 92 - "interval"
Cohesion: 0.49
Nodes (14): healthcheck, healthcheck, healthcheck, healthcheck, healthcheck, interval, retries, start_period (+6 more)

### Community 93 - "environment"
Cohesion: 0.15
Nodes (13): environment, AGE_RECIPIENT, BACKUP_SCHEDULE, OFFSITE_REMOTE, PGDATABASE, PGHOST, PGPASSWORD, PGPORT (+5 more)

### Community 94 - "test-backup-restore.mjs"
Cohesion: 0.21
Nodes (12): AUTH_STUB_SQL, assertOk(), createPgRunner(), databaseUrl, encryptAndDecrypt(), hasCmd(), isDockerRunning(), migrationsDir (+4 more)

### Community 95 - "db"
Cohesion: 0.12
Nodes (16): condition, depends_on, depends_on, condition, auth, db, realtime, rest (+8 more)

### Community 96 - "services/payroll.ts"
Cohesion: 0.11
Nodes (25): AddAdvanceInput, AddDeductionInput, AdvanceRow, AttendanceDayRow, BranchRow, BranchWageSummary, PayrollWarning, PayslipLineKind (+17 more)

### Community 97 - "environment"
Cohesion: 0.10
Nodes (20): ANON_KEY, DATABASE_URL, FILE_SIZE_LIMIT, FILE_STORAGE_BACKEND_PATH, GLOBAL_S3_BUCKET, POSTGREST_URL, REGION, SERVICE_KEY (+12 more)

### Community 98 - "payroll-calculator.ts"
Cohesion: 0.13
Nodes (22): AmountLineInput, AttendanceCalcInput, BhxhRatesParam, calculatePayslip(), calculateProgressivePit(), checkContractBelowMinWage(), ContractCalcInput, getRegionWage() (+14 more)

### Community 99 - "check-bundle.mjs"
Cohesion: 0.21
Nodes (14): ASSETS_DIR, collectRouteOwnAssets(), collectStaticGraph(), computeRouteBudgets(), DIST_DIR, evaluateBundleReport(), FORBIDDEN_PATTERNS, INDEX_HTML (+6 more)

### Community 100 - "kong"
Cohesion: 0.18
Nodes (11): cap_drop, container_name, image, networks, read_only, restart, security_opt, tmpfs (+3 more)

### Community 101 - "attendance-calc.ts"
Cohesion: 0.33
Nodes (8): AttendanceCalculationOptions, AttendanceDayCalculation, AttendanceDayStatus, AttendancePunchInput, calculateAttendanceDay(), calculateNightMinutes(), ScheduledShiftWindow, toEpochMs()

### Community 102 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, preview, test, typecheck

### Community 103 - "with"
Cohesion: 0.20
Nodes (10): with, cache, exit-code, ignore-unfixed, image-ref, name, node-version, path (+2 more)

### Community 104 - "test-inventory-concurrency.mjs"
Cohesion: 0.67
Nodes (5): runInventoryConcurrencyTest(), runWorker(), sleep(), spawnPsql(), waitForLine()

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

### Community 111 - "admin-users.test.ts"
Cohesion: 0.18
Nodes (10): baseConfig, buildTokens(), createStubAdminService(), createStubAuthVerifier(), recentAuthTs(), setupApp(), staleAuthTs(), AuditRecordInput (+2 more)

### Community 112 - "user-permission-matrix.ts"
Cohesion: 0.19
Nodes (13): ADMIN_MAX_BULK_IMPORT_ROWS, assertActionAllowed(), assertCreateUserPayloadInScope(), assertUpdateUserPayloadInScope(), getBulkImportLimit(), MANAGER_CREATE_ALLOWED_FIELDS, MANAGER_MAX_BULK_IMPORT_ROWS, MANAGER_UPDATE_ALLOWED_FIELDS (+5 more)

### Community 113 - "main.tsx"
Cohesion: 0.09
Nodes (19): PwaRegistration(), PwaUpdateBanner(), PwaUpdateBannerProps, AppEnvSchema, parseWebEnv(), WebEnv, WebEnvSchema, adminUsersClient (+11 more)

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

### Community 119 - "AdminUsersPage.tsx"
Cohesion: 0.07
Nodes (44): AppRole, AUDIT_ACTION_LABELS, CONTRACT_TYPE_LABELS, EmployeeDetailPanelProps, ROLE_OPTIONS, STATUS_LABELS, AccountStatus, AdminUserDetail (+36 more)

### Community 120 - "backup.sh"
Cohesion: 0.50
Nodes (3): notify_telegram(), on_error(), backup.sh script

### Community 121 - "environment"
Cohesion: 0.40
Nodes (5): DEFAULT_RECIPIENT_EMAIL, DEFAULT_RECIPIENT_TELEGRAM, SEND_EMAIL, TELEGRAM_BOT_TOKEN, environment

### Community 122 - "build-and-scan"
Cohesion: 0.40
Nodes (5): name, outputs, runs-on, build-and-scan, image_ref

### Community 123 - "deploy"
Cohesion: 0.40
Nodes (5): environment, name, needs, runs-on, deploy

### Community 130 - "admin-settings.ts"
Cohesion: 0.14
Nodes (13): AdminSettingsRouteDeps, AuditQuerySchema, CheckPasswordBodySchema, csvCell(), extractBearerToken(), registerAdminSettingsRoutes(), requireAdminAal2(), requireAuthenticated() (+5 more)

### Community 131 - "auth/types.ts"
Cohesion: 0.10
Nodes (13): createAuthClientFromSupabase(), createSharedSupabaseClient(), createSupabaseAuthClient(), isAppRole(), isAssuranceLevel(), AssuranceLevel, AuthProfile, AuthSessionSummary (+5 more)

### Community 132 - "AppShell.tsx"
Cohesion: 0.24
Nodes (12): AppShell(), AppShellProps, RT_STATUS_META, AuthenticatedShell(), AuthenticatedShellProps, ADMIN_NAV, getDrawerNavForRole(), getPrimaryNavForRole() (+4 more)

### Community 133 - "app-settings.ts"
Cohesion: 0.13
Nodes (13): baseConfig, defaultSnapshot, setup(), AppSettingsSnapshot, AuditLogQuery, AuditLogRow, createSupabaseAppSettingsService(), loadMap() (+5 more)

### Community 134 - "email-provider.ts"
Cohesion: 0.16
Nodes (9): ExtendedAdminUsersDeps, buildInviteEmailContent(), createEmailProvider(), EmailProvider, EmailSendResult, InviteEmailPayload, MockFileEmailProvider, SmtpConfig (+1 more)

### Community 135 - "AuthContextValue"
Cohesion: 0.32
Nodes (3): AuthContextValue, ActionResult, AuthState

### Community 136 - "AdminUserDomainError"
Cohesion: 0.28
Nodes (6): AdminUserDomainError, attachExtendedAdminUserMethods(), enforceManagerCreateQuota(), sendInviteForUser(), writeAudit(), assertManagerTargetStaffInBranch()

### Community 137 - "createSupabasePrivacyClient"
Cohesion: 0.23
Nodes (4): createSupabasePrivacyClient(), mapConsent(), mapDataRequest(), mapRetentionRun()

### Community 138 - "verifyAccess"
Cohesion: 0.17
Nodes (12): extractBearerToken(), isRecentPasswordAuth(), clearAuthFailures(), denyAuth(), getLockoutKey(), isLockedOut(), pruneFailureTracker(), recordAuthFailure() (+4 more)

### Community 139 - "vite.config.ts"
Cohesion: 0.17
Nodes (9): @tailwindcss/vite@^4.3.5, vite@^6.3.3, vite-plugin-pwa@^1.3.0, @vitejs/plugin-react@^4.4.1, CONFIG_DIR, @tailwindcss/vite, vite, vite-plugin-pwa (+1 more)

### Community 140 - "createApiPayrollClient"
Cohesion: 0.20
Nodes (3): createApiPayrollClient(), call(), token()

### Community 141 - "PrivacyPage.tsx"
Cohesion: 0.17
Nodes (16): AlertDescription(), PrivacyContext, usePrivacy(), ConsentRecord, CreateDataRequestSchema, CURRENT_CONSENT_VERSION, DataRequestKind, DataRequestRecord (+8 more)

### Community 142 - "live-env.mjs"
Cohesion: 0.29
Nodes (10): main(), record(), results, decodeJwtMeta(), __dirname, extractProjectRefFromUrl(), __filename, maskSecret() (+2 more)

### Community 143 - "routes/payroll.test.ts"
Cohesion: 0.29
Nodes (9): createFakePayrollService(), makeActors(), setup(), TEST_ENV, PayslipDetail, formatMinutesAsHours(), formatVndAscii(), generatePayslipPdf() (+1 more)

### Community 146 - "AuthClient"
Cohesion: 0.15
Nodes (3): unauthClient, AuthProviderProps, AuthClient

### Community 147 - "resources"
Cohesion: 0.20
Nodes (10): deploy, deploy, deploy, resources, deploy, cpus, memory, limits (+2 more)

### Community 148 - "web/package.json"
Cohesion: 0.22
Nodes (8): @supabase/supabase-js@^2.120.1, @types/react@^19.1.2, @supabase/supabase-js, name, private, type, version, @types/react

### Community 150 - "volumes"
Cohesion: 0.29
Nodes (7): volumes, backup_spool, caddy_config, caddy_data, pg_data, pg_wal_archive, storage_data

### Community 151 - "device-id.ts"
Cohesion: 0.50
Nodes (4): generateRandomDeviceId(), getDefaultDeviceLabel(), getOrCreateLocalDeviceId(), handleRegisterDevice()

## Knowledge Gaps
- **26 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `ref_node_path` to `devDependencies`, `services/admin-users.ts`, `auth/types.ts`, `app-settings.ts`, `scripts`, `auth-context.tsx`, `vite.config.ts`, `PrivacyPage.tsx`, `routes/payroll.test.ts`, `AuthClient`, `report-metrics.ts`, `services/payroll.test.ts`, `api/src/config/env.ts`, `security-headers.ts`, `Card`, `schedule-rules.ts`, `create-first-admin.mjs`, `StaffAttendancePage.tsx`, `Alert`, `scheduling/types.ts`, `reports-dashboard-edge-cases.test.tsx`, `InventoryClient`, `services/reports.ts`, `AdminPayrollPage.tsx`, `report-export.ts`, `check-secrets.mjs`, `order-kds-e2e.test.tsx`, `run-db-tests.mjs`, `supabase-inventory-client.ts`, `cloudinary-url.ts`, `RealtimeManager`, `payroll-calculator.ts`, `check-bundle.mjs`, `attendance-calc.ts`, `admin-users.test.ts`, `user-permission-matrix.ts`, `main.tsx`, `AdminUsersPage.tsx`?**
  _High betweenness centrality (0.182) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.05668016194331984 - nodes in this community are weakly interconnected._
- **Why does `createApiAdminUsersClient()` connect `main.tsx` to `main.tsx`, `AdminUsersPage.tsx`?**
  _High betweenness centrality (0.032) - this node is a cross-community bridge._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06196078431372549 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Button` to `AppShell.tsx`, `auth-context.tsx`, `PrivacyPage.tsx`, `web/package.json`, `Card`, `App.tsx`, `AttendanceClient`, `Button`, `Card`, `dependencies`, `ManagerSchedulePage.tsx`, `StaffAttendancePage.tsx`, `Alert`, `scheduling/types.ts`, `reports-dashboard-edge-cases.test.tsx`, `InventoryClient`, `AdminPayrollPage.tsx`, `InventoryPage.tsx`, `ReportsDashboardPage.tsx`, `RealtimeManager`, `main.tsx`, `AdminUsersPage.tsx`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `verify-reports-colors.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.11692307692307692 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._