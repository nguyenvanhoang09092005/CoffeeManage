# Graph Report - CoffeeManage  (2026-12-18)

## Corpus Check
- 171 files · ~152,500 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: .toml 2, .example 1, (none) 1)

## Summary
- 1657 nodes · 3745 edges · 92 communities (77 shown, 15 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 45 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `d25f1d2a`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- routes/admin-users.ts
- steps
- web/package.json
- services/admin-users.ts
- run-db-tests.mjs
- package.json
- check-secrets.mjs
- vitest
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
- dependencies
- api/src/config/env.ts
- services/payroll.ts
- security-headers.ts
- payroll-pages.test.tsx
- scripts
- registerPayrollRoutes
- vietqr.ts
- @vitejs/plugin-react
- OperationsClient
- App.tsx
- scheduling/types.ts
- InventoryPage.tsx
- media.ts
- supabase-attendance-client.ts
- createSupabaseAttendanceClient
- AttendanceClient
- CashierPage.tsx
- navigation.ts
- createAuthClientFor
- createFallbackAttendanceClient
- createFallbackOperationsClient
- OfflineStore
- ManagerSchedulePage.tsx
- SchedulingClient
- order-kds-e2e.test.tsx
- auth/types.ts
- offline-store.ts
- createAuthClientFromSupabase
- AuthClient
- createAuthClientFor
- AuthContextValue
- StaffAttendancePage.tsx
- OrderPage.tsx
- supabase-inventory-client.ts
- scheduling/types.ts
- schedule-rules.ts
- InventoryClient
- scheduling-context.tsx
- routes/payroll.ts
- routes/reports.ts
- services/reports.ts
- Button
- report-export.ts
- test-setup.ts
- .listSnapshot
- reports/types.ts
- scripts
- check-bundle.mjs
- check-secrets.mjs
- privacy/types.ts
- with
- supabase-operations-client.ts
- reports-context.tsx
- OrderPage
- makeAuthClient
- InventoryPage.tsx
- AppShell.tsx
- createApiPayrollClient
- ci.mjs
- test-inventory-concurrency.mjs
- createStubAuthClient
- check-rls-audit.mjs
- InventoryPage.test.tsx
- PwaUpdateBanner.tsx
- createApiReportsClient
- @testing-library/react

## God Nodes (most connected - your core abstractions)
1. `Button()` - 41 edges
2. `vitest` - 41 edges
3. `Card()` - 40 edges
4. `CardHeader()` - 40 edges
5. `CardTitle()` - 40 edges
6. `CardContent()` - 40 edges
7. `react` - 38 edges
8. `Badge()` - 37 edges
9. `AppShellRouter()` - 34 edges
10. `useAuth()` - 33 edges

## Surprising Connections (you probably didn't know these)
- `AuthHarness()` --calls--> `useAuth()`  [EXTRACTED]
  apps/web/src/auth/auth-context.test.tsx → apps/web/src/auth/auth-context.tsx
- `BuildAppOptions` --references--> `AuthVerifier`  [EXTRACTED]
  apps/api/src/app.ts → apps/api/src/services/admin-users.ts
- `BuildAppOptions` --references--> `PayrollService`  [EXTRACTED]
  apps/api/src/app.ts → apps/api/src/services/payroll.ts
- `BuildAppOptions` --references--> `ReportService`  [EXTRACTED]
  apps/api/src/app.ts → apps/api/src/services/reports.ts
- `buildApp()` --calls--> `registerAdminUserRoutes()`  [EXTRACTED]
  apps/api/src/app.ts → apps/api/src/routes/admin-users.ts

## Import Cycles
- None detected.

## Communities (92 total, 15 thin omitted)

### Community 0 - "routes/admin-users.ts"
Cohesion: 0.17
Nodes (14): CreateUserBodySchema, extractBearerToken(), isRecentPasswordAuth(), registerAdminUserRoutes(), clearAuthFailures(), denyAuth(), getLockoutKey(), isLockedOut() (+6 more)

### Community 1 - "steps"
Cohesion: 0.06
Nodes (38): DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, REQUIRE_DB_TESTS, SKIP_GITLEAKS, name (+30 more)

### Community 2 - "web/package.json"
Cohesion: 0.13
Nodes (20): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, @tailwindcss/vite@^4.3.5, @testing-library/react@^16.3.0, @types/react@^19.1.2, @types/react-dom@^19.1.2 (+12 more)

### Community 3 - "services/admin-users.ts"
Cohesion: 0.08
Nodes (22): baseConfig, buildTokens(), createStubAdminService(), createStubAuthVerifier(), recentAuthTs(), setupApp(), staleAuthTs(), AppRole (+14 more)

### Community 4 - "run-db-tests.mjs"
Cohesion: 0.18
Nodes (16): assertValidDbName(), AUTH_STUB_SQL, buildTestDatabaseUrl(), evaluateSqlTestOutput(), parseExpectedPassCount(), resolveMissingRunnerBehavior(), createRunner(), databaseUrl (+8 more)

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (28): compilerOptions, lib, module, moduleResolution, outDir, rootDir, types, extends (+20 more)

### Community 6 - "check-secrets.mjs"
Cohesion: 0.09
Nodes (28): dependencies, fastify@^5.3.2, @fastify/cors@^11.0.1, @fastify/helmet@^13.0.1, @fastify/rate-limit@^10.2.2, @supabase/supabase-js@^2.49.4, zod@^4.6.7, devDependencies (+20 more)

### Community 7 - "vitest"
Cohesion: 0.10
Nodes (23): description, devDependencies, eslint@^9.25.0, @eslint/js@^9.25.0, eslint-plugin-react-hooks@^5.2.0, globals@^16.0.0, typescript@^5.8.3, typescript-eslint@^8.31.0 (+15 more)

### Community 8 - "createSupabaseOperationsClient"
Cohesion: 0.12
Nodes (9): createSupabaseOperationsClient(), loadOrderWithItems(), mapCashShift(), mapCategory(), mapInvoice(), mapMenuItem(), mapOrder(), mapOrderItem() (+1 more)

### Community 9 - "main.tsx"
Cohesion: 0.11
Nodes (17): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+9 more)

### Community 10 - "main.tsx"
Cohesion: 0.15
Nodes (11): attendanceClient, authClient, env, inventoryClient, operationsClient, payrollClient, privacyClient, reportsClient (+3 more)

### Community 11 - "auth-context.tsx"
Cohesion: 0.24
Nodes (14): AuthContext, INITIAL_STATE, AuthHarness(), ChangePasswordSchema, GENERIC_LOGIN_ERROR, GENERIC_MFA_ERROR, GENERIC_PASSWORD_ERROR, LoginSchema (+6 more)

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
Cohesion: 0.18
Nodes (18): useAuth(), getHomePathForRole(), Card(), CardContent(), CardDescription(), CardHeader(), CardTitle(), Label() (+10 more)

### Community 24 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.511.0, react@^19.1.0, react-dom@^19.1.0, react-router@^7.18.8, @supabase/supabase-js@^2.120.1 (+8 more)

### Community 25 - "api/src/config/env.ts"
Cohesion: 0.11
Nodes (21): buildApp(), BuildAppOptions, LOG_REDACT_PATHS, LogDestinationStream, baseConfig, ApiEnv, AppEnvSchema, isValidOrigin() (+13 more)

### Community 26 - "services/payroll.ts"
Cohesion: 0.05
Nodes (66): createFakePayrollService(), makeActors(), setup(), TEST_ENV, AddAdvanceInput, AddDeductionInput, AdvanceRow, AttendanceDayRow (+58 more)

### Community 27 - "security-headers.ts"
Cohesion: 0.29
Nodes (7): vite@^6.3.3, buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin(), vite

### Community 28 - "payroll-pages.test.tsx"
Cohesion: 0.09
Nodes (12): createFallbackPayrollClient(), PayrollContext, PayrollProvider(), PERIOD, SLIP, CreatePeriodInput, PayrollClient, PayrollPeriod (+4 more)

### Community 29 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, preview, test, typecheck

### Community 30 - "registerPayrollRoutes"
Cohesion: 0.19
Nodes (10): registerPayrollRoutes(), denyAuth(), requireAdminAal2(), requireAdminAal2Reauth(), requireAuthenticated(), requireManagerOrAdminAal2(), requirePayslipViewer(), verifyActiveActor() (+2 more)

### Community 31 - "vietqr.ts"
Cohesion: 0.10
Nodes (21): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), buildVietQrPayload(), crc16Ccitt() (+13 more)

### Community 35 - "App.tsx"
Cohesion: 0.14
Nodes (27): AccountPage, AdminPayrollPage, AdminPrivacyPage, App(), AppShellRouter(), AuthenticatedShell, CashierPage, InventoryPage (+19 more)

### Community 36 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (8): createSupabaseSchedulingClient(), mapAvailability(), mapLeave(), mapShift(), mapSwap(), mapTemplate(), throwIfError(), trimHm()

### Community 37 - "InventoryPage.tsx"
Cohesion: 0.14
Nodes (19): ADMIN_VARIANCE_THRESHOLD_VND, calculateWeightedAvgCostVnd(), computeStockAlerts(), evaluateStocktakePreview(), ExpiringBatchAlert, LowStockAlert, StockAlertsResult, StocktakePreview (+11 more)

### Community 38 - "media.ts"
Cohesion: 0.22
Nodes (13): extractBearerToken(), MediaRouteDeps, registerMediaRoutes(), denyAuth(), requireManagerUp(), SignUploadBodySchema, buildMenuUploadFolder(), CloudinaryConfig (+5 more)

### Community 39 - "supabase-attendance-client.ts"
Cohesion: 0.13
Nodes (11): extensionFromMime(), mapDay(), mapPunch(), ALLOWED_SELFIE_MIMES, AttendanceCorrectionValues, MAX_SELFIE_BYTES, PunchInputSchema, PunchRpcResult (+3 more)

### Community 40 - "createSupabaseAttendanceClient"
Cohesion: 0.17
Nodes (4): createSupabaseAttendanceClient(), mapAlert(), mapCorrection(), mapDevice()

### Community 41 - "AttendanceClient"
Cohesion: 0.08
Nodes (12): AttendanceCalculationOptions, AttendanceDayCalculation, AttendanceDayStatus, AttendancePunchInput, calculateAttendanceDay(), calculateNightMinutes(), PunchKind, ScheduledShiftWindow (+4 more)

### Community 42 - "CashierPage.tsx"
Cohesion: 0.13
Nodes (26): QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView(), Alert(), alertVariants, Button(), buttonVariants, buildCloudinaryMenuUrl() (+18 more)

### Community 43 - "navigation.ts"
Cohesion: 0.40
Nodes (4): ADMIN_NAV, MANAGER_NAV, NavItem, STAFF_TABS

### Community 47 - "OfflineStore"
Cohesion: 0.13
Nodes (13): AppShellRouterProps, createAuth(), renderWithProviders(), InvoiceProvider, IssueInvoiceInput, IssueInvoiceItem, IssueInvoiceResult, MockInvoiceProvider (+5 more)

### Community 48 - "ManagerSchedulePage.tsx"
Cohesion: 0.13
Nodes (20): addDaysToDateKey(), buildVietnamIso(), formatVietnamHm(), getMondayDateKey(), toVietnamDateKey(), makeStubClient(), shiftSaveFormSchema, shiftTemplateSchema (+12 more)

### Community 49 - "SchedulingClient"
Cohesion: 0.08
Nodes (5): SchedulingContext, SchedulingContextValue, SchedulingProviderProps, useScheduling(), SchedulingClient

### Community 50 - "order-kds-e2e.test.tsx"
Cohesion: 0.18
Nodes (13): AuthProvider(), ReceiptPrintViewProps, CachedBranchMenu, createAuthClientFor(), InMemoryRealtimeBackend, renderClientView(), CashShiftRecord, InvoiceRecord (+5 more)

### Community 51 - "auth/types.ts"
Cohesion: 0.22
Nodes (12): createSharedSupabaseClient(), createSupabaseAuthClient(), AppRole, AssuranceLevel, AuthProfile, AuthSessionSummary, AuthStateChangeCallback, AuthStatus (+4 more)

### Community 52 - "offline-store.ts"
Cohesion: 0.16
Nodes (7): createIndexedDbOfflineStore(), withStore(), createMemoryOfflineStore(), idbRequest(), openOfflineDb(), QueuedOrderEntry, QueuedOrderItem

### Community 53 - "createAuthClientFromSupabase"
Cohesion: 0.17
Nodes (3): createAuthClientFromSupabase(), isAppRole(), isAssuranceLevel()

### Community 56 - "AuthContextValue"
Cohesion: 0.28
Nodes (3): AuthContextValue, ActionResult, AuthState

### Community 57 - "StaffAttendancePage.tsx"
Cohesion: 0.10
Nodes (35): Input(), AttendanceContext, useAttendance(), managerProfile, staffProfile, generateRandomDeviceId(), getDefaultDeviceLabel(), getOrCreateLocalDeviceId() (+27 more)

### Community 58 - "OrderPage.tsx"
Cohesion: 0.20
Nodes (14): POS_TABS, PosNavTabs(), AlertDescription(), AlertProps, BadgeProps, ButtonProps, usePrivacy(), cn() (+6 more)

### Community 59 - "supabase-inventory-client.ts"
Cohesion: 0.19
Nodes (17): ApproveStocktakeInput, CreatePurchaseOrderInput, CreateStocktakeInput, InventorySnapshot, PoLineRecord, PoStatus, PurchaseOrderRecord, ReceiveGoodsInput (+9 more)

### Community 60 - "scheduling/types.ts"
Cohesion: 0.14
Nodes (24): COWORKERS, MANAGER_PROFILE, STAFF_PROFILE, availabilityFormSchema, AvailabilityRecord, BranchCoworker, CreateTemplateInput, LeaveKind (+16 more)

### Community 61 - "schedule-rules.ts"
Cohesion: 0.15
Nodes (16): ApprovedLeaveInput, dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), legalSeverity(), ParsedShift, round2(), ScheduleShiftInput (+8 more)

### Community 62 - "InventoryClient"
Cohesion: 0.15
Nodes (5): createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProviderProps, InventoryClient

### Community 64 - "routes/payroll.ts"
Cohesion: 0.11
Nodes (15): AddAdvanceBodySchema, AddDeductionBodySchema, BranchFilterQuerySchema, CreateContractBodySchema, CreatePeriodBodySchema, extractBearerToken(), IdParamsSchema, IsoDateSchema (+7 more)

### Community 65 - "routes/reports.ts"
Cohesion: 0.14
Nodes (16): AdminUserRouteDeps, PayrollRouteDeps, extractBearerToken(), IsoDateSchema, parseDateRange(), registerReportRoutes(), denyAuth(), resolveScopedBranch() (+8 more)

### Community 66 - "services/reports.ts"
Cohesion: 0.11
Nodes (19): createFixture(), makeActors(), SAMPLE_DASHBOARD, TEST_ENV, AttendanceSummaryRow, CogsMarginRow, createSupabaseReportService(), createUserScopedClient() (+11 more)

### Community 67 - "Button"
Cohesion: 0.14
Nodes (19): BarChartDatum, LightweightBarChart(), LightweightBarChartProps, Badge(), badgeVariants, usePayroll(), formatMinutes(), formatVnd() (+11 more)

### Community 68 - "report-export.ts"
Cohesion: 0.22
Nodes (13): buildCsvBuffer(), buildWorksheetXml(), buildXlsxBuffer(), buildZip(), columnLetter(), crc32(), CRC32_TABLE, escapeCsvCell() (+5 more)

### Community 70 - ".listSnapshot"
Cohesion: 0.18
Nodes (10): createSupabaseInventoryClient(), mapBatch(), mapConversion(), mapItem(), mapLevel(), mapMovement(), mapPoLine(), mapStocktakeLine() (+2 more)

### Community 71 - "reports/types.ts"
Cohesion: 0.10
Nodes (17): AppProps, AttendanceSummaryRow, BranchOption, CogsMarginRow, ExportReportParams, InventoryVarianceRow, LaborCostRow, ReconciliationRow (+9 more)

### Community 72 - "scripts"
Cohesion: 0.13
Nodes (15): scripts, audit:prod, build, check:bundle, check:lhci, check:rls, check:secrets, ci (+7 more)

### Community 73 - "check-bundle.mjs"
Cohesion: 0.17
Nodes (8): ASSETS_DIR, bundleFiles, DIST_DIR, errors, FORBIDDEN_PATTERNS, INDEX_HTML, initialJsFiles, configPath

### Community 74 - "check-secrets.mjs"
Cohesion: 0.24
Nodes (11): ALLOWED_LOCAL_PG_PLACEHOLDERS, FORBIDDEN_WEB_PATTERNS, IGNORE_DIRS, IGNORE_FILES, main(), resolveMissingGitleaksBehavior(), ROOT, scanContentForSecrets() (+3 more)

### Community 75 - "privacy/types.ts"
Cohesion: 0.07
Nodes (17): createFallbackPrivacyClient(), PrivacyContext, PrivacyProviderProps, createSupabasePrivacyClient(), mapConsent(), mapDataRequest(), mapRetentionRun(), ConsentRecord (+9 more)

### Community 76 - "with"
Cohesion: 0.05
Nodes (44): image, ALLOWED_ORIGINS, APP_ENV, PORT, TRUST_PROXY, jobs, semgrep, trivy (+36 more)

### Community 77 - "supabase-operations-client.ts"
Cohesion: 0.20
Nodes (16): SignedCloudinaryResponse, CashShiftStatus, CreateMenuCategoryInput, CreateMenuItemInput, InvoiceStatus, OrderItemRecord, OrderRealtimeEvent, OrderStatus (+8 more)

### Community 78 - "reports-context.tsx"
Cohesion: 0.28
Nodes (4): createFallbackReportsClient(), empty(), ReportsContext, ReportsProvider()

### Community 79 - "OrderPage"
Cohesion: 0.24
Nodes (4): createClientKey(), isLikelyNetworkError(), OrderPage(), handleSubmitOrder()

### Community 81 - "InventoryPage.tsx"
Cohesion: 0.20
Nodes (10): useInventory(), formatVnd(), getTodayVietnamIso(), validateReceiveLine(), EMPTY_SNAPSHOT, InventoryPage(), handleReceiveSubmit(), InventoryPageProps (+2 more)

### Community 82 - "AppShell.tsx"
Cohesion: 0.33
Nodes (8): getRoleLabel(), AppShell(), AppShellProps, AuthenticatedShell(), getPrimaryNavForRole(), getSidebarNavForRole(), lucide-react, @tanstack/react-query

### Community 83 - "createApiPayrollClient"
Cohesion: 0.20
Nodes (3): createApiPayrollClient(), call(), token()

### Community 84 - "ci.mjs"
Cohesion: 0.38
Nodes (3): main(), resolveNpmInvocation(), STEPS

### Community 85 - "test-inventory-concurrency.mjs"
Cohesion: 0.67
Nodes (5): runInventoryConcurrencyTest(), runWorker(), sleep(), spawnPsql(), waitForLine()

### Community 87 - "check-rls-audit.mjs"
Cohesion: 0.42
Nodes (8): buildPublicRlsAuditSql(), createRunner(), evaluateRlsAuditRows(), isCommandAvailable(), isDockerContainerRunning(), main(), parsePgBool(), parseRlsAuditOutput()

### Community 88 - "InventoryPage.test.tsx"
Cohesion: 0.29
Nodes (5): ADMIN_PROFILE, createAuthClient(), MANAGER_PROFILE, renderPage(), STAFF_PROFILE

### Community 89 - "PwaUpdateBanner.tsx"
Cohesion: 0.43
Nodes (3): PwaRegistration(), PwaUpdateBanner(), PwaUpdateBannerProps

### Community 90 - "createApiReportsClient"
Cohesion: 0.52
Nodes (3): createApiReportsClient(), buildQuery(), getAccessToken()

## Knowledge Gaps
- **15 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `services/admin-users.ts`, `run-db-tests.mjs`, `auth-context.tsx`, `Card`, `api/src/config/env.ts`, `services/payroll.ts`, `security-headers.ts`, `payroll-pages.test.tsx`, `vietqr.ts`, `@vitejs/plugin-react`, `InventoryPage.tsx`, `AttendanceClient`, `order-kds-e2e.test.tsx`, `StaffAttendancePage.tsx`, `scheduling/types.ts`, `schedule-rules.ts`, `routes/payroll.ts`, `services/reports.ts`, `report-export.ts`, `test-setup.ts`, `reports/types.ts`, `check-bundle.mjs`, `check-secrets.mjs`, `privacy/types.ts`, `ci.mjs`, `check-rls-audit.mjs`, `InventoryPage.test.tsx`, `PwaUpdateBanner.tsx`, `@testing-library/react`?**
  _High betweenness centrality (0.232) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.05668016194331984 - nodes in this community are weakly interconnected._
- **Why does `react` connect `OrderPage.tsx` to `web/package.json`, `main.tsx`, `auth-context.tsx`, `Card`, `dependencies`, `payroll-pages.test.tsx`, `App.tsx`, `CashierPage.tsx`, `OfflineStore`, `ManagerSchedulePage.tsx`, `SchedulingClient`, `StaffAttendancePage.tsx`, `scheduling/types.ts`, `InventoryClient`, `Button`, `privacy/types.ts`, `reports-context.tsx`, `InventoryPage.tsx`, `AppShell.tsx`?**
  _High betweenness centrality (0.048) - this node is a cross-community bridge._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.12857142857142856 - nodes in this community are weakly interconnected._
- **Why does `SchedulingClient` connect `SchedulingClient` to `App.tsx`, `reports/types.ts`, `OfflineStore`, `scheduling/types.ts`, `schedule-rules.ts`?**
  _High betweenness centrality (0.031) - this node is a cross-community bridge._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.08377896613190731 - nodes in this community are weakly interconnected._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._