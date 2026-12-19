# Graph Report - CoffeeManage  (2026-12-19)

## Corpus Check
- 210 files · ~202,669 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: .example 3, (none) 3, .toml 2)

## Summary
- 2332 nodes · 4979 edges · 132 communities (115 shown, 17 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 51 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `28b902d4`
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
- Card
- report-metrics.ts
- api/src/config/env.ts
- services/payroll.ts
- security-headers.ts
- Card
- report-metrics.test.ts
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
- operations-utils.test.ts
- dependencies
- ManagerSchedulePage.tsx
- SchedulingClient
- create-first-admin.mjs
- vitest
- createIndexedDbOfflineStore
- rest
- reports-dashboard-edge-cases.test.tsx
- createAuthClientFor
- makeAuthClient
- StaffAttendancePage.tsx
- environment
- Button
- scheduling/types.ts
- MenuManagePage.tsx
- InventoryClient
- scheduling-context.tsx
- routes/payroll.ts
- routes/reports.ts
- services/reports.ts
- payroll-pages.test.tsx
- report-export.ts
- rules
- services
- reports/types.ts
- db
- ref_node_path
- check-secrets.mjs
- privacy/types.ts
- with
- supabase-operations-client.ts
- reports-context.tsx
- api
- makeAuthClient
- createFallbackOperationsClient
- auth
- InventoryPage.tsx
- run-live-e2e.mjs
- run-db-tests.mjs
- caddy
- supabase-inventory-client.ts
- backup
- ReportsDashboardPage.tsx
- createSupabasePrivacyClient
- lucide-react
- interval
- environment
- test-backup-restore.mjs
- storage
- environment
- environment
- vite.config.ts
- createApiPayrollClient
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
- privacy-context.tsx
- ReportApiError
- check-bundle.mjs
- resources
- healthcheck
- uptime-kuma
- image_tag
- steps
- auth/types.ts
- backup.sh
- environment
- build-and-scan
- deploy
- PrivacyClient
- restore.sh
- deploy.sh
- migrate.sh
- order-load.js
- entrypoint.sh
- web/package.json
- PwaUpdateBanner.tsx

## God Nodes (most connected - your core abstractions)
1. `Card()` - 52 edges
2. `CardContent()` - 52 edges
3. `Button()` - 51 edges
4. `CardHeader()` - 50 edges
5. `vitest` - 49 edges
6. `CardTitle()` - 46 edges
7. `react` - 46 edges
8. `ReportsDashboardPage()` - 39 edges
9. `AppShellRouter()` - 35 edges
10. `Badge()` - 35 edges

## Surprising Connections (you probably didn't know these)
- `PrivacyProviderProps` --references--> `PrivacyClient`  [EXTRACTED]
  apps/web/src/features/privacy/privacy-context.tsx → apps/web/src/features/privacy/types.ts
- `MockActor` --references--> `AppRole`  [EXTRACTED]
  apps/web/src/features/operations/order-kds-e2e.test.tsx → apps/web/src/auth/types.ts
- `AuthHarness()` --calls--> `useAuth()`  [EXTRACTED]
  apps/web/src/auth/auth-context.test.tsx → apps/web/src/auth/auth-context.tsx
- `main()` --calls--> `cleanupE2eData()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/cleanup-e2e.mjs
- `main()` --calls--> `createAdminClient()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/lib/e2e-fixtures.mjs

## Import Cycles
- None detected.

## Communities (132 total, 17 thin omitted)

### Community 0 - "routes/admin-users.ts"
Cohesion: 0.15
Nodes (18): BuildAppOptions, AdminUserRouteDeps, CreateUserBodySchema, extractBearerToken(), isRecentPasswordAuth(), registerAdminUserRoutes(), clearAuthFailures(), denyAuth() (+10 more)

### Community 1 - "steps"
Cohesion: 0.06
Nodes (38): DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, REQUIRE_DB_TESTS, SKIP_GITLEAKS, name (+30 more)

### Community 2 - "devDependencies"
Cohesion: 0.15
Nodes (12): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, @testing-library/jest-dom@^6.6.3, @testing-library/react@^16.3.0, @types/react-dom@^19.1.2, jsdom (+4 more)

### Community 3 - "services/admin-users.ts"
Cohesion: 0.08
Nodes (22): baseConfig, buildTokens(), createStubAdminService(), createStubAuthVerifier(), recentAuthTs(), setupApp(), staleAuthTs(), AppRole (+14 more)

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
Cohesion: 0.08
Nodes (16): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), createSupabaseOperationsClient(), loadOrderWithItems() (+8 more)

### Community 9 - "main.tsx"
Cohesion: 0.11
Nodes (17): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+9 more)

### Community 10 - "main.tsx"
Cohesion: 0.15
Nodes (11): attendanceClient, authClient, env, inventoryClient, operationsClient, payrollClient, privacyClient, reportsClient (+3 more)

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

### Community 23 - "Card"
Cohesion: 0.17
Nodes (27): useAuth(), getHomePathForRole(), getRoleLabel(), ActionRequiredListProps, TargetsDialog(), ActionListSkeleton(), ChartCardSkeleton(), KpiGridSkeleton() (+19 more)

### Community 24 - "report-metrics.ts"
Cohesion: 0.10
Nodes (23): LEVEL_STYLES, StatusBannerProps, AUTH_SIGNED_OUT_EVENT, CacheEntry, ClassifiedReportError, classifyReportError(), CompareMode, ComparisonRangeResult (+15 more)

### Community 25 - "api/src/config/env.ts"
Cohesion: 0.11
Nodes (20): buildApp(), LOG_REDACT_PATHS, LogDestinationStream, baseConfig, ApiEnv, AppEnvSchema, isValidOrigin(), isValidTrustedProxyEntry() (+12 more)

### Community 26 - "services/payroll.ts"
Cohesion: 0.05
Nodes (66): createFakePayrollService(), makeActors(), setup(), TEST_ENV, AddAdvanceInput, AddDeductionInput, AdvanceRow, AttendanceDayRow (+58 more)

### Community 27 - "security-headers.ts"
Cohesion: 0.52
Nodes (5): buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin()

### Community 28 - "Card"
Cohesion: 0.18
Nodes (18): DeltaBadge(), KpiCardsGrid, KpiCardsGridProps, MiniSparkline(), PeakHoursChartProps, RevenueTrendChartProps, TargetsDialogProps, TopItemsRankingChartProps (+10 more)

### Community 29 - "report-metrics.test.ts"
Cohesion: 0.18
Nodes (18): addDaysIso(), clearInventoryAlertCache(), computeComparisonRange(), computeDashboardMetrics(), computeDatePresetRange(), diffDaysInclusive(), extractInventoryAlerts(), getTargetProgress() (+10 more)

### Community 30 - "registerPayrollRoutes"
Cohesion: 0.17
Nodes (11): extractBearerToken(), registerPayrollRoutes(), denyAuth(), requireAdminAal2(), requireAdminAal2Reauth(), requireAuthenticated(), requireManagerOrAdminAal2(), requirePayslipViewer() (+3 more)

### Community 31 - "vietqr.ts"
Cohesion: 0.17
Nodes (14): buildVietQrPayload(), crc16Ccitt(), generateQrMatrix(), drawFinder(), setModule(), GF_EXP, GF_LOG, gfMul() (+6 more)

### Community 32 - "schedule-rules.ts"
Cohesion: 0.15
Nodes (16): ApprovedLeaveInput, dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), legalSeverity(), ParsedShift, round2(), ScheduleShiftInput (+8 more)

### Community 34 - "OperationsClient"
Cohesion: 0.07
Nodes (8): AppProps, AppShellRouterProps, InvoiceProvider, OfflineStore, OperationsContext, OperationsContextValue, OperationsProviderProps, OperationsClient

### Community 35 - "App.tsx"
Cohesion: 0.11
Nodes (29): AccountPage, AdminPayrollPage, AdminPrivacyPage, App(), AppShellRouter(), AuthenticatedShell, CashierPage, InventoryPage (+21 more)

### Community 36 - "scheduling/types.ts"
Cohesion: 0.15
Nodes (5): createSupabaseSchedulingClient(), mapLeave(), mapShift(), mapSwap(), throwIfError()

### Community 37 - "environment"
Cohesion: 0.08
Nodes (24): environment, API_EXTERNAL_URL, GOTRUE_API_HOST, GOTRUE_API_PORT, GOTRUE_DB_DATABASE_URL, GOTRUE_DB_DRIVER, GOTRUE_DISABLE_SIGNUP, GOTRUE_JWT_ADMIN_ROLES (+16 more)

### Community 38 - "media.ts"
Cohesion: 0.22
Nodes (13): extractBearerToken(), MediaRouteDeps, registerMediaRoutes(), denyAuth(), requireManagerUp(), SignUploadBodySchema, buildMenuUploadFolder(), CloudinaryConfig (+5 more)

### Community 39 - "attendance/types.ts"
Cohesion: 0.14
Nodes (24): PunchKind, managerProfile, staffProfile, AlertKind, AlertStatus, ALLOWED_SELFIE_MIMES, AttendanceAlertRecord, AttendanceCorrectionRecord (+16 more)

### Community 40 - "createSupabaseAttendanceClient"
Cohesion: 0.11
Nodes (7): createSupabaseAttendanceClient(), extensionFromMime(), mapAlert(), mapCorrection(), mapDay(), mapDevice(), mapPunch()

### Community 41 - "AttendanceClient"
Cohesion: 0.10
Nodes (5): AttendanceContext, AttendanceContextValue, AttendanceProvider(), AttendanceProviderProps, AttendanceClient

### Community 42 - "Button"
Cohesion: 0.11
Nodes (30): POS_TABS, PosNavTabs(), QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView(), AlertDescription(), AlertProps, alertVariants (+22 more)

### Community 43 - "kong.yml"
Cohesion: 0.09
Nodes (22): acls, consumer, group, allow, hide_credentials, hide_groups_header, consumers, keyauth_credentials (+14 more)

### Community 46 - "operations-utils.test.ts"
Cohesion: 0.15
Nodes (5): IssueInvoiceInput, IssueInvoiceItem, IssueInvoiceResult, MockInvoiceProvider, createMemoryOfflineStore()

### Community 47 - "dependencies"
Cohesion: 0.14
Nodes (14): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.511.0, react@^19.1.0, react-dom@^19.1.0, react-router@^7.18.8, tailwind-merge@^3.7.3 (+6 more)

### Community 48 - "ManagerSchedulePage.tsx"
Cohesion: 0.10
Nodes (30): addDaysToDateKey(), buildVietnamIso(), formatVietnamHm(), getMondayDateKey(), toVietnamDateKey(), useScheduling(), COWORKERS, makeStubClient() (+22 more)

### Community 49 - "SchedulingClient"
Cohesion: 0.08
Nodes (4): SchedulingContext, SchedulingContextValue, SchedulingProviderProps, SchedulingClient

### Community 50 - "create-first-admin.mjs"
Cohesion: 0.20
Nodes (18): assertNoCliArguments(), createFirstAdmin(), DEFAULT_ADMIN_NAME, DEFAULT_BRANCH_NAME, ensureDefaultBranch(), main(), promptHidden(), promptLine() (+10 more)

### Community 51 - "vitest"
Cohesion: 0.08
Nodes (12): unauthClient, AuthProviderProps, AuthClient, ADMIN_PROFILE, createAuthClient(), MANAGER_PROFILE, renderPage(), STAFF_PROFILE (+4 more)

### Community 52 - "createIndexedDbOfflineStore"
Cohesion: 0.47
Nodes (3): createIndexedDbOfflineStore(), withStore(), idbRequest()

### Community 53 - "rest"
Cohesion: 0.11
Nodes (19): deploy, deploy, deploy, deploy, resources, deploy, cpus, memory (+11 more)

### Community 54 - "reports-dashboard-edge-cases.test.tsx"
Cohesion: 0.13
Nodes (8): WidgetErrorBoundary, InventorySnapshot, DEFAULT_REPORT_TARGETS, ADMIN_PROFILE, EMPTY_DATA, EMPTY_SNAPSHOT, RICH_DATA, STAFF_PROFILE

### Community 57 - "StaffAttendancePage.tsx"
Cohesion: 0.15
Nodes (18): useAttendance(), generateRandomDeviceId(), getDefaultDeviceLabel(), getOrCreateLocalDeviceId(), combineVnDateAndTimeToIso(), formatMinutesToHours(), formatVnDateTime(), formatVnTime() (+10 more)

### Community 58 - "environment"
Cohesion: 0.09
Nodes (22): environment, ALLOWED_ORIGINS, API_JWT_SECRET, APP_ENV, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, CLOUDINARY_CLOUD_NAME, DB_AFTER_CONNECT_QUERY (+14 more)

### Community 59 - "Button"
Cohesion: 0.17
Nodes (15): Props, State, Button(), ButtonProps, buttonVariants, usePayroll(), formatMinutes(), formatVnd() (+7 more)

### Community 60 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (19): mapAvailability(), mapTemplate(), trimHm(), availabilityFormSchema, AvailabilityRecord, CreateTemplateInput, LeaveKind, leaveRequestFormSchema (+11 more)

### Community 61 - "MenuManagePage.tsx"
Cohesion: 0.16
Nodes (10): Badge(), BadgeProps, badgeVariants, buildCloudinaryMenuUrl(), CategoryFormSchema, MenuItemFormSchema, MenuManagePage(), ModulePlaceholderPage() (+2 more)

### Community 62 - "InventoryClient"
Cohesion: 0.14
Nodes (6): createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProviderProps, InventoryClient, fetchInventoryAlertsCached()

### Community 64 - "routes/payroll.ts"
Cohesion: 0.10
Nodes (17): fastify@^5.3.2, AddAdvanceBodySchema, AddDeductionBodySchema, BranchFilterQuerySchema, CreateContractBodySchema, CreatePeriodBodySchema, IdParamsSchema, IsoDateSchema (+9 more)

### Community 65 - "routes/reports.ts"
Cohesion: 0.16
Nodes (13): extractBearerToken(), IsoDateSchema, parseDateRange(), registerReportRoutes(), denyAuth(), resolveScopedBranch(), verifyManagerOrAdmin(), ReportExportQuerySchema (+5 more)

### Community 66 - "services/reports.ts"
Cohesion: 0.11
Nodes (19): createFixture(), makeActors(), SAMPLE_DASHBOARD, TEST_ENV, AttendanceSummaryRow, CogsMarginRow, createSupabaseReportService(), createUserScopedClient() (+11 more)

### Community 67 - "payroll-pages.test.tsx"
Cohesion: 0.12
Nodes (9): PERIOD, SLIP, CreatePeriodInput, PayrollClient, PayrollPeriod, PayrollStatus, Payslip, PayslipLine (+1 more)

### Community 68 - "report-export.ts"
Cohesion: 0.22
Nodes (13): buildCsvBuffer(), buildWorksheetXml(), buildXlsxBuffer(), buildZip(), columnLetter(), crc32(), CRC32_TABLE, escapeCsvCell() (+5 more)

### Community 69 - "rules"
Cohesion: 0.11
Nodes (17): channels, email, telegram, enabled, recipient_env, smtp_host_env, rules, channels (+9 more)

### Community 70 - "services"
Cohesion: 0.08
Nodes (23): driver, driver, internal, networks, edge_net, internal_net, cap_drop, container_name (+15 more)

### Community 71 - "reports/types.ts"
Cohesion: 0.11
Nodes (19): isValidDashboardPayload(), mapStatusToErrorKind(), ReportsContext, AttendanceSummaryRow, BranchOption, CogsMarginRow, ExportReportParams, InventoryVarianceRow (+11 more)

### Community 72 - "db"
Cohesion: 0.12
Nodes (16): command, container_name, environment, image, networks, restart, security_opt, user (+8 more)

### Community 73 - "ref_node_path"
Cohesion: 0.18
Nodes (11): ROOT, main(), record(), results, decodeJwtMeta(), __dirname, extractProjectRefFromUrl(), __filename (+3 more)

### Community 74 - "check-secrets.mjs"
Cohesion: 0.15
Nodes (14): ALLOWED_LOCAL_PG_PLACEHOLDERS, FORBIDDEN_WEB_PATTERNS, IGNORE_DIRS, IGNORE_FILES, main(), resolveMissingGitleaksBehavior(), ROOT, scanContentForSecrets() (+6 more)

### Community 75 - "privacy/types.ts"
Cohesion: 0.28
Nodes (9): ConsentRecord, CreateDataRequestSchema, CURRENT_CONSENT_VERSION, DataRequestKind, DataRequestRecord, DataRequestStatus, DEFAULT_CONSENT_PURPOSE, ResolveDataRequestSchema (+1 more)

### Community 76 - "with"
Cohesion: 0.05
Nodes (44): image, ALLOWED_ORIGINS, APP_ENV, PORT, TRUST_PROXY, jobs, semgrep, trivy (+36 more)

### Community 77 - "supabase-operations-client.ts"
Cohesion: 0.10
Nodes (35): ReceiptPrintViewProps, createAuth(), renderWithProviders(), CachedBranchMenu, openOfflineDb(), QueuedOrderEntry, QueuedOrderItem, OperationsProvider() (+27 more)

### Community 79 - "api"
Cohesion: 0.12
Nodes (16): cap_drop, condition, container_name, depends_on, image, networks, read_only, restart (+8 more)

### Community 82 - "auth"
Cohesion: 0.12
Nodes (16): cap_drop, container_name, depends_on, deploy, image, networks, read_only, restart (+8 more)

### Community 83 - "InventoryPage.tsx"
Cohesion: 0.18
Nodes (12): evaluateStocktakePreview(), formatVnd(), getTodayVietnamIso(), validateReceiveLine(), validateWasteInput(), EMPTY_SNAPSHOT, InventoryPage(), handleReceiveSubmit() (+4 more)

### Community 84 - "run-live-e2e.mjs"
Cohesion: 0.18
Nodes (20): cleanupE2eData(), IMMUTABLE_TRIGGERS, maskEmail(), createAdminClient(), createAnonClient(), provisionE2eFixtures(), randomPassword(), loadLiveEnvFiles() (+12 more)

### Community 85 - "run-db-tests.mjs"
Cohesion: 0.14
Nodes (24): buildPublicRlsAuditSql(), createRunner(), evaluateRlsAuditRows(), isCommandAvailable(), isDockerContainerRunning(), main(), parsePgBool(), parseRlsAuditOutput() (+16 more)

### Community 86 - "caddy"
Cohesion: 0.12
Nodes (16): cap_add, cap_drop, container_name, environment, image, networks, ports, read_only (+8 more)

### Community 87 - "supabase-inventory-client.ts"
Cohesion: 0.07
Nodes (42): ADMIN_VARIANCE_THRESHOLD_VND, calculateWeightedAvgCostVnd(), computeStockAlerts(), ExpiringBatchAlert, LowStockAlert, StockAlertsResult, StocktakePreview, StocktakePreviewLine (+34 more)

### Community 88 - "backup"
Cohesion: 0.15
Nodes (14): build, build, cap_drop, container_name, networks, read_only, restart, security_opt (+6 more)

### Community 89 - "ReportsDashboardPage.tsx"
Cohesion: 0.19
Nodes (20): StatusBanner, StatusBannerSkeleton(), useInventory(), computeStoreStatus(), formatShortDateVN(), formatTimeVN(), isValidUuid(), loadReportTargets() (+12 more)

### Community 90 - "createSupabasePrivacyClient"
Cohesion: 0.23
Nodes (4): createSupabasePrivacyClient(), mapConsent(), mapDataRequest(), mapRetentionRun()

### Community 91 - "lucide-react"
Cohesion: 0.23
Nodes (11): AppShell(), AppShellProps, AuthenticatedShell(), ADMIN_NAV, getPrimaryNavForRole(), getSidebarNavForRole(), MANAGER_NAV, NavItem (+3 more)

### Community 92 - "interval"
Cohesion: 0.49
Nodes (14): healthcheck, healthcheck, healthcheck, healthcheck, healthcheck, interval, retries, start_period (+6 more)

### Community 93 - "environment"
Cohesion: 0.15
Nodes (13): environment, AGE_RECIPIENT, BACKUP_SCHEDULE, OFFSITE_REMOTE, PGDATABASE, PGHOST, PGPASSWORD, PGPORT (+5 more)

### Community 94 - "test-backup-restore.mjs"
Cohesion: 0.21
Nodes (11): assertOk(), createPgRunner(), databaseUrl, encryptAndDecrypt(), hasCmd(), isDockerRunning(), migrationsDir, ROOT (+3 more)

### Community 95 - "storage"
Cohesion: 0.15
Nodes (13): rest, condition, storage, cap_drop, container_name, depends_on, deploy, image (+5 more)

### Community 96 - "environment"
Cohesion: 0.18
Nodes (11): KONG_ADMIN_ACCESS_LOG, KONG_ADMIN_ERROR_LOG, KONG_DATABASE, KONG_DECLARATIVE_CONFIG, KONG_DNS_ORDER, KONG_PLUGINS, KONG_PROXY_ACCESS_LOG, KONG_PROXY_ERROR_LOG (+3 more)

### Community 97 - "environment"
Cohesion: 0.10
Nodes (20): ANON_KEY, DATABASE_URL, FILE_SIZE_LIMIT, FILE_STORAGE_BACKEND_PATH, GLOBAL_S3_BUCKET, PGRST_DB_ANON_ROLE, PGRST_DB_MAX_ROWS, PGRST_DB_POOL (+12 more)

### Community 98 - "vite.config.ts"
Cohesion: 0.17
Nodes (9): @tailwindcss/vite@^4.3.5, vite@^6.3.3, vite-plugin-pwa@^1.3.0, @vitejs/plugin-react@^4.4.1, CONFIG_DIR, @tailwindcss/vite, vite, vite-plugin-pwa (+1 more)

### Community 99 - "createApiPayrollClient"
Cohesion: 0.20
Nodes (3): createApiPayrollClient(), call(), token()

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

### Community 111 - "privacy-context.tsx"
Cohesion: 0.20
Nodes (4): createFallbackPrivacyClient(), PrivacyContext, PrivacyProvider(), PrivacyProviderProps

### Community 112 - "ReportApiError"
Cohesion: 0.45
Nodes (6): createApiReportsClient(), buildQuery(), getAccessToken(), safeFetch(), throwHttpError(), ReportApiError

### Community 113 - "check-bundle.mjs"
Cohesion: 0.21
Nodes (14): ASSETS_DIR, collectRouteOwnAssets(), collectStaticGraph(), computeRouteBudgets(), DIST_DIR, evaluateBundleReport(), FORBIDDEN_PATTERNS, INDEX_HTML (+6 more)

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

### Community 119 - "auth/types.ts"
Cohesion: 0.08
Nodes (17): AuthContextValue, createAuthClientFromSupabase(), createSharedSupabaseClient(), createSupabaseAuthClient(), isAppRole(), isAssuranceLevel(), ActionResult, AppRole (+9 more)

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

### Community 130 - "web/package.json"
Cohesion: 0.22
Nodes (8): @supabase/supabase-js@^2.120.1, @types/react@^19.1.2, @supabase/supabase-js, name, private, type, version, @types/react

### Community 131 - "PwaUpdateBanner.tsx"
Cohesion: 0.43
Nodes (3): PwaRegistration(), PwaUpdateBanner(), PwaUpdateBannerProps

## Knowledge Gaps
- **17 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `devDependencies`, `services/admin-users.ts`, `PwaUpdateBanner.tsx`, `scripts`, `auth-context.tsx`, `api/src/config/env.ts`, `services/payroll.ts`, `security-headers.ts`, `report-metrics.test.ts`, `schedule-rules.ts`, `attendance/types.ts`, `operations-utils.test.ts`, `ManagerSchedulePage.tsx`, `create-first-admin.mjs`, `reports-dashboard-edge-cases.test.tsx`, `routes/payroll.ts`, `services/reports.ts`, `payroll-pages.test.tsx`, `report-export.ts`, `ref_node_path`, `check-secrets.mjs`, `privacy/types.ts`, `supabase-operations-client.ts`, `run-db-tests.mjs`, `supabase-inventory-client.ts`, `vite.config.ts`, `attendance-calc.ts`, `check-bundle.mjs`, `auth/types.ts`?**
  _High betweenness centrality (0.155) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.05668016194331984 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Card` to `web/package.json`, `main.tsx`, `auth-context.tsx`, `report-metrics.ts`, `Card`, `OperationsClient`, `App.tsx`, `attendance/types.ts`, `AttendanceClient`, `Button`, `dependencies`, `ManagerSchedulePage.tsx`, `SchedulingClient`, `StaffAttendancePage.tsx`, `Button`, `MenuManagePage.tsx`, `InventoryClient`, `reports/types.ts`, `InventoryPage.tsx`, `ReportsDashboardPage.tsx`, `lucide-react`, `privacy-context.tsx`?**
  _High betweenness centrality (0.028) - this node is a cross-community bridge._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08377896613190731 - nodes in this community are weakly interconnected._
- **Why does `OperationsClient` connect `OperationsClient` to `App.tsx`, `supabase-operations-client.ts`?**
  _High betweenness centrality (0.022) - this node is a cross-community bridge._
- **Should `verify-reports-colors.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.11692307692307692 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._