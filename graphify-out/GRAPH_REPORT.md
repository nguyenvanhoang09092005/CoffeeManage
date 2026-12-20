# Graph Report - CoffeeManage  (2026-12-20)

## Corpus Check
- 261 files · ~295,760 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 9 file(s) not represented in the graph (top: .example 3, (none) 3, .toml 2)

## Summary
- 2849 nodes · 6403 edges · 145 communities (124 shown, 21 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 93 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `24a452ed`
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
- report-metrics.test.ts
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
- ref_supabase_supabase_js
- dependencies
- ManagerSchedulePage.tsx
- SchedulingClient
- run-realtime-e2e.mjs
- reports-dashboard.test.tsx
- offline-store.ts
- rest
- create-first-admin.mjs
- createAuthClientFor
- makeAuthClient
- StaffAttendancePage.tsx
- environment
- scripts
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
- realtime
- reports/types.ts
- db
- vitest
- user-permission-matrix.ts
- run-stepped-load.mjs
- with
- supabase-operations-client.ts
- reports-context.tsx
- api
- makeAuthClient
- routes/admin-users.ts
- auth
- react
- cashier-menu.test.tsx
- run-db-tests.mjs
- caddy
- supabase-inventory-client.ts
- backup
- ReportsDashboardPage.tsx
- admin-users.test.ts
- RealtimeManager
- interval
- environment
- run-live-e2e.mjs
- storage
- services/payroll.ts
- environment
- payroll-calculator.ts
- createSupabaseReportService
- kong
- attendance-calc.ts
- scripts
- with
- createApiPayrollClient
- environment
- deploy.yml
- env
- volumes
- grafana
- netdata
- environment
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
- auth/types.ts
- web/package.json
- app-settings.ts
- PwaUpdateBanner.tsx
- AuthContextValue
- AdminUserDomainError
- report-metrics.ts
- vite.config.ts
- payroll-pages.test.tsx
- privacy/types.ts
- routes/payroll.test.ts
- AuthClient
- createFallbackOperationsClient
- services/payroll.test.ts

## God Nodes (most connected - your core abstractions)
1. `Card()` - 66 edges
2. `CardContent()` - 66 edges
3. `Button()` - 65 edges
4. `vitest` - 65 edges
5. `CardHeader()` - 64 edges
6. `CardTitle()` - 60 edges
7. `react` - 58 edges
8. `AuthActor` - 50 edges
9. `Input()` - 44 edges
10. `Badge()` - 43 edges

## Surprising Connections (you probably didn't know these)
- `main()` --calls--> `cleanupE2eData()`  [EXTRACTED]
  tests/e2e-live/run-live-e2e.mjs → scripts/cleanup-e2e.mjs
- `main()` --calls--> `cleanupE2eData()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/cleanup-e2e.mjs
- `main()` --calls--> `createAdminClient()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/lib/e2e-fixtures.mjs
- `signInApiClient()` --calls--> `createAnonClient()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/lib/e2e-fixtures.mjs
- `main()` --calls--> `provisionE2eFixtures()`  [EXTRACTED]
  tests/e2e-live/run-realtime-e2e.mjs → scripts/lib/e2e-fixtures.mjs

## Import Cycles
- None detected.

## Communities (145 total, 21 thin omitted)

### Community 0 - "routes/admin-users.ts"
Cohesion: 0.11
Nodes (13): extractBearerToken(), registerAdminUserRoutes(), clearAuthFailures(), denyAuth(), getLockoutKey(), isLockedOut(), pruneFailureTracker(), recordAuthFailure() (+5 more)

### Community 1 - "steps"
Cohesion: 0.06
Nodes (38): DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, REQUIRE_DB_TESTS, SKIP_GITLEAKS, name (+30 more)

### Community 2 - "devDependencies"
Cohesion: 0.15
Nodes (12): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, @testing-library/jest-dom@^6.6.3, @testing-library/react@^16.3.0, @types/react-dom@^19.1.2, jsdom (+4 more)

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
Nodes (27): dependencies, fastify@^5.3.2, @fastify/cors@^11.0.1, @fastify/helmet@^13.0.1, @fastify/rate-limit@^10.2.2, @supabase/supabase-js@^2.49.4, zod@^4.6.7, devDependencies (+19 more)

### Community 7 - "scripts"
Cohesion: 0.10
Nodes (25): description, devDependencies, eslint@^9.25.0, @eslint/js@^9.25.0, eslint-plugin-react-hooks@^5.2.0, globals@^16.0.0, pg@^8.23.1, playwright-core@^1.66.1 (+17 more)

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
Cohesion: 0.09
Nodes (34): AuthContext, INITIAL_STATE, AuthHarness(), createStubAuthClient(), useAuth(), getRoleLabel(), AuthSessionSummary, AuthState (+26 more)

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
Cohesion: 0.11
Nodes (31): BulkImportPanel(), runImport(), EmployeeDetailPanel(), handleDeleteConfirm(), handleLifecycleConfirm(), handleResetPassword(), handleSaveProfile(), runQuickAction() (+23 more)

### Community 24 - "report-metrics.test.ts"
Cohesion: 0.18
Nodes (19): addDaysIso(), computeComparisonRange(), computeDashboardMetrics(), computeDatePresetRange(), diffDaysInclusive(), extractInventoryAlerts(), fetchInventoryAlertsCached(), formatShortDateVN() (+11 more)

### Community 25 - "api/src/config/env.ts"
Cohesion: 0.06
Nodes (37): buildApp(), LOG_REDACT_PATHS, LogDestinationStream, baseConfig, ApiEnv, AppEnvSchema, isValidOrigin(), isValidTrustedProxyEntry() (+29 more)

### Community 26 - "createSupabasePayrollService"
Cohesion: 0.23
Nodes (10): createSupabasePayrollService(), hydratePayslips(), loadBranchMap(), loadLegalParamsForDate(), loadPeriodOrThrow(), loadProfileMap(), mapPeriodSummary(), writeAudit() (+2 more)

### Community 27 - "security-headers.ts"
Cohesion: 0.52
Nodes (5): buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin()

### Community 28 - "Card"
Cohesion: 0.18
Nodes (18): DeltaBadge(), KpiCardsGrid, KpiCardsGridProps, MiniSparkline(), BASE_METRICS, TargetsDialogProps, TopItemsRankingChartProps, computeStoreStatus() (+10 more)

### Community 30 - "registerPayrollRoutes"
Cohesion: 0.18
Nodes (10): extractBearerToken(), registerPayrollRoutes(), denyAuth(), requireAdminAal2(), requireAuthenticated(), requireManagerOrAdminAal2(), requirePayslipViewer(), verifyActiveActor() (+2 more)

### Community 31 - "vietqr.ts"
Cohesion: 0.10
Nodes (21): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), buildVietQrPayload(), crc16Ccitt() (+13 more)

### Community 32 - "schedule-rules.ts"
Cohesion: 0.15
Nodes (16): ApprovedLeaveInput, dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), legalSeverity(), ParsedShift, round2(), ScheduleShiftInput (+8 more)

### Community 35 - "App.tsx"
Cohesion: 0.12
Nodes (31): AccountPage, AdminAuditPage, AdminBranchesPage, AdminPayrollPage, AdminPrivacyPage, AdminSettingsPage, AdminUsersPage, AppShellRouter() (+23 more)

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
Nodes (33): PosNavTabs(), QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView(), buildCloudinaryMenuUrl(), CASH_SHIFT_STATUS_LABELS, formatShortTime(), formatVietnamTime() (+25 more)

### Community 43 - "kong.yml"
Cohesion: 0.09
Nodes (22): acls, consumer, group, allow, hide_credentials, hide_groups_header, consumers, keyauth_credentials (+14 more)

### Community 46 - "ref_supabase_supabase_js"
Cohesion: 0.20
Nodes (14): cleanupE2eData(), IMMUTABLE_TRIGGERS, maskEmail(), main(), record(), results, decodeJwtMeta(), __dirname (+6 more)

### Community 47 - "dependencies"
Cohesion: 0.14
Nodes (14): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.511.0, react@^19.1.0, react-dom@^19.1.0, react-router@^7.18.8, tailwind-merge@^3.7.3 (+6 more)

### Community 48 - "ManagerSchedulePage.tsx"
Cohesion: 0.16
Nodes (15): addDaysToDateKey(), buildVietnamIso(), formatVietnamHm(), getMondayDateKey(), toVietnamDateKey(), makeStubClient(), buildShiftIsoPair(), ManagerSchedulePage() (+7 more)

### Community 49 - "SchedulingClient"
Cohesion: 0.08
Nodes (5): SchedulingContext, SchedulingContextValue, SchedulingProviderProps, useScheduling(), SchedulingClient

### Community 50 - "run-realtime-e2e.mjs"
Cohesion: 0.22
Nodes (12): base32Decode(), generateTotp(), attachTelemetry(), EVIDENCE_DIR, killTree(), loginWeb(), main(), queryDbBaseline() (+4 more)

### Community 51 - "reports-dashboard.test.tsx"
Cohesion: 0.20
Nodes (4): AppShellRouterProps, AuthProfile, ReportsClient, SAMPLE_DATA

### Community 52 - "offline-store.ts"
Cohesion: 0.16
Nodes (7): createIndexedDbOfflineStore(), withStore(), createMemoryOfflineStore(), idbRequest(), openOfflineDb(), QueuedOrderEntry, QueuedOrderItem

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

### Community 59 - "scripts"
Cohesion: 0.10
Nodes (21): scripts, audit:prod, build, check:bundle, check:lhci, check:rls, check:secrets, ci (+13 more)

### Community 60 - "scheduling/types.ts"
Cohesion: 0.11
Nodes (28): COWORKERS, MANAGER_PROFILE, STAFF_PROFILE, availabilityFormSchema, AvailabilityRecord, BranchCoworker, CreateTemplateInput, LeaveKind (+20 more)

### Community 61 - "reports-dashboard-edge-cases.test.tsx"
Cohesion: 0.14
Nodes (11): RevenueTrendChartProps, InventorySnapshot, clearInventoryAlertCache(), DailySeriesPoint, ADMIN_PROFILE, EMPTY_DATA, EMPTY_SNAPSHOT, RICH_DATA (+3 more)

### Community 62 - "InventoryClient"
Cohesion: 0.10
Nodes (11): createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProvider(), InventoryProviderProps, InventoryClient, ADMIN_PROFILE, createAuthClient() (+3 more)

### Community 64 - "Button"
Cohesion: 0.15
Nodes (26): getHomePathForRole(), ActionRequiredListProps, PeakHoursChartProps, TargetsDialog(), Props, State, Card(), CardContent() (+18 more)

### Community 65 - "AuthVerifier"
Cohesion: 0.07
Nodes (26): AdminBranchRouteDeps, BranchIdParamsSchema, CreateBranchBodySchema, extractBearerToken(), registerAdminBranchRoutes(), requireAuth(), UpdateBranchBodySchema, WageRegionSchema (+18 more)

### Community 66 - "services/reports.ts"
Cohesion: 0.07
Nodes (32): BuildAppOptions, extractBearerToken(), IsoDateSchema, parseDateRange(), registerReportRoutes(), denyAuth(), resolveScopedBranch(), verifyManagerOrAdmin() (+24 more)

### Community 67 - "AdminPayrollPage.tsx"
Cohesion: 0.26
Nodes (12): Button(), buttonVariants, useOptionalAdminUsers(), usePayroll(), formatMinutes(), formatVnd(), STATUS_LABEL, AdminPayrollPage() (+4 more)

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
Cohesion: 0.13
Nodes (18): isValidDashboardPayload(), mapStatusToErrorKind(), ReportsContext, useReports(), AttendanceSummaryRow, BranchOption, CogsMarginRow, ExportReportParams (+10 more)

### Community 72 - "db"
Cohesion: 0.12
Nodes (16): command, container_name, environment, image, networks, restart, security_opt, user (+8 more)

### Community 73 - "vitest"
Cohesion: 0.07
Nodes (21): loadApiDotEnv(), LoadDotEnvResult, parseDotEnvContent(), ExtendedAdminUsersDeps, buildInviteEmailContent(), createEmailProvider(), EmailProvider, EmailSendResult (+13 more)

### Community 74 - "user-permission-matrix.ts"
Cohesion: 0.17
Nodes (14): AppRole, ADMIN_MAX_BULK_IMPORT_ROWS, assertActionAllowed(), assertCreateUserPayloadInScope(), assertUpdateUserPayloadInScope(), getBulkImportLimit(), MANAGER_CREATE_ALLOWED_FIELDS, MANAGER_MAX_BULK_IMPORT_ROWS (+6 more)

### Community 75 - "run-stepped-load.mjs"
Cohesion: 0.19
Nodes (16): API_PORT, cleanupTestFixtures(), COOLDOWN_MS, DEFAULT_STAGES, diffStatements(), IMMUTABLE_TRIGGERS, main(), openRealtimeSubscribers() (+8 more)

### Community 76 - "with"
Cohesion: 0.05
Nodes (45): image, ALLOWED_ORIGINS, API_HOST, API_PORT, APP_ENV, TRUST_PROXY, jobs, semgrep (+37 more)

### Community 77 - "supabase-operations-client.ts"
Cohesion: 0.12
Nodes (29): ReceiptPrintViewProps, CachedBranchMenu, InMemoryRealtimeBackend, MockActor, SignedCloudinaryResponse, CashShiftRecord, CashShiftStatus, CreateMenuCategoryInput (+21 more)

### Community 79 - "api"
Cohesion: 0.12
Nodes (16): cap_drop, condition, container_name, depends_on, image, networks, read_only, restart (+8 more)

### Community 81 - "routes/admin-users.ts"
Cohesion: 0.07
Nodes (26): BulkImportBodySchema, CccdSchema, ContractInputSchema, ContractTypeSchema, CreateUserBodySchema, csvCell(), DeleteBodySchema, DeleteQuerySchema (+18 more)

### Community 82 - "auth"
Cohesion: 0.12
Nodes (16): cap_drop, container_name, depends_on, deploy, image, networks, read_only, restart (+8 more)

### Community 83 - "react"
Cohesion: 0.09
Nodes (23): POS_TABS, Alert(), AlertProps, alertVariants, ButtonProps, ConfirmDeleteDialog(), ConfirmDeleteDialogProps, evaluateStocktakePreview() (+15 more)

### Community 84 - "cashier-menu.test.tsx"
Cohesion: 0.11
Nodes (17): AppProps, AuthProvider(), createAuth(), renderWithProviders(), InvoiceProvider, IssueInvoiceInput, IssueInvoiceItem, IssueInvoiceResult (+9 more)

### Community 85 - "run-db-tests.mjs"
Cohesion: 0.06
Nodes (54): buildPublicRlsAuditSql(), createRunner(), evaluateRlsAuditRows(), isCommandAvailable(), isDockerContainerRunning(), main(), parsePgBool(), parseRlsAuditOutput() (+46 more)

### Community 86 - "caddy"
Cohesion: 0.12
Nodes (16): cap_add, cap_drop, container_name, environment, image, networks, ports, read_only (+8 more)

### Community 87 - "supabase-inventory-client.ts"
Cohesion: 0.06
Nodes (46): ADMIN_VARIANCE_THRESHOLD_VND, calculateWeightedAvgCostVnd(), computeStockAlerts(), ExpiringBatchAlert, LowStockAlert, StockAlertsResult, StocktakePreview, StocktakePreviewLine (+38 more)

### Community 88 - "backup"
Cohesion: 0.15
Nodes (14): build, build, cap_drop, container_name, networks, read_only, restart, security_opt (+6 more)

### Community 89 - "ReportsDashboardPage.tsx"
Cohesion: 0.14
Nodes (20): WidgetErrorBoundary, ActionListSkeleton(), ChartCardSkeleton(), KpiGridSkeleton(), StatusBannerSkeleton(), useInventory(), CompareMode, DatePreset (+12 more)

### Community 90 - "admin-users.test.ts"
Cohesion: 0.18
Nodes (10): baseConfig, buildTokens(), createStubAdminService(), createStubAuthVerifier(), recentAuthTs(), setupApp(), staleAuthTs(), AuditRecordInput (+2 more)

### Community 91 - "RealtimeManager"
Cohesion: 0.06
Nodes (36): ADM, BRANCH_KEY_MAP, FAST, FORBIDDEN_REALTIME_TABLES, getDebounceMsForTable(), getQueryKeysForTable(), OPS, resolveDomainTables() (+28 more)

### Community 92 - "interval"
Cohesion: 0.49
Nodes (14): healthcheck, healthcheck, healthcheck, healthcheck, healthcheck, interval, retries, start_period (+6 more)

### Community 93 - "environment"
Cohesion: 0.15
Nodes (13): environment, AGE_RECIPIENT, BACKUP_SCHEDULE, OFFSITE_REMOTE, PGDATABASE, PGHOST, PGPASSWORD, PGPORT (+5 more)

### Community 94 - "run-live-e2e.mjs"
Cohesion: 0.30
Nodes (13): createAdminClient(), createAnonClient(), provisionE2eFixtures(), randomPassword(), assert(), killTree(), main(), record() (+5 more)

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

### Community 99 - "createSupabaseReportService"
Cohesion: 0.21
Nodes (9): createSupabaseReportService(), buildCacheKey(), createUserScopedClient(), pruneCacheIfNeeded(), ReportServiceError, ADMIN_ACTOR, MANAGER_ACTOR, maybeSingleMock (+1 more)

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

### Community 104 - "createApiPayrollClient"
Cohesion: 0.22
Nodes (3): createApiPayrollClient(), call(), token()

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

### Community 112 - "ReportApiError"
Cohesion: 0.45
Nodes (6): createApiReportsClient(), buildQuery(), getAccessToken(), safeFetch(), throwHttpError(), ReportApiError

### Community 113 - "main.tsx"
Cohesion: 0.14
Nodes (12): adminUsersClient, attendanceClient, authClient, env, inventoryClient, operationsClient, payrollClient, privacyClient (+4 more)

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
Nodes (45): AppRole, handleFile(), parseSimpleCsv(), AUDIT_ACTION_LABELS, CONTRACT_TYPE_LABELS, EmployeeDetailPanelProps, ROLE_OPTIONS, STATUS_LABELS (+37 more)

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

### Community 131 - "auth/types.ts"
Cohesion: 0.13
Nodes (7): createAuthClientFromSupabase(), createSharedSupabaseClient(), createSupabaseAuthClient(), isAppRole(), isAssuranceLevel(), AuthStateChangeCallback, MfaState

### Community 132 - "web/package.json"
Cohesion: 0.22
Nodes (8): @supabase/supabase-js@^2.120.1, @types/react@^19.1.2, @supabase/supabase-js, name, private, type, version, @types/react

### Community 133 - "app-settings.ts"
Cohesion: 0.18
Nodes (9): AuditLogQuery, AuditLogRow, createSupabaseAppSettingsService(), loadMap(), resolveDefaultPasswordFromMap(), DEFAULTS, parseBool(), parseIntSetting() (+1 more)

### Community 134 - "PwaUpdateBanner.tsx"
Cohesion: 0.43
Nodes (3): PwaRegistration(), PwaUpdateBanner(), PwaUpdateBannerProps

### Community 136 - "AdminUserDomainError"
Cohesion: 0.28
Nodes (6): AdminUserDomainError, attachExtendedAdminUserMethods(), enforceManagerCreateQuota(), sendInviteForUser(), writeAudit(), assertManagerTargetStaffInBranch()

### Community 137 - "report-metrics.ts"
Cohesion: 0.10
Nodes (22): LEVEL_STYLES, StatusBanner, StatusBannerProps, AUTH_SIGNED_OUT_EVENT, CacheEntry, ClassifiedReportError, classifyReportError(), ComparisonRangeResult (+14 more)

### Community 139 - "vite.config.ts"
Cohesion: 0.17
Nodes (9): @tailwindcss/vite@^4.3.5, vite@^6.3.3, vite-plugin-pwa@^1.3.0, @vitejs/plugin-react@^4.4.1, CONFIG_DIR, @tailwindcss/vite, vite, vite-plugin-pwa (+1 more)

### Community 140 - "payroll-pages.test.tsx"
Cohesion: 0.10
Nodes (12): createFallbackPayrollClient(), PayrollContext, PayrollProvider(), PERIOD, SLIP, CreatePeriodInput, PayrollClient, PayrollPeriod (+4 more)

### Community 141 - "privacy/types.ts"
Cohesion: 0.07
Nodes (18): createFallbackPrivacyClient(), PrivacyContext, PrivacyProvider(), PrivacyProviderProps, createSupabasePrivacyClient(), mapConsent(), mapDataRequest(), mapRetentionRun() (+10 more)

### Community 143 - "routes/payroll.test.ts"
Cohesion: 0.29
Nodes (9): createFakePayrollService(), makeActors(), setup(), TEST_ENV, PayslipDetail, formatMinutesAsHours(), formatVndAscii(), generatePayslipPdf() (+1 more)

### Community 146 - "AuthClient"
Cohesion: 0.12
Nodes (5): App(), unauthClient, AuthProviderProps, AssuranceLevel, AuthClient

## Knowledge Gaps
- **21 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `devDependencies`, `services/admin-users.ts`, `auth/types.ts`, `PwaUpdateBanner.tsx`, `scripts`, `auth-context.tsx`, `payroll-pages.test.tsx`, `privacy/types.ts`, `vite.config.ts`, `routes/payroll.test.ts`, `AuthClient`, `report-metrics.test.ts`, `services/payroll.test.ts`, `api/src/config/env.ts`, `security-headers.ts`, `Card`, `vietqr.ts`, `schedule-rules.ts`, `attendance/types.ts`, `reports-dashboard.test.tsx`, `create-first-admin.mjs`, `scheduling/types.ts`, `reports-dashboard-edge-cases.test.tsx`, `InventoryClient`, `AuthVerifier`, `services/reports.ts`, `report-export.ts`, `user-permission-matrix.ts`, `supabase-operations-client.ts`, `react`, `cashier-menu.test.tsx`, `run-db-tests.mjs`, `supabase-inventory-client.ts`, `admin-users.test.ts`, `RealtimeManager`, `payroll-calculator.ts`, `createSupabaseReportService`, `attendance-calc.ts`, `AdminUsersPage.tsx`?**
  _High betweenness centrality (0.162) - this node is a cross-community bridge._
- **Should `routes/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11051693404634581 - nodes in this community are weakly interconnected._
- **Why does `react` connect `react` to `web/package.json`, `PwaUpdateBanner.tsx`, `report-metrics.ts`, `auth-context.tsx`, `payroll-pages.test.tsx`, `privacy/types.ts`, `Alert`, `Card`, `App.tsx`, `AttendanceClient`, `Button`, `dependencies`, `SchedulingClient`, `StaffAttendancePage.tsx`, `scheduling/types.ts`, `reports-dashboard-edge-cases.test.tsx`, `InventoryClient`, `Button`, `AdminPayrollPage.tsx`, `reports/types.ts`, `cashier-menu.test.tsx`, `ReportsDashboardPage.tsx`, `main.tsx`, `AdminUsersPage.tsx`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.05668016194331984 - nodes in this community are weakly interconnected._
- **Why does `createApiAdminUsersClient()` connect `main.tsx` to `main.tsx`, `AdminUsersPage.tsx`?**
  _High betweenness centrality (0.024) - this node is a cross-community bridge._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06285714285714286 - nodes in this community are weakly interconnected._
- **Should `verify-reports-colors.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.11692307692307692 - nodes in this community are weakly interconnected._