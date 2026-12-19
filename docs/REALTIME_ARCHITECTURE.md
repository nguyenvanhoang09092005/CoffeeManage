# REALTIME ARCHITECTURE — CoffeeManage

- **Ngày thiết kế:** 2026-12-19
- **Cơ sở đầu vào:** Kết quả kiểm toán Prompt 01 (`docs/audit/{SYSTEM,SUPABASE,SECURITY,API_PERFORMANCE}_BASELINE.md`, `docs/audit/REALTIME_GAP_ANALYSIS.md`) và mã nguồn hiện hành (`apps/web`, `apps/api`, `supabase/migrations/0001..0016`).
- **Phạm vi:** Thiết kế kiến trúc đồng bộ dữ liệu thời gian thực (Real-time Synchronization) tích hợp trực tiếp lên hạ tầng hiện có — **không tạo thành phần trùng lặp**, chưa triển khai code, chưa chạy migration.

---

## 1. Kiến trúc tổng thể (End-to-End Flow)

CoffeeManage giữ nguyên kiến trúc **Hybrid Write Path** đã kiểm chứng (mọi nghiệp vụ ghi quan trọng đi qua Backend API Fastify hoặc PostgreSQL `SECURITY DEFINER` RPC trong transaction có kiểm soát), và bổ sung **Unified Realtime Read-Invalidation Path** qua Supabase Realtime (`postgres_changes`) kết hợp TanStack Query đã có sẵn.

```mermaid
flowchart LR
    A["User Action (POS / KDS / Cashier / Manager / Admin)"] --> B{"Write Path"}
    B -->|"POS / Kho / Chấm công / Lịch"| C["PostgreSQL RPC (SECURITY DEFINER)"]
    B -->|"Lương / Nhân sự / Báo cáo / Cấu hình"| D["Fastify API (apps/api)"]
    D --> C2["PostgreSQL Transaction"]
    C --> C2
    C2 --> E["WAL (wal_level = logical)"]
    E --> F["Supabase Realtime (WALRUS + RLS Check)"]
    F -->|"WSS postgres_changes (JWT scoped)"| G["Centralized Realtime Manager (Tab Leader)"]
    G -->|"BroadcastChannel (Multi-tab)"| H["Tab Followers"]
    G --> I["Event Batching & Debounce Router"]
    H --> I
    I --> J["TanStack Query Cache Invalidation (Targeted Query Keys)"]
    J --> K["Background Refetch (PostgREST / RPC / API)"]
    K --> L["React UI Update"]
```

### Nguyên tắc bất biến (Architectural Invariants)
1. **Write Path không đổi:** Toàn bộ nghiệp vụ tài chính, trừ kho FEFO, tính/duyệt/khóa lương, chuyển trạng thái đơn (`submit_order`, `advance_order`, `pay_and_complete_order`, `close_cash_shift`), chấm công, và quản trị user **vẫn bắt buộc** đi qua Fastify API hoặc PostgreSQL RPC có transaction, lock và `audit_log`. Không ghi trực tiếp bảng nhạy cảm từ client.
2. **Realtime là tín hiệu đồng bộ (Invalidation Signal), không phải nguồn chân lý thay thế Backend:**
   - Mặc định mọi sự kiện `postgres_changes` chỉ kích hoạt **targeted cache invalidation** (refetch lại qua query/RPC chuẩn có đầy đủ join, tính toán và kiểm tra quyền), **tránh** ghép payload thô làm sai lệch UI (như lỗi `RT-P1-04` trên KDS khi fallback `items: []`).
   - Ngoại lệ tối ưu có kiểm soát: chỉ cho phép patch trực tiếp cache (`setQueryData`) khi bảng không có join phụ thuộc và payload đã đủ trường bất biến (ví dụ `orders.status` đã có sẵn `items` trong cache KDS), nhưng vẫn phải fallback về `invalidateQueries` nếu bản ghi chưa tồn tại trong cache.
3. **Không trùng lặp thành phần hiện có:**
   - Tái sử dụng **duy nhất 1 `SupabaseClient`** từ `createSharedSupabaseClient()` (`apps/web/src/auth/supabase-auth-client.ts` khởi tạo tại `apps/web/src/main.tsx`).
   - Tái sử dụng **`@tanstack/react-query` (`^5.108.8`)** đã cài sẵn — **không thêm thư viện WebSocket/state management mới** (ngân sách bundle chỉ còn **4.7 KB gzip** so với trần 300 KB).
   - Thay thế trực tiếp các hàm subscribe rời rạc hiện có (`operationsClient.subscribeBranchOrders`, `schedulingClient.subscribeChanges`) và `setInterval(60_000)` trên `ReportsDashboardPage` bằng Centralized Realtime Manager.

---

## 2. Thiết kế Centralized Realtime Manager (`apps/web/src/realtime/`)

### 2.1 Kiến trúc thành phần & vị trí trong cây React

Hiện tại `apps/web/src/App.tsx:116,130,142` mount **3 `<AuthenticatedShell>` riêng biệt** cho 3 nhóm route (`staff`, `manager`, `admin`), mỗi shell tự tạo `new QueryClient()` (`AuthenticatedShell.tsx:6-17`), gây xóa sạch cache khi chuyển nhóm route (`SYS-P1-01` / `RT-P1-03`).

**Thiết kế nâng cấp cấu trúc Provider (1 instance duy nhất cho toàn phiên đăng nhập):**

```
App (BrowserRouter)
 └─ AuthProvider (client)
     └─ QueryClientProvider (1 singleton QueryClient toàn app, clear cache khi SIGNED_OUT)
         └─ RealtimeProvider (nhận shared `supabase` client + `useAuth()` + `useQueryClient()`)
             └─ Feature Providers (Operations, Attendance, Scheduling, Inventory, Payroll, Reports, AdminUsers, Privacy)
                 └─ Routes (RoleGuard → AppShell → Lazy Pages)
```

> **Lưu ý khi đăng xuất (`SIGNED_OUT`):** Bắt buộc gọi `realtimeManager.disconnectAll()` và `queryClient.clear()` để không bao giờ rò rỉ dữ liệu cache giữa 2 tài khoản dùng chung máy POS/máy tính bảng của quán.

### 2.2 Các module bên trong `apps/web/src/realtime/` (Tổng mục tiêu ≤ 2.5 KB gzip)

| Module | Trách nhiệm chính |
|---|---|
| `realtime-types.ts` | Định nghĩa `RealtimeDomain`, `RealtimeConnectionState`, `RealtimeEventEnvelope`, `SubscriptionDescriptor`. |
| `query-keys.ts` | Factory chuẩn hóa toàn bộ TanStack Query Keys cho mọi module + hàm ánh xạ `(table, eventType, payload) → QueryKey[]`. |
| `realtime-manager.ts` | Lớp lõi **framework-agnostic** (dễ unit test): quản lý shared `SupabaseClient`, Channel Multiplexing, Subscription Registry, Reference Counting, Reconnect/Backoff, Visibility Handling, Event Batching/Debounce. |
| `tab-coordinator.ts` | Điều phối đa tab bằng Web API chuẩn (`BroadcastChannel` + `navigator.locks` có fallback `localStorage` event) để chỉ 1 tab Leader mở WebSocket. |
| `RealtimeProvider.tsx` | React Context gắn vòng đời `RealtimeManager` với `AuthProvider` (role, `branchId`, `userId`, `TOKEN_REFRESHED`, `SIGNED_OUT`), cung cấp hook `useRealtimeDomain(domain)` và `useRealtimeStatus()` (hiển thị badge trạng thái kết nối trên `AppShell`). |

### 2.3 Shared Supabase Client & Token Sync
- `createSharedSupabaseClient()` cấu hình thêm tham số `realtime`:
  ```ts
  realtime: {
    params: { eventsPerSecond: 10 },
    heartbeatIntervalMs: 15_000,
  }
  ```
- Vì `jwt_expiry = 900s` (15 phút), khi `onAuthStateChange` phát `TOKEN_REFRESHED`, `RealtimeProvider` đảm bảo gọi `supabase.realtime.setAuth(session.access_token)` (dù `@supabase/supabase-js` v2 có tự đồng bộ, việc gọi tường minh khi reconnect sau sleep giúp tránh lỗi token cũ trên Safari iOS PWA).

### 2.4 Channel Manager & Multiplexing (Không tạo subscription trùng)
Thay vì mỗi màn hình hoặc mỗi bảng mở 1 channel riêng (gây tràn quota và đụng tên kênh như `RT-P1-02`), hệ thống gom theo **Domain Channel** cố định theo phiên, tối đa **2–3 channels / client** (trên hạn mức 100 channels/connection của Supabase):

| Channel Key (Internal) | Phạm vi (Scope) | Các bảng lắng nghe | Ai đăng ký |
|---|---|---|---|
| `rt:self:${userId}` | Toàn phiên đăng nhập (Always-on) | `profiles` (filter `id=eq.${userId}`), `devices` (filter `user_id=eq.${userId}`) | Mọi role (`staff`, `manager`, `admin`) |
| `rt:ops:${branchId}` | Theo màn hình POS/KDS/Cashier/Menu/Kho | `orders`, `payments`, `cash_shifts`, `invoices`, `menu_items`, `menu_categories`, `stock_levels`, `stock_shortages` | `staff`, `manager`, `admin` (lọc bảng theo màn hình/domain active) |
| `rt:workforce:${branchId}` | Theo màn hình Chấm công / Xếp lịch / Kho nhập-kiểm | `shifts`, `leave_requests`, `shift_swaps`, `attendance_punches`, `attendance_corrections`, `alerts`, `purchase_orders`, `stocktakes` | Theo role & màn hình đang mở |
| `rt:admin:${scope}` | Chỉ Manager / Admin khi ở màn quản trị / báo cáo / lương | `report_refresh_log`, `payroll_periods`, `payslips`, `manager_action_requests`, `profiles` (branch/all) | `manager` (theo `branchId`), `admin` (toàn hệ thống hoặc `branchId` đang chọn) |

> **Chống trùng lặp tên kênh:** Tên channel vật lý được sinh có kiểm soát bởi `RealtimeManager` (không để page tự gọi `supabase.channel(...)`). Khi subscribe lại sau lỗi, `RealtimeManager` chờ `removeChannel` hoàn tất trước khi tạo channel mới hoặc gắn generation token để tránh race condition.

### 2.5 Subscription Registry & Reference Counting
- `RealtimeManager` duy trì `Map<ChannelKey, ManagedChannelEntry>`:
  - `channel`: `RealtimeChannel`
  - `refCount: number` — số consumer (page/hook) đang sử dụng domain này.
  - `consumers: Set<string>` — ID duy nhất của từng mount.
  - `tables: Set<string>` — danh sách bảng đang active.
  - `status: 'IDLE' | 'CONNECTING' | 'SUBSCRIBED' | 'RECONNECTING' | 'ERROR' | 'PAUSED'`
  - `lastEventAt: number`, `lastSyncedAt: number`
- **Acquire (`subscribe(domain, consumerId)`):**
  - Nếu `ChannelKey` đã tồn tại và `SUBSCRIBED`: tăng `refCount`, không mở lại WebSocket, không tạo channel trùng.
  - Nếu chưa tồn tại: tạo channel, gắn listeners, tăng `refCount = 1`.
- **Release (`unsubscribe(domain, consumerId)`):**
  - Giảm `refCount`.
  - Khi `refCount === 0`: đặt **grace period 5 giây** (`graceTimer`) trước khi `removeChannel`. Lý do: khi nhân viên chuyển nhanh giữa `/staff/order` ↔ `/staff/kds` ↔ `/staff/cashier`, channel `rt:ops:${branchId}` không bị đóng rồi mở lại liên tục (tránh lãng phí `Channel Joins / second` và tránh mất event trong tích tắc chuyển trang).

### 2.6 Role-Aware Subscriptions
- Trước khi đăng ký bất kỳ bảng nào, `RealtimeManager` kiểm tra **Role Entitlement Matrix** (định nghĩa trong `docs/REALTIME_DATA_MAPPING.md`):
  - `staff` **không bao giờ** subscribe `report_refresh_log`, `payroll_periods`, `manager_action_requests`, `alerts` (toàn chi nhánh), `purchase_orders`, `stocktakes`, `profiles` (của người khác).
  - `manager` **bắt buộc** gắn `filter: branch_id=eq.${profile.branchId}` và **không bao giờ** subscribe `payslips` (Manager không có quyền xem lương).
  - `admin` có thể chọn lọc theo `selectedBranchId` hoặc bỏ filter `branch_id` cho các màn hình tổng hợp (nhưng vẫn giới hạn bảng và bật debounce cao hơn).
- Khi `profile.role` hoặc `profile.branchId` thay đổi (nhận từ `rt:self:${userId}`), `RealtimeProvider` lập tức `disconnectAll()`, gọi `queryClient.clear()`, và khởi tạo lại subscription theo quyền mới (hoặc `signOut()` nếu `is_active = false` / `deleted_at != null`).

### 2.7 Cleanup, Reconnect & Reconciliation
- **Theo dõi trạng thái callback `.subscribe((status, err) => ...)`:**
  - `SUBSCRIBED`: chuyển state sang `SUBSCRIBED`, reset `retryAttempt = 0`. Nếu đây là lần **reconnect** (tức trước đó từng `RECONNECTING` / `TIMED_OUT` / `CHANNEL_ERROR` / `PAUSED`), lập tức chạy **Catch-up Reconciliation**: `invalidateQueries` cho toàn bộ query key thuộc domain đó để bù mọi event có thể bị rơi trong lúc mất mạng.
  - `TIMED_OUT` / `CHANNEL_ERROR` / `CLOSED` (ngoài ý muốn): chuyển state sang `RECONNECTING`, lên lịch retry theo **Exponential Backoff + Full Jitter**: `min(30_000, 1_000 * 2^attempt) * (0.5 + Math.random() * 0.5)`.
- **Network Events (`window` `online` / `offline`):**
  - `offline`: chuyển status sang `OFFLINE`, tạm dừng retry loop để không spam lỗi console.
  - `online`: gọi `supabase.auth.getSession()` (làm mới JWT nếu cần), kết nối lại các channel đang có `refCount > 0`, và chạy Catch-up Reconciliation sau khi `SUBSCRIBED`.
- **Fallback Polling khi WebSocket lỗi kéo dài:**
  - Nếu reconnect thất bại quá 3 lần liên tiếp (> 15–30s), `RealtimeManager` bật chế độ **Degraded Fallback Polling** (chỉ cho domain P0 như KDS/Cashier với chu kỳ 15s, hiển thị banner *"Kết nối thời gian thực gián đoạn — đang tự đồng bộ mỗi 15 giây"*) và tự tắt ngay khi WebSocket `SUBSCRIBED` trở lại.

### 2.8 Visibility Handling (Tối ưu pin & kết nối trên mobile PWA)
- Lắng nghe `document.addEventListener('visibilitychange', ...)`:
  - **Tab chuyển sang `hidden`:**
    - Không ngắt ngay lập tức (nhân viên có thể chuyển app vài giây). Đặt timer **60 giây** (riêng màn hình KDS có thể đặt cấu hình `keepAliveWhileHidden: false` hoặc 300s nếu chạy kiosk).
    - Sau 60s vẫn `hidden`: tạm dừng (`PAUSED`) các channel không phải `rt:self` để giải phóng kết nối Concurrent Connections trên Supabase và tiết kiệm pin điện thoại.
  - **Tab quay lại `visible`:**
    - Hủy timer pause. Nếu đã `PAUSED` hoặc thời gian ẩn > 15s: kiểm tra session, khôi phục channel, và thực hiện **Catch-up Reconciliation** (`invalidateQueries` với `refetchType: 'active'`).

### 2.9 Multi-Tab Coordination (Điều phối nhiều tab trình duyệt)
Quản lý/Admin thường mở 2–4 tab CoffeeManage cùng lúc (Dashboard + Kho + Xếp lịch + Nhân sự). Nếu mỗi tab tự mở WebSocket riêng, số Concurrent Connections và Message Quota bị nhân lên 3–4 lần.

- **Cơ chế Leader Election (không cần thư viện ngoài):**
  - Dùng **`navigator.locks.request('coffeemanage-rt-leader:' + userId, ...)`** (hỗ trợ rộng rãi trên Chrome/Edge/Safari 15.4+/Firefox) để bầu đúng **1 Tab Leader** giữ kết nối Supabase Realtime WebSocket.
  - Dùng **`BroadcastChannel('coffeemanage-rt-bus:' + userId)`** để đồng bộ 2 chiều:
    - **Follower → Leader:** gửi yêu cầu `ACQUIRE_DOMAIN` / `RELEASE_DOMAIN` (Leader cộng gộp `refCount` toàn trình duyệt).
    - **Leader → Followers:** phát `RT_EVENT_BATCH` (chỉ chứa `{ table, eventType, entityId, branchId, queryKeys }` — **không phát dữ liệu nhạy cảm thô** qua BroadcastChannel) và `RT_STATUS_CHANGE`.
  - **Failover tự động:** Khi Tab Leader đóng hoặc crash, Web Locks API tự giải phóng lock ngay lập tức; một Tab Follower đang chờ `navigator.locks.request` tự động lên làm Leader, mở WebSocket và phát tín hiệu `RECONCILE_ALL` cho các tab còn lại.
  - **Fallback cho môi trường không hỗ trợ `BroadcastChannel`/`navigator.locks`** (ví dụ test jsdom hoặc WebView cũ): tự động hạ cấp về chế độ single-tab trực tiếp (mỗi tab tự quản lý channel của mình).

### 2.10 Event Batching & Debounce
Trong giờ cao điểm, một hành động như `pay_and_complete_order` trong 1 PostgreSQL transaction sẽ phát sinh đồng thời:
- `UPDATE orders`
- `INSERT payments`
- `INSERT invoices` (nếu xuất HĐ)
- `UPDATE stock_levels` (nhiều dòng theo công thức món)
- `INSERT stock_shortages` (nếu thiếu nguyên liệu)

Nếu invalidate ngay lập tức theo từng event, màn hình Thu ngân hoặc Kho sẽ bị refetch 5–10 lần trong 50ms.

**Cơ chế Coalescing Queue trong `RealtimeManager`:**
1. Mỗi event nhận được ánh xạ sang tập `QueryKey` mục tiêu và đẩy vào `pendingInvalidations: Map<SerializedKey, QueryKey>`.
2. Áp dụng **debounce theo mức ưu tiên của domain**:
   - **Realtime tức thì (`150 ms`):** `orders`, `payments`, `cash_shifts`, `invoices` (KDS/POS/Cashier cần phản hồi < 1s).
   - **Vận hành chuẩn (`500 ms`):** `menu_items`, `menu_categories`, `stock_levels`, `stock_shortages`, `shifts`, `leave_requests`, `shift_swaps`, `attendance_punches`, `attendance_corrections`, `alerts`, `devices`.
   - **Quản trị / Báo cáo (`1,500 ms`):** `report_refresh_log`, `payroll_periods`, `payslips`, `profiles`, `manager_action_requests`, `purchase_orders`, `stocktakes`.
3. Khi hết cửa sổ debounce (kèm `maxWait = 2 × debounceMs` để tránh đói cập nhật khi event liên tục), flush 1 lần duy nhất: gọi `queryClient.invalidateQueries({ queryKey, refetchType: 'active' })` cho từng key đã khử trùng lặp.
4. **Chống tự-refetch thừa (Self-mutation Deduplication):** Khi chính tab hiện tại vừa hoàn tất mutation và tự `invalidateQueries` trong `onSuccess`, đánh dấu `lastLocalMutationAt[key] = Date.now()`; nếu event Realtime cho cùng key về trong vòng `< 300 ms` sau mutation cục bộ, bỏ qua lần invalidate trùng đó.

---

## 3. Chiến lược Cache (Cache Strategy)

### 3.1 Đánh giá việc sử dụng TanStack Query
- **Kết luận từ Audit Prompt 01:** `@tanstack/react-query` (`^5.108.8`) **đã có sẵn trong `apps/web/package.json`** (`vendor-query` 10.3 KB gzip) và đang chạy ở 4 trang (`OrderPage`, `KdsPage`, `CashierPage`, `MenuManagePage`).
- **Không cài thêm thư viện cache mới.** Lý do cần di chuyển dần 13 trang còn lại (từ raw `useState + useEffect` sang TanStack Query) là:
  1. Thống nhất 1 cơ chế cache invalidation duy nhất từ `RealtimeManager` (`queryClient.invalidateQueries`), không phải viết 13 event bus thủ công.
  2. Tự động chống race condition (request cũ trả về sau request mới), deduplication khi nhiều component đọc cùng dữ liệu, retry có kiểm soát, và giảm boilerplate code (giúp tiết kiệm bundle size).

### 3.2 Cấu hình `QueryClient` chuẩn
```ts
new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,         // Dữ liệu có Realtime giữ tươi qua invalidation; 30s tránh refetch thừa khi chuyển tab
      gcTime: 5 * 60_000,        // Giữ cache 5 phút trong RAM
      retry: 1,
      refetchOnWindowFocus: false, // Đã do RealtimeManager + Visibility Handling điều phối tập trung, tránh bão request
      refetchOnReconnect: false,   // Đã do RealtimeManager Catch-up Reconciliation xử lý sau khi WS SUBSCRIBED
    },
  },
})
```
> **Quan trọng:** Tắt `refetchOnWindowFocus` và `refetchOnReconnect` mặc định của TanStack Query cho các query đã gắn Realtime, để **RealtimeManager là nhạc trưởng duy nhất** tránh việc trình duyệt vừa bắn refetch từ TanStack Query vừa bắn refetch từ Realtime reconnect cùng lúc. Với các query **không có Realtime** (như `branches`, `app_settings`, `legal_params`), bật `staleTime: 5 * 60_000` và `refetchOnWindowFocus: true`.

### 3.3 Chuẩn hóa Query Keys (Hierarchical Key Factory)
Hiện tại các key đang đặt phẳng (`['cashier-orders', branchId]`, `['kds-orders', branchId]`, `['order-menu', branchId]`, `['menu-items', branchId, 'all']`). Cần chuẩn hóa theo cấu trúc phân cấp `[domain, branchScope, resource, params?]` trong `apps/web/src/realtime/query-keys.ts` để invalidate **chính xác từng nhánh nhỏ**, tuyệt đối **không** gọi `queryClient.invalidateQueries()` (invalidate toàn bộ cache):

```ts
export const qk = {
  pos: {
    all: (branchId: string) => ['pos', branchId] as const,
    kdsOrders: (branchId: string) => ['pos', branchId, 'kds-orders'] as const,
    cashierOrders: (branchId: string) => ['pos', branchId, 'cashier-orders'] as const,
    payments: (branchId: string) => ['pos', branchId, 'payments'] as const,
    invoices: (branchId: string) => ['pos', branchId, 'invoices'] as const,
    cashShifts: (branchId: string) => ['pos', branchId, 'cash-shifts'] as const,
  },
  menu: {
    all: (branchId: string) => ['menu', branchId] as const,
    categories: (branchId: string) => ['menu', branchId, 'categories'] as const,
    items: (branchId: string, scope: 'active' | 'all' = 'all') => ['menu', branchId, 'items', scope] as const,
  },
  inventory: {
    all: (branchId: string) => ['inventory', branchId] as const,
    items: (branchId: string) => ['inventory', branchId, 'items'] as const,
    levels: (branchId: string) => ['inventory', branchId, 'levels'] as const,
    movements: (branchId: string) => ['inventory', branchId, 'movements'] as const,
    shortages: (branchId: string) => ['inventory', branchId, 'shortages'] as const,
    recipes: (branchId: string) => ['inventory', branchId, 'recipes'] as const,
    purchaseOrders: (branchId: string) => ['inventory', branchId, 'purchase-orders'] as const,
    stocktakes: (branchId: string) => ['inventory', branchId, 'stocktakes'] as const,
  },
  attendance: {
    self: (userId: string) => ['attendance', 'self', userId] as const,
    branchPunches: (branchId: string) => ['attendance', branchId, 'punches'] as const,
    branchDays: (branchId: string) => ['attendance', branchId, 'days'] as const,
    corrections: (branchId: string) => ['attendance', branchId, 'corrections'] as const,
    devices: (scope: string) => ['attendance', scope, 'devices'] as const,
    alerts: (branchId: string) => ['attendance', branchId, 'alerts'] as const,
  },
  scheduling: {
    shifts: (branchId: string) => ['scheduling', branchId, 'shifts'] as const,
    leaves: (branchId: string) => ['scheduling', branchId, 'leaves'] as const,
    swaps: (branchId: string) => ['scheduling', branchId, 'swaps'] as const,
    templates: (branchId: string) => ['scheduling', branchId, 'templates'] as const,
  },
  payroll: {
    periods: (branchId: string | 'all') => ['payroll', branchId, 'periods'] as const,
    periodDetail: (periodId: string) => ['payroll', 'period', periodId] as const,
    myPayslips: (userId: string) => ['payroll', 'my-payslips', userId] as const,
  },
  admin: {
    users: (branchId: string | 'all') => ['admin', branchId, 'users'] as const,
    actionRequests: (branchId: string | 'all') => ['admin', branchId, 'action-requests'] as const,
    branches: () => ['admin', 'branches'] as const,
    settings: () => ['admin', 'settings'] as const,
    audit: () => ['admin', 'audit'] as const,
  },
  reports: {
    summary: (branchId: string | 'all', rangeKey: string) => ['reports', branchId, 'summary', rangeKey] as const,
    summaryPrefix: (branchId: string | 'all') => ['reports', branchId, 'summary'] as const,
    liveKpi: (branchId: string | 'all') => ['reports', branchId, 'live-kpi'] as const,
  },
} as const;
```

Chi tiết ánh xạ từng bảng & event → Query Key được mô tả đầy đủ trong `docs/REALTIME_DATA_MAPPING.md`.

---

## 4. Kiến trúc Dashboard & Materialized Views (`reporting.*`)

### 4.1 Vấn đề hiện tại (từ Audit `DB-P1-03`, `PERF-P1-04`, `PERF-P2-03`)
1. `app.refresh_all_report_mvs()` (`0009_reports.sql:380-412`) dùng `REFRESH MATERIALIZED VIEW` **không có `CONCURRENTLY`** (giữ `ACCESS EXCLUSIVE` lock chặn mọi query đọc báo cáo trong lúc refresh) và refresh **toàn bộ 9 MV tuần tự** kể cả khi chỉ có 1 đơn hàng mới.
2. Chỉ refresh khi `close_cash_shift` hoặc bấm nút thủ công `POST /reports/refresh` → dashboard "Hôm nay" bị đóng băng suốt cả ca.
3. `ReportsDashboardPage` đang dùng `setInterval(60_000)` bắn 10 RPC/phút kể cả khi dữ liệu MV chưa đổi.

### 4.2 Kiến trúc cập nhật Báo cáo 3 tầng (Tiered Refresh + Live Delta)

**Tuyệt đối KHÔNG refresh toàn bộ 9 MV sau mỗi event `orders`/`payments`.** Thay vào đó tách thành 3 tầng:

```mermaid
flowchart TD
    E1["Thanh toán / Đơn hàng / Thiếu kho (Realtime)"] --> T1["Tầng 1: Live KPI Today (Direct Indexed Query / 1 RPC nhẹ)"]
    T1 -->|"Debounce 2-5s khi đang mở Dashboard 'Hôm nay'"| UI1["KPI Cards Hôm nay + Cảnh báo Stock Shortages"]

    Cron1["Scheduler 3-5 phút (giờ mở cửa 06:00-23:30) + close_cash_shift"] --> T2["Tầng 2: Fast MVs (CONCURRENTLY)"]
    T2 --> MV1["mv_revenue_daily, mv_revenue_hourly, mv_revenue_by_category, mv_top_items, mv_cogs_margin_daily, mv_invoice_reconciliation_daily"]
    MV1 --> LOG["INSERT public.report_refresh_log (scope='fast')"]

    Cron2["Scheduler 30 phút + Khóa lương / Duyệt kiểm kê / Chốt công"] --> T3["Tầng 3: Slow MVs (CONCURRENTLY)"]
    T3 --> MV2["mv_labor_cost_monthly, mv_inventory_variance_daily, mv_attendance_summary_daily"]
    MV2 --> LOG2["INSERT public.report_refresh_log (scope='slow')"]

    LOG --> RT["Supabase Realtime (report_refresh_log)"]
    LOG2 --> RT
    RT -->|"Invalidate qk.reports.summaryPrefix(branchId)"| UI2["Dashboard Charts & Tables (1 RPC gộp)"]
```

#### Chi tiết triển khai từng tầng:
1. **Bật `REFRESH MATERIALIZED VIEW CONCURRENTLY` cho cả 9 MV:**
   - Bổ sung `CREATE UNIQUE INDEX` tương ứng cho từng MV (ví dụ `(branch_id, report_date)` cho `mv_revenue_daily`, `(branch_id, report_date, hour_vn)` cho `mv_revenue_hourly`, v.v.) để không bao giờ block query đọc từ Admin/Manager trong lúc refresh.
2. **Cơ chế Anti-Stampede & Dirty Flag:**
   - Thêm bảng/cột trạng thái hoặc kiểm tra `pg_try_advisory_lock(hashtext('refresh_report_mvs_fast'))` để đảm bảo tại một thời điểm chỉ có đúng 1 job refresh chạy; nếu job khác đang chạy thì bỏ qua (tránh chồng chéo lock/CPU).
   - Trước khi refresh Fast MVs theo lịch 3–5 phút, kiểm tra nhanh xem có phát sinh `payments`/`orders`/`stock_movements` mới kể từ `max(refreshed_at)` trong `report_refresh_log` hay không (dirty check). Nếu quán vắng không có giao dịch mới → **skip refresh hoàn toàn** (0 CPU, 0 Realtime message).
3. **Tầng 1 — Live KPI "Hôm nay" (Incremental / Direct Query):**
   - Với preset **"Hôm nay"** trên Dashboard, tách riêng 1 RPC siêu nhẹ (`report_live_today_kpi(p_branch_id)`) truy vấn trực tiếp trên bảng `orders`/`payments`/`stock_shortages` có sẵn index `(branch_id, created_at)` chỉ trong phạm vi ngày hôm nay (vài chục đến vài trăm dòng) → thời gian thực thi < 5 ms.
   - Khi đang mở Dashboard preset "Hôm nay", lắng nghe `payments` / `stock_shortages` (debounce **3,000 ms**) để chỉ invalidate `qk.reports.liveKpi(branchId)`, giúp chủ quán thấy doanh thu hôm nay và cảnh báo thiếu kho cập nhật gần như tức thời mà **không cần refresh MV**.
4. **Tầng 2 & 3 — Báo cáo lịch sử & biểu đồ chi tiết (qua `report_refresh_log`):**
   - Gỡ bỏ `setInterval(60_000)` trên `ReportsDashboardPage`.
   - Khi Fast/Slow MV refresh xong và ghi 1 dòng vào `public.report_refresh_log`, Supabase Realtime đẩy sự kiện `INSERT` (đã qua RLS admin/manager) → `RealtimeManager` debounce 1.5s rồi invalidate `qk.reports.summaryPrefix(branchId)`.
   - Gộp 9 RPC hiện tại trong `GET /reports/summary` thành 1 RPC tổng hợp (`PERF-P1-04`) để giảm 10x số kết nối PostgREST mỗi lần dashboard refetch.
   - Với **Self-host VPS**: chạy cron nhẹ qua `pg_cron` (nếu cài extension) hoặc container `backup`/worker gọi `psql` mỗi 5 phút. Với **Supabase Cloud**: dùng `pg_cron` tích hợp sẵn.

---

## 5. Ngân sách tài nguyên & giới hạn kỹ thuật

| Ràng buộc | Baseline hiện tại | Mục tiêu sau kiến trúc Realtime | Biện pháp kiểm soát |
|---|---|---|---|
| **Web Bundle Total (gzip)** | 295.3 KB / 300 KB (dư 4.7 KB) | ≤ 298 KB / 300 KB | Không cài lib ngoài; `realtime/` ≤ 2.5 KB gzip; gỡ boilerplate `useState`/`useEffect` ở các page khi chuyển sang TanStack Query để hoàn lại 2–4 KB. |
| **Channels / Client** | 1–2 (rời rạc, dễ trùng) | Tối đa **2–3 channels** / trình duyệt (nhờ Multi-tab Leader + Domain Multiplexing) | Hạn mức Supabase là 100 channels/connection; luôn giữ dưới 5%. |
| **Concurrent Connections (50 thiết bị, 2 tab/quản lý)** | ~10–15 | **≤ 55 connections** (nhờ Multi-tab Leader + Visibility Pause sau 60s) | Dư địa lớn trên Pro (10,000) và Self-host (512 MB RAM). |
| **Realtime Messages / tháng (1 quán, ~300 đơn/ngày)** | ~15k msg/tháng | **~120k – 250k msg/tháng / quán** | Lọc chặt `branch_id`, chỉ bật 21/49 bảng, không bật `audit_log` mặc định; Pro Plan bao gồm 5M msg/tháng (đủ ~20–24 quán trước khi phát sinh phí vượt mức \$2.50/1M msg). |
| **KDS End-to-End Latency** | 721 ms | **< 800 ms** (p95 < 1,200 ms) | Debounce 150 ms + loại bỏ extra REST round-trip dư thừa trên KDS. |
