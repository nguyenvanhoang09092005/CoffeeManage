# Graph Report - CoffeeManage  (2026-12-18)

## Corpus Check
- 129 files · ~111,564 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: .toml 2, .example 1, (none) 1)

## Summary
- 1220 nodes · 2705 edges · 71 communities (57 shown, 14 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 20 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `552eeeb2`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- routes/admin-users.ts
- steps
- web/package.json
- services/admin-users.ts
- api/package.json
- package.json
- check-secrets.mjs
- package.json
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
- CashierPage.tsx
- dependencies
- api/src/config/env.ts
- admin-users.test.ts
- security-headers.ts
- app.ts
- scripts
- vitest
- vietqr.ts
- @vitejs/plugin-react
- OperationsClient
- App.tsx
- scheduling/types.ts
- order-kds-e2e.test.tsx
- media.ts
- attendance/types.ts
- createSupabaseAttendanceClient
- AttendanceClient
- attendance-calc.ts
- AppShell.tsx
- createAuthClientFor
- createFallbackAttendanceClient
- createFallbackOperationsClient
- OfflineStore
- ManagerSchedulePage
- SchedulingClient
- supabase-operations-client.ts
- auth/types.ts
- offline-store.ts
- createAuthClientFromSupabase
- AuthClient
- createAuthClientFor
- AuthContextValue
- createMemoryOfflineStore
- scripts
- supabase-inventory-client.ts
- scheduling/types.ts
- schedule-rules.ts
- InventoryClient
- scheduling-context.tsx
- scripts
- InventoryPage.test.tsx
- offline-store.ts
- ref_zod
- vitest
- test-setup.ts
- engines

## God Nodes (most connected - your core abstractions)
1. `SchedulingClient` - 32 edges
2. `vitest` - 32 edges
3. `OperationsClient` - 31 edges
4. `useAuth()` - 31 edges
5. `Button()` - 31 edges
6. `Card()` - 30 edges
7. `CardContent()` - 30 edges
8. `CardHeader()` - 30 edges
9. `CardTitle()` - 30 edges
10. `ManagerSchedulePage()` - 30 edges

## Surprising Connections (you probably didn't know these)
- `SchedulingContextValue` --references--> `SchedulingClient`  [EXTRACTED]
  apps/web/src/features/scheduling/scheduling-context.tsx → apps/web/src/features/scheduling/types.ts
- `SchedulingProviderProps` --references--> `SchedulingClient`  [EXTRACTED]
  apps/web/src/features/scheduling/scheduling-context.tsx → apps/web/src/features/scheduling/types.ts
- `MockActor` --references--> `AppRole`  [EXTRACTED]
  apps/web/src/features/operations/order-kds-e2e.test.tsx → apps/web/src/auth/types.ts
- `AuthHarness()` --calls--> `useAuth()`  [EXTRACTED]
  apps/web/src/auth/auth-context.test.tsx → apps/web/src/auth/auth-context.tsx
- `RoleHomeRedirect()` --calls--> `useAuth()`  [EXTRACTED]
  apps/web/src/App.tsx → apps/web/src/auth/auth-context.tsx

## Import Cycles
- None detected.

## Communities (71 total, 14 thin omitted)

### Community 0 - "routes/admin-users.ts"
Cohesion: 0.17
Nodes (14): BuildAppOptions, AdminUserRouteDeps, CreateUserBodySchema, extractBearerToken(), isRecentPasswordAuth(), registerAdminUserRoutes(), denyAuth(), requireAdminAal2() (+6 more)

### Community 1 - "steps"
Cohesion: 0.06
Nodes (38): DATABASE_URL, GITHUB_TOKEN, POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, REQUIRE_DB_TESTS, SKIP_GITLEAKS, name (+30 more)

### Community 2 - "web/package.json"
Cohesion: 0.13
Nodes (20): devDependencies, jsdom@^26.1.0, @lhci/cli@^0.15.1, tailwindcss@^4.3.5, @tailwindcss/vite@^4.3.5, @testing-library/react@^16.3.0, @types/react@^19.1.2, @types/react-dom@^19.1.2 (+12 more)

### Community 3 - "services/admin-users.ts"
Cohesion: 0.12
Nodes (12): AppRole, createAdminServicesFromClient(), CreatedUser, createSupabaseAdminClients(), CreateUserInput, decodeVerifiedJwtPayload(), extractAalFromVerifiedJwt(), extractPasswordAuthAtFromVerifiedJwt() (+4 more)

### Community 4 - "api/package.json"
Cohesion: 0.05
Nodes (43): ASSETS_DIR, bundleFiles, DIST_DIR, errors, FORBIDDEN_PATTERNS, INDEX_HTML, initialJsFiles, ALLOWED_LOCAL_PG_PLACEHOLDERS (+35 more)

### Community 5 - "package.json"
Cohesion: 0.06
Nodes (28): compilerOptions, lib, module, moduleResolution, outDir, rootDir, types, extends (+20 more)

### Community 6 - "check-secrets.mjs"
Cohesion: 0.12
Nodes (22): dependencies, fastify@^5.3.2, @fastify/cors@^11.0.1, @fastify/helmet@^13.0.1, @fastify/rate-limit@^10.2.2, @supabase/supabase-js@^2.49.4, zod@^4.6.7, devDependencies (+14 more)

### Community 7 - "package.json"
Cohesion: 0.14
Nodes (18): description, devDependencies, eslint@^9.25.0, @eslint/js@^9.25.0, eslint-plugin-react-hooks@^5.2.0, globals@^16.0.0, typescript@^5.8.3, typescript-eslint@^8.31.0 (+10 more)

### Community 8 - "createSupabaseOperationsClient"
Cohesion: 0.12
Nodes (9): createSupabaseOperationsClient(), loadOrderWithItems(), mapCashShift(), mapCategory(), mapInvoice(), mapMenuItem(), mapOrder(), mapOrderItem() (+1 more)

### Community 9 - "main.tsx"
Cohesion: 0.11
Nodes (17): POSTGRES_DB, POSTGRES_PASSWORD, POSTGRES_USER, interval, retries, test, timeout, container_name (+9 more)

### Community 10 - "main.tsx"
Cohesion: 0.20
Nodes (8): attendanceClient, authClient, env, inventoryClient, operationsClient, rootElement, schedulingClient, supabase

### Community 11 - "auth-context.tsx"
Cohesion: 0.27
Nodes (13): AuthContext, INITIAL_STATE, ChangePasswordSchema, GENERIC_LOGIN_ERROR, GENERIC_MFA_ERROR, GENERIC_PASSWORD_ERROR, LoginSchema, mapLoginErrorToPublicMessage() (+5 more)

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

### Community 23 - "CashierPage.tsx"
Cohesion: 0.06
Nodes (89): useAuth(), getHomePathForRole(), POS_TABS, PosNavTabs(), QrCodeSvg(), QrCodeSvgProps, ReceiptPrintView(), Alert() (+81 more)

### Community 24 - "dependencies"
Cohesion: 0.12
Nodes (16): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, lucide-react@^0.511.0, react@^19.1.0, react-dom@^19.1.0, react-router@^7.18.8, @supabase/supabase-js@^2.120.1 (+8 more)

### Community 25 - "api/src/config/env.ts"
Cohesion: 0.18
Nodes (13): buildApp(), AppEnvSchema, isValidOrigin(), isValidTrustedProxyEntry(), parseApiEnv(), parseTrustProxy(), RawApiEnvSchema, TRUSTED_PROXY_KEYWORDS (+5 more)

### Community 26 - "admin-users.test.ts"
Cohesion: 0.22
Nodes (9): baseConfig, buildTokens(), createStubAdminService(), createStubAuthVerifier(), recentAuthTs(), setupApp(), staleAuthTs(), AuditRecordInput (+1 more)

### Community 27 - "security-headers.ts"
Cohesion: 0.29
Nodes (7): vite@^6.3.3, buildCsp(), buildSecurityHeaders(), extractOrigin(), SecurityHeadersOptions, toWebsocketOrigin(), vite

### Community 28 - "app.ts"
Cohesion: 0.24
Nodes (5): LOG_REDACT_PATHS, LogDestinationStream, baseConfig, ApiEnv, UpstreamAuthError

### Community 29 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, preview, test, typecheck

### Community 30 - "vitest"
Cohesion: 0.43
Nodes (3): PwaRegistration(), PwaUpdateBanner(), PwaUpdateBannerProps

### Community 31 - "vietqr.ts"
Cohesion: 0.10
Nodes (21): ALLOWED_MENU_IMAGE_FORMATS, AllowedMenuImageFormat, ImageValidationResult, MAX_MENU_IMAGE_BYTES, MIME_TO_FORMAT, validateMenuImageFile(), buildVietQrPayload(), crc16Ccitt() (+13 more)

### Community 35 - "App.tsx"
Cohesion: 0.18
Nodes (20): AccountPage, App(), AppShellRouter(), AuthenticatedShell, CashierPage, InventoryPage, KdsPage, LoginPage (+12 more)

### Community 36 - "scheduling/types.ts"
Cohesion: 0.13
Nodes (8): createSupabaseSchedulingClient(), mapAvailability(), mapLeave(), mapShift(), mapSwap(), mapTemplate(), throwIfError(), trimHm()

### Community 37 - "order-kds-e2e.test.tsx"
Cohesion: 0.24
Nodes (8): ReceiptPrintViewProps, createAuthClientFor(), InMemoryRealtimeBackend, MockActor, renderClientView(), InvoiceRecord, OrderRecord, PaymentRecord

### Community 38 - "media.ts"
Cohesion: 0.20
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

### Community 42 - "attendance-calc.ts"
Cohesion: 0.33
Nodes (8): AttendanceCalculationOptions, AttendanceDayCalculation, AttendanceDayStatus, AttendancePunchInput, calculateAttendanceDay(), calculateNightMinutes(), ScheduledShiftWindow, toEpochMs()

### Community 43 - "AppShell.tsx"
Cohesion: 0.26
Nodes (10): getRoleLabel(), AppShell(), AppShellProps, AuthenticatedShell(), ADMIN_NAV, getPrimaryNavForRole(), getSidebarNavForRole(), MANAGER_NAV (+2 more)

### Community 47 - "OfflineStore"
Cohesion: 0.13
Nodes (13): AppShellRouterProps, createAuth(), renderWithProviders(), InvoiceProvider, IssueInvoiceInput, IssueInvoiceItem, IssueInvoiceResult, MockInvoiceProvider (+5 more)

### Community 48 - "ManagerSchedulePage"
Cohesion: 0.16
Nodes (14): addDaysToDateKey(), buildVietnamIso(), formatVietnamHm(), getMondayDateKey(), toVietnamDateKey(), makeStubClient(), buildShiftIsoPair(), ManagerSchedulePage() (+6 more)

### Community 50 - "supabase-operations-client.ts"
Cohesion: 0.19
Nodes (17): SignedCloudinaryResponse, CashShiftRecord, CashShiftStatus, CreateMenuCategoryInput, CreateMenuItemInput, InvoiceStatus, OrderItemRecord, OrderRealtimeEvent (+9 more)

### Community 51 - "auth/types.ts"
Cohesion: 0.16
Nodes (11): AuthHarness(), createStubAuthClient(), AppRole, AssuranceLevel, AuthProfile, AuthSessionSummary, AuthStateChangeCallback, AuthStatus (+3 more)

### Community 52 - "offline-store.ts"
Cohesion: 0.47
Nodes (3): createIndexedDbOfflineStore(), withStore(), idbRequest()

### Community 53 - "createAuthClientFromSupabase"
Cohesion: 0.16
Nodes (6): createAuthClientFromSupabase(), createSharedSupabaseClient(), createSupabaseAuthClient(), isAppRole(), isAssuranceLevel(), MfaState

### Community 56 - "AuthContextValue"
Cohesion: 0.24
Nodes (4): AuthContextValue, ActionResult, AuthState, TotpEnrollmentResult

### Community 58 - "scripts"
Cohesion: 0.33
Nodes (6): scripts, build, dev, start, test, typecheck

### Community 59 - "supabase-inventory-client.ts"
Cohesion: 0.06
Nodes (51): ADMIN_VARIANCE_THRESHOLD_VND, calculateWeightedAvgCostVnd(), computeStockAlerts(), evaluateStocktakePreview(), ExpiringBatchAlert, formatVnd(), getTodayVietnamIso(), LowStockAlert (+43 more)

### Community 60 - "scheduling/types.ts"
Cohesion: 0.12
Nodes (24): COWORKERS, MANAGER_PROFILE, STAFF_PROFILE, availabilityFormSchema, AvailabilityRecord, BranchCoworker, CreateTemplateInput, LeaveKind (+16 more)

### Community 61 - "schedule-rules.ts"
Cohesion: 0.15
Nodes (16): ApprovedLeaveInput, dateKeyToVnMidnightMs(), EvaluateComplianceInput, evaluateUserScheduleCompliance(), legalSeverity(), ParsedShift, round2(), ScheduleShiftInput (+8 more)

### Community 62 - "InventoryClient"
Cohesion: 0.13
Nodes (8): AppProps, createFallbackInventoryClient(), InventoryContext, InventoryContextValue, InventoryProvider(), InventoryProviderProps, useInventory(), InventoryClient

### Community 63 - "scheduling-context.tsx"
Cohesion: 0.14
Nodes (5): createFallbackSchedulingClient(), SchedulingContext, SchedulingContextValue, SchedulingProvider(), SchedulingProviderProps

### Community 64 - "scripts"
Cohesion: 0.14
Nodes (14): scripts, audit:prod, build, check:bundle, check:lhci, check:secrets, ci, dev:api (+6 more)

### Community 65 - "InventoryPage.test.tsx"
Cohesion: 0.24
Nodes (6): AuthProvider(), ADMIN_PROFILE, createAuthClient(), MANAGER_PROFILE, renderPage(), STAFF_PROFILE

### Community 66 - "offline-store.ts"
Cohesion: 0.32
Nodes (7): CachedBranchMenu, openOfflineDb(), QueuedOrderEntry, QueuedOrderItem, MenuCategory, MenuItem, CartLine

### Community 67 - "ref_zod"
Cohesion: 0.33
Nodes (4): AppEnvSchema, parseWebEnv(), WebEnv, WebEnvSchema

### Community 70 - "engines"
Cohesion: 0.67
Nodes (3): engines, node, npm

## Knowledge Gaps
- **14 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `vitest` connect `vitest` to `api/package.json`, `package.json`, `auth-context.tsx`, `api/src/config/env.ts`, `admin-users.test.ts`, `security-headers.ts`, `app.ts`, `vitest`, `vietqr.ts`, `@vitejs/plugin-react`, `App.tsx`, `order-kds-e2e.test.tsx`, `attendance/types.ts`, `attendance-calc.ts`, `OfflineStore`, `auth/types.ts`, `supabase-inventory-client.ts`, `scheduling/types.ts`, `schedule-rules.ts`, `InventoryPage.test.tsx`, `ref_zod`, `test-setup.ts`?**
  _High betweenness centrality (0.169) - this node is a cross-community bridge._
- **Should `steps` be split into smaller, more focused modules?**
  _Cohesion score 0.05668016194331984 - nodes in this community are weakly interconnected._
- **Why does `SchedulingClient` connect `SchedulingClient` to `App.tsx`, `OfflineStore`, `scheduling/types.ts`, `schedule-rules.ts`, `InventoryClient`, `scheduling-context.tsx`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Should `web/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.12857142857142856 - nodes in this community are weakly interconnected._
- **Why does `react` connect `CashierPage.tsx` to `web/package.json`, `App.tsx`, `AttendanceClient`, `main.tsx`, `auth-context.tsx`, `AppShell.tsx`, `OfflineStore`, `dependencies`, `InventoryClient`, `scheduling-context.tsx`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Should `services/admin-users.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11578947368421053 - nodes in this community are weakly interconnected._
- **Should `api/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.05423728813559322 - nodes in this community are weakly interconnected._