# Graph Report - CoffeeManage  (2026-12-19)

## Corpus Check
- 255 files · ~278,922 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: .example 3, (none) 3, .toml 2)

## Summary
- 2800 nodes · 6270 edges · 145 communities (122 shown, 23 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 94 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `bcba587b`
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
- media.ts
- attendance/types.ts
- createSupabaseAttendanceClient
- AttendanceClient
- Button
- kong.yml
- createAuthClientFor
- createFallbackAttendanceClient
- Button
- dependencies
- ManagerSchedulePage.tsx
- SchedulingClient
- run-live-e2e.mjs
- cashier-menu.test.tsx
- offline-store.ts
- rest
- StatusBanner.tsx
- createAuthClientFor
- makeAuthClient
- StaffAttendancePage.tsx
- environment
- AdminPayrollPage
- scheduling/types.ts
- reports-dashboard-edge-cases.test.tsx
- InventoryClient
- scheduling-context.tsx
- run-db-tests.mjs
- AuthVerifier
- services/reports.ts
- StaffPayslipsPage.tsx
- report-export.ts
- rules
- realtime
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
- ref_node_child_process
- run-db-tests.mjs
- caddy
- supabase-inventory-client.ts
- backup
- ReportsDashboardPage.tsx
- RealtimeManager
- interval
- environment
- test-backup-restore.mjs
- storage
- services/payroll.ts
- environment
- payroll-calculator.ts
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
- createAuthClientFromSupabase
- ReportApiError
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
- vitest
- app-settings.ts
- email-provider.ts
- AuthContextValue
- AdminUserDomainError
- privacy/types.ts
- routes/payroll.test.ts
- package.json
- AuthClient
- environment
- devDependencies
- createFallbackOperationsClient
- InventoryPage.test.tsx
- eslint
- services/payroll.test.ts
- engines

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
- `AuthHarness()` --calls--> `useAuth()`  [EXTRACTED]
  apps/web/src/auth/auth-context.test.tsx → apps/web/src/auth/auth-context.tsx
- `main()` --calls--> `cleanupE2eData()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/cleanup-e2e.mjs
- `main()` --calls--> `createAdminClient()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/lib/e2e-fixtures.mjs
- `main()` --calls--> `createAnonClient()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/lib/e2e-fixtures.mjs
- `signInClient()` --calls--> `createAnonClient()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/lib/e2e-fixtures.mjs

## Import Cycles
- None detected.

## Communities (145 total, 23 thin omitted)

### Community 0 - "routes/admin-users.ts"
Cohesion: 0.11
Nodes (14): extractBearerToken(), isRecentPasswordAuth(), registerAdminUserRoutes(), clearAuthFailures(), denyAuth(), getLockoutKey(), isLockedOut(), pruneFailureTracker() (+6 more)

### Community 1 - "steps"
Cohesion: 0.06
Nodes (38): DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, REQUIRE_DB_TESTS, SKIP_GITLEAKS, name (+30 more)

### Community 2 - "devDependencies"
Cohesion: 0.11
Nodes (24): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, @tailwindcss/vite@^4.3.5, @testing-library/jest-dom@^6.6.3, @testing-library/react@^16.3.0, @types/react@^19.1.2 (+16 more)

### Community 3 - "services/admin-users.ts"
Cohesion: 0.06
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
Cohesion: 0.10
Nodes (21): scripts, audit:prod, build, check:bundle, check:lhci, check:rls, check:secrets, ci (+13 more)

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
Cohesion: 0.10
Nodes (26): BulkImportPanel(), handleFile(), runImport(), parseSimpleCsv(), EmployeeDetailPanel(), handleLifecycleConfirm(), handleResetPassword(), handleSaveProfile() (+18 more)

### Community 24 - "report-metrics.ts"
Cohesion: 0.09
Nodes (35): InventorySnapshot, addDaysIso(), AUTH_SIGNED_OUT_EVENT, CacheEntry, classifyReportError(), clearInventoryAlertCache(), CompareMode, ComparisonRangeResult (+27 more)

### Community 25 - "api/src/config/env.ts"
Cohesion: 0.08
Nodes (30): buildApp(), LOG_REDACT_PATHS, LogDestinationStream, baseConfig, ApiEnv, AppEnvSchema, isValidOrigin(), isValidTrustedProxyEntry() (+22 more)

### Community 26 - "createSupabasePayrollService"
Cohesion: 0.23
Nodes (10): createSupabasePayrollService(), hydratePayslips(), loadBranchMap(), loadLegalParamsForDate(), loadPeriodOrThrow(), loadProfileMap(), mapPeriodSummary(), writeAudit() (+2 more)

### Community 27 - "vite.config.ts"
Cohesion: 0.21
Nodes (8): @vitejs/plugin-react@^4.4.1, buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin(), CONFIG_DIR, @vitejs/plugin-react

### Community 28 - "Card"
Cohesion: 0.18
Nodes (20): DeltaBadge(), KpiCardsGrid, KpiCardsGridProps, MiniSparkline(), RevenueTrendChartProps, BASE_METRICS, TargetsDialogProps, TopItemsRankingChartProps (+12 more)

### Community 30 - "registerPayrollRoutes"
Cohesion: 0.11
Nodes (21): AddAdvanceBodySchema, AddDeductionBodySchema, BranchFilterQuerySchema, CreateContractBodySchema, CreatePeriodBodySchema, extractBearerToken(), IdParamsSchema, IsoDateSchema (+13 more)

### Community 31 - "vietqr.ts"
Cohesion: 0.10
Nodes (21): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), buildVietQrPayload(), crc16Ccitt() (+13 more)

### Community 32 - "schedule-rules.ts"
Cohesion: 0.15
Nodes (16): ApprovedLeaveInput, dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), legalSeverity(), ParsedShift, round2(), ScheduleShiftInput (+8 more)

### Community 35 - "App.tsx"
Cohesion: 0.11
Nodes (34): AccountPage, AdminAuditPage, AdminBranchesPage, AdminPayrollPage, AdminPrivacyPage, AdminSettingsPage, AdminUsersPage, App() (+26 more)

### Community 36 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (8): createSupabaseSchedulingClient(), mapAvailability(), mapLeave(), mapShift(), mapSwap(), mapTemplate(), throwIfError(), trimHm()

### Community 37 - "environment"
Cohesion: 0.08
Nodes (24): environment, API_EXTERNAL_URL, GOTRUE_API_HOST, GOTRUE_API_PORT, GOTRUE_DB_DATABASE_URL, GOTRUE_DB_DRIVER, GOTRUE_DISABLE_SIGNUP, GOTRUE_JWT_ADMIN_ROLES (+16 more)

### Community 38 - "media.ts"
Cohesion: 0.22
Nodes (13): extractBearerToken(), MediaRouteDeps, registerMediaRoutes(), denyAuth(), requireManagerUp(), SignUploadBodySchema, buildMenuUploadFolder(), CloudinaryConfig (+5 more)

### Community 39 - "attendance/types.ts"
Cohesion: 0.12
Nodes (25): PunchKind, managerProfile, staffProfile, AlertKind, AlertStatus, ALLOWED_SELFIE_MIMES, AttendanceAlertRecord, AttendanceCorrectionRecord (+17 more)

### Community 40 - "createSupabaseAttendanceClient"
Cohesion: 0.11
Nodes (7): createSupabaseAttendanceClient(), extensionFromMime(), mapAlert(), mapCorrection(), mapDay(), mapDevice(), mapPunch()

### Community 41 - "AttendanceClient"
Cohesion: 0.12
Nodes (4): AttendanceContext, AttendanceContextValue, AttendanceProviderProps, AttendanceClient

### Community 42 - "Button"
Cohesion: 0.09
Nodes (36): useAuth(), POS_TABS, PosNavTabs(), QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView(), AlertDescription(), buildCloudinaryMenuUrl() (+28 more)

### Community 43 - "kong.yml"
Cohesion: 0.09
Nodes (22): acls, consumer, group, allow, hide_credentials, hide_groups_header, consumers, keyauth_credentials (+14 more)

### Community 46 - "Button"
Cohesion: 0.14
Nodes (35): ActionRequiredListProps, PeakHoursChartProps, TargetsDialog(), Props, State, ActionListSkeleton(), ChartCardSkeleton(), KpiGridSkeleton() (+27 more)

### Community 47 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.511.0, react@^19.1.0, react-dom@^19.1.0, react-router@^7.18.8, @supabase/supabase-js@^2.120.1 (+8 more)

### Community 48 - "ManagerSchedulePage.tsx"
Cohesion: 0.13
Nodes (20): addDaysToDateKey(), buildVietnamIso(), formatVietnamHm(), getMondayDateKey(), toVietnamDateKey(), makeStubClient(), shiftSaveFormSchema, shiftTemplateSchema (+12 more)

### Community 49 - "SchedulingClient"
Cohesion: 0.08
Nodes (5): SchedulingContext, SchedulingContextValue, SchedulingProviderProps, useScheduling(), SchedulingClient

### Community 50 - "run-live-e2e.mjs"
Cohesion: 0.08
Nodes (47): cleanupE2eData(), IMMUTABLE_TRIGGERS, maskEmail(), assertNoCliArguments(), createFirstAdmin(), DEFAULT_ADMIN_NAME, DEFAULT_BRANCH_NAME, ensureDefaultBranch() (+39 more)

### Community 51 - "cashier-menu.test.tsx"
Cohesion: 0.10
Nodes (15): AppProps, AppShellRouterProps, createAuth(), renderWithProviders(), InvoiceProvider, IssueInvoiceInput, IssueInvoiceItem, IssueInvoiceResult (+7 more)

### Community 52 - "offline-store.ts"
Cohesion: 0.16
Nodes (7): createIndexedDbOfflineStore(), withStore(), createMemoryOfflineStore(), idbRequest(), openOfflineDb(), QueuedOrderEntry, QueuedOrderItem

### Community 53 - "rest"
Cohesion: 0.11
Nodes (19): deploy, deploy, deploy, deploy, resources, deploy, cpus, memory (+11 more)

### Community 54 - "StatusBanner.tsx"
Cohesion: 0.47
Nodes (5): LEVEL_STYLES, StatusBannerProps, ClassifiedReportError, StoreHealthLevel, StoreStatusResult

### Community 57 - "StaffAttendancePage.tsx"
Cohesion: 0.13
Nodes (22): Alert(), AlertProps, alertVariants, useAttendance(), generateRandomDeviceId(), getDefaultDeviceLabel(), getOrCreateLocalDeviceId(), combineVnDateAndTimeToIso() (+14 more)

### Community 58 - "environment"
Cohesion: 0.09
Nodes (22): environment, ALLOWED_ORIGINS, API_JWT_SECRET, APP_ENV, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME, DB_AFTER_CONNECT_QUERY (+14 more)

### Community 59 - "AdminPayrollPage"
Cohesion: 0.70
Nodes (5): AdminPayrollPage(), confirmPending(), handleCreatePeriod(), run(), showSlips()

### Community 60 - "scheduling/types.ts"
Cohesion: 0.14
Nodes (24): COWORKERS, MANAGER_PROFILE, STAFF_PROFILE, availabilityFormSchema, AvailabilityRecord, BranchCoworker, CreateTemplateInput, LeaveKind (+16 more)

### Community 61 - "reports-dashboard-edge-cases.test.tsx"
Cohesion: 0.14
Nodes (7): WidgetErrorBoundary, DEFAULT_REPORT_TARGETS, ADMIN_PROFILE, EMPTY_DATA, EMPTY_SNAPSHOT, RICH_DATA, STAFF_PROFILE

### Community 62 - "InventoryClient"
Cohesion: 0.15
Nodes (5): createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProviderProps, InventoryClient

### Community 64 - "run-db-tests.mjs"
Cohesion: 0.21
Nodes (10): createRunner(), databaseUrl, dropAndRecreateTestDb(), isCommandAvailable(), isDockerContainerRunning(), migrationsDir, prepareFreshDb(), ROOT (+2 more)

### Community 65 - "AuthVerifier"
Cohesion: 0.11
Nodes (15): AdminBranchRouteDeps, BranchIdParamsSchema, CreateBranchBodySchema, extractBearerToken(), registerAdminBranchRoutes(), requireAuth(), UpdateBranchBodySchema, WageRegionSchema (+7 more)

### Community 66 - "services/reports.ts"
Cohesion: 0.06
Nodes (36): BuildAppOptions, AdminUserRouteDeps, PayrollRouteDeps, extractBearerToken(), IsoDateSchema, parseDateRange(), registerReportRoutes(), denyAuth() (+28 more)

### Community 67 - "StaffPayslipsPage.tsx"
Cohesion: 0.06
Nodes (20): createApiPayrollClient(), call(), token(), createFallbackPayrollClient(), PayrollContext, PayrollProvider(), usePayroll(), formatMinutes() (+12 more)

### Community 68 - "report-export.ts"
Cohesion: 0.11
Nodes (27): buildCsvBuffer(), buildWorksheetXml(), buildXlsxBuffer(), buildZip(), columnLetter(), crc32(), CRC32_TABLE, escapeCsvCell() (+19 more)

### Community 69 - "rules"
Cohesion: 0.11
Nodes (17): channels, email, telegram, enabled, recipient_env, smtp_host_env, rules, channels (+9 more)

### Community 70 - "realtime"
Cohesion: 0.08
Nodes (23): driver, driver, internal, networks, edge_net, internal_net, cap_drop, container_name (+15 more)

### Community 71 - "reports/types.ts"
Cohesion: 0.15
Nodes (16): ReportsContext, AttendanceSummaryRow, BranchOption, CogsMarginRow, ExportReportParams, InventoryVarianceRow, LaborCostRow, ReconciliationRow (+8 more)

### Community 72 - "db"
Cohesion: 0.12
Nodes (16): command, container_name, environment, image, networks, restart, security_opt, user (+8 more)

### Community 73 - "ref_node_path"
Cohesion: 0.13
Nodes (11): loadApiDotEnv(), LoadDotEnvResult, parseDotEnvContent(), start(), ROOT, collectSourceFiles(), ROOT, SCAN_DIRS (+3 more)

### Community 74 - "check-secrets.mjs"
Cohesion: 0.24
Nodes (11): ALLOWED_LOCAL_PG_PLACEHOLDERS, FORBIDDEN_WEB_PATTERNS, IGNORE_DIRS, IGNORE_FILES, main(), resolveMissingGitleaksBehavior(), ROOT, scanContentForSecrets() (+3 more)

### Community 76 - "with"
Cohesion: 0.05
Nodes (44): image, ALLOWED_ORIGINS, APP_ENV, PORT, TRUST_PROXY, jobs, semgrep, trivy (+36 more)

### Community 77 - "supabase-operations-client.ts"
Cohesion: 0.12
Nodes (30): ReceiptPrintViewProps, CachedBranchMenu, createAuthClientFor(), InMemoryRealtimeBackend, renderClientView(), SignedCloudinaryResponse, CashShiftRecord, CashShiftStatus (+22 more)

### Community 79 - "api"
Cohesion: 0.12
Nodes (16): cap_drop, condition, container_name, depends_on, image, networks, read_only, restart (+8 more)

### Community 81 - "routes/admin-users.ts"
Cohesion: 0.07
Nodes (26): BulkImportBodySchema, CccdSchema, ContractInputSchema, ContractTypeSchema, CreateUserBodySchema, csvCell(), DeleteBodySchema, DeleteQuerySchema (+18 more)

### Community 82 - "auth"
Cohesion: 0.12
Nodes (16): cap_drop, container_name, depends_on, deploy, image, networks, read_only, restart (+8 more)

### Community 83 - "InventoryPage.tsx"
Cohesion: 0.14
Nodes (16): Badge(), BadgeProps, badgeVariants, evaluateStocktakePreview(), formatVnd(), getTodayVietnamIso(), validateReceiveLine(), validateWasteInput() (+8 more)

### Community 84 - "ref_node_child_process"
Cohesion: 0.47
Nodes (3): main(), resolveNpmInvocation(), STEPS

### Community 85 - "run-db-tests.mjs"
Cohesion: 0.27
Nodes (13): buildPublicRlsAuditSql(), createRunner(), evaluateRlsAuditRows(), isCommandAvailable(), isDockerContainerRunning(), main(), parsePgBool(), parseRlsAuditOutput() (+5 more)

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
Cohesion: 0.19
Nodes (21): StatusBanner, StatusBannerSkeleton(), useInventory(), formatTimeVN(), isValidIsoDate(), isValidUuid(), loadReportTargets(), loadSavedReportFilters() (+13 more)

### Community 91 - "RealtimeManager"
Cohesion: 0.06
Nodes (45): AppShell(), AppShellProps, RT_STATUS_META, AuthenticatedShell(), AuthenticatedShellProps, ADMIN_NAV, getDrawerNavForRole(), getPrimaryNavForRole() (+37 more)

### Community 92 - "interval"
Cohesion: 0.49
Nodes (14): healthcheck, healthcheck, healthcheck, healthcheck, healthcheck, interval, retries, start_period (+6 more)

### Community 93 - "environment"
Cohesion: 0.15
Nodes (13): environment, AGE_RECIPIENT, BACKUP_SCHEDULE, OFFSITE_REMOTE, PGDATABASE, PGHOST, PGPASSWORD, PGPORT (+5 more)

### Community 94 - "test-backup-restore.mjs"
Cohesion: 0.21
Nodes (12): AUTH_STUB_SQL, assertOk(), createPgRunner(), databaseUrl, encryptAndDecrypt(), hasCmd(), isDockerRunning(), migrationsDir (+4 more)

### Community 95 - "storage"
Cohesion: 0.15
Nodes (13): rest, condition, storage, cap_drop, container_name, depends_on, deploy, image (+5 more)

### Community 96 - "services/payroll.ts"
Cohesion: 0.11
Nodes (25): AddAdvanceInput, AddDeductionInput, AdvanceRow, AttendanceDayRow, BranchRow, BranchWageSummary, PayrollWarning, PayslipLineKind (+17 more)

### Community 97 - "environment"
Cohesion: 0.10
Nodes (20): ANON_KEY, DATABASE_URL, FILE_SIZE_LIMIT, FILE_STORAGE_BACKEND_PATH, GLOBAL_S3_BUCKET, PGRST_DB_ANON_ROLE, PGRST_DB_MAX_ROWS, PGRST_DB_POOL (+12 more)

### Community 98 - "payroll-calculator.ts"
Cohesion: 0.13
Nodes (22): AmountLineInput, AttendanceCalcInput, BhxhRatesParam, calculatePayslip(), calculateProgressivePit(), checkContractBelowMinWage(), ContractCalcInput, getRegionWage() (+14 more)

### Community 100 - "kong"
Cohesion: 0.11
Nodes (18): condition, auth, realtime, storage, cap_drop, container_name, depends_on, image (+10 more)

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
Cohesion: 0.22
Nodes (9): GHCR_TOKEN, GHCR_USER, IMAGE_REF, SERVER_HOST, SERVER_PORT, SERVER_USER, SSH_KNOWN_HOSTS, SSH_PRIVATE_KEY (+1 more)

### Community 108 - "volumes"
Cohesion: 0.25
Nodes (7): services, volumes, grafana_data, netdata_cache, netdata_config, netdata_lib, uptime_kuma_data

### Community 109 - "grafana"
Cohesion: 0.25
Nodes (8): container_name, image, ports, restart, security_opt, user, volumes, grafana

### Community 110 - "netdata"
Cohesion: 0.25
Nodes (8): cap_add, container_name, image, ports, restart, security_opt, volumes, netdata

### Community 111 - "createAuthClientFromSupabase"
Cohesion: 0.17
Nodes (3): createAuthClientFromSupabase(), isAppRole(), isAssuranceLevel()

### Community 112 - "ReportApiError"
Cohesion: 0.35
Nodes (8): createApiReportsClient(), buildQuery(), getAccessToken(), safeFetch(), throwHttpError(), isValidDashboardPayload(), mapStatusToErrorKind(), ReportApiError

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
Nodes (47): getHomePathForRole(), getRoleLabel(), AppRole, AUDIT_ACTION_LABELS, CONTRACT_TYPE_LABELS, EmployeeDetailPanelProps, ROLE_OPTIONS, STATUS_LABELS (+39 more)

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
Cohesion: 0.16
Nodes (11): AdminSettingsRouteDeps, AuditQuerySchema, CheckPasswordBodySchema, csvCell(), extractBearerToken(), registerAdminSettingsRoutes(), requireAdminAal2(), requireAuthenticated() (+3 more)

### Community 131 - "vitest"
Cohesion: 0.10
Nodes (16): unauthClient, createSharedSupabaseClient(), createSupabaseAuthClient(), AssuranceLevel, AuthProfile, AuthSessionSummary, AuthStateChangeCallback, AuthStatus (+8 more)

### Community 133 - "app-settings.ts"
Cohesion: 0.10
Nodes (22): createAdminServicesFromClient(), writeAudit(), createSupabaseAdminClients(), assertNotLastActiveAdmin(), upsertCccd(), writeAudit(), scrubAuditJson(), AppSettingsSnapshot (+14 more)

### Community 134 - "email-provider.ts"
Cohesion: 0.16
Nodes (9): ExtendedAdminUsersDeps, buildInviteEmailContent(), createEmailProvider(), EmailProvider, EmailSendResult, InviteEmailPayload, MockFileEmailProvider, SmtpConfig (+1 more)

### Community 135 - "AuthContextValue"
Cohesion: 0.28
Nodes (3): AuthContextValue, ActionResult, AuthState

### Community 136 - "AdminUserDomainError"
Cohesion: 0.12
Nodes (20): AdminUserDomainError, AppRole, attachExtendedAdminUserMethods(), enforceManagerCreateQuota(), sendInviteForUser(), writeAudit(), ADMIN_MAX_BULK_IMPORT_ROWS, assertActionAllowed() (+12 more)

### Community 141 - "privacy/types.ts"
Cohesion: 0.09
Nodes (15): PrivacyProviderProps, createSupabasePrivacyClient(), mapConsent(), mapDataRequest(), mapRetentionRun(), ConsentRecord, CreateDataRequestSchema, CURRENT_CONSENT_VERSION (+7 more)

### Community 143 - "routes/payroll.test.ts"
Cohesion: 0.29
Nodes (9): createFakePayrollService(), makeActors(), setup(), TEST_ENV, PayslipDetail, formatMinutesAsHours(), formatVndAscii(), generatePayslipPdf() (+1 more)

### Community 145 - "package.json"
Cohesion: 0.17
Nodes (11): description, pg@^8.23.1, playwright-core@^1.66.1, typescript@^5.8.3, name, private, version, workspaces (+3 more)

### Community 147 - "environment"
Cohesion: 0.18
Nodes (11): KONG_ADMIN_ACCESS_LOG, KONG_ADMIN_ERROR_LOG, KONG_DATABASE, KONG_DECLARATIVE_CONFIG, KONG_DNS_ORDER, KONG_PLUGINS, KONG_PROXY_ACCESS_LOG, KONG_PROXY_ERROR_LOG (+3 more)

### Community 148 - "devDependencies"
Cohesion: 0.24
Nodes (10): devDependencies, @eslint/js@^9.25.0, eslint-plugin-react-hooks@^5.2.0, globals@^16.0.0, typescript-eslint@^8.31.0, vitest@^3.1.2, @eslint/js, eslint-plugin-react-hooks (+2 more)

### Community 150 - "InventoryPage.test.tsx"
Cohesion: 0.29
Nodes (5): ADMIN_PROFILE, createAuthClient(), MANAGER_PROFILE, renderPage(), STAFF_PROFILE

### Community 154 - "engines"
Cohesion: 0.67
Nodes (3): engines, node, npm

## Knowledge Gaps
- **23 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `services/admin-users.ts`, `app-settings.ts`, `AdminUserDomainError`, `auth-context.tsx`, `privacy/types.ts`, `routes/payroll.test.ts`, `package.json`, `devDependencies`, `InventoryPage.test.tsx`, `report-metrics.ts`, `services/payroll.test.ts`, `api/src/config/env.ts`, `vite.config.ts`, `Card`, `eslint`, `vietqr.ts`, `schedule-rules.ts`, `attendance/types.ts`, `run-live-e2e.mjs`, `cashier-menu.test.tsx`, `scheduling/types.ts`, `reports-dashboard-edge-cases.test.tsx`, `services/reports.ts`, `StaffPayslipsPage.tsx`, `report-export.ts`, `ref_node_path`, `check-secrets.mjs`, `supabase-operations-client.ts`, `ref_node_child_process`, `run-db-tests.mjs`, `supabase-inventory-client.ts`, `RealtimeManager`, `payroll-calculator.ts`, `attendance-calc.ts`, `main.tsx`?**
  _High betweenness centrality (0.161) - this node is a cross-community bridge._
- **Should `routes/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.10588235294117647 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Button` to `devDependencies`, `auth-context.tsx`, `Card`, `App.tsx`, `AttendanceClient`, `Button`, `dependencies`, `ManagerSchedulePage.tsx`, `SchedulingClient`, `cashier-menu.test.tsx`, `StatusBanner.tsx`, `StaffAttendancePage.tsx`, `scheduling/types.ts`, `InventoryClient`, `StaffPayslipsPage.tsx`, `reports/types.ts`, `InventoryPage.tsx`, `ReportsDashboardPage.tsx`, `RealtimeManager`, `main.tsx`, `AdminUsersPage.tsx`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.05668016194331984 - nodes in this community are weakly interconnected._
- **Why does `createFallbackOperationsClient()` connect `createFallbackOperationsClient` to `cashier-menu.test.tsx`?**
  _High betweenness centrality (0.018) - this node is a cross-community bridge._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.11 - nodes in this community are weakly interconnected._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05697278911564626 - nodes in this community are weakly interconnected._