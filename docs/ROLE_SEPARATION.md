# Role separation — plan and route inventory

Request: replace the previous floorplan next task with strict role separation. Preserve floorplan work on backup/before-role-separation-20261221; implement on feat/role-separation.

Workflow: plan → failing authorization tests → implement → verify → progress → small commits. No ponytail shortcuts for auth/RLS/audit/inventory. Existing Supabase RLS/RPC is the server boundary; do not introduce a parallel socket stack.

## Inventory (canonical module keys; every applicable cell has a separate route and screen)
| Module | staff | manager | admin |
|---|---|---|---|
| overview | today's own work | branch KPIs/approvals | system KPIs/branches |
| order | mobile POS | branch supervision + assisted entry | system order history/export |
| kds | barista queue | branch queue supervision | KDS configuration/metrics |
| cashier | cashier own shift/payment | branch close approvals | all shifts/configuration |
| menu | view/sold out | branch editing | system editing |
| floorplan | read/select | branch layout editor | system layout editor |
| users | own profile | branch staff/positions | system users/roles |
| schedule | own shifts/requests | branch scheduling | system scheduling |
| attendance | own punches | branch corrections | system attendance |
| payroll | own payslips | branch hours, no salary permission by default | calculate/approve/export |
| inventory | waste/shortage | branch operations | system stock/suppliers |
| reports | absent | branch reports | system reports/export |
| branches | absent | own branch read only | system CRUD |
| settings | personal preferences | branch settings | system configuration |
| audit | absent | branch safe audit read only | full audit/export |
| privacy | own rights/requests | branch requests | system policies/requests/retention |
| notifications | personal | branch/approvals | system/security |
| account | own security | own security | own security |
| devices | own sessions | own sessions | system devices/kiosk |

Canonical paths: /{role}/{module}; keep Staff /shifts and /payslips as canonical legacy-compatible paths; /staff/schedule and /staff/payroll redirect to them. /account and /privacy redirect to the signed-in role. Existing /manager paths that still exist must reject Admin with 403; redirect only retired aliases, never bypass an active area's guard.

## Implementation sequence
1. Executable role route registry drives route guards, menus, lazy loaders and matrix tests; distinct role shells and screens.
2. Central server policy, DB staff positions + safe scoped reads + denied-route audit; RLS/realtime authorization tests. Keep AAL2 and existing money/inventory transaction invariants.
3. Device/session controls, concurrency, responsive navigation and PWA/Wake Lock; retain current versioned order/layout RPCs and idempotent non-money retry.
4. Full tests/build/DB verification, Playwright viewport and two-device checks, performance report, docs, commits/push/CI. Record unavailable infrastructure truthfully.

## Initial findings
- /staff/* currently allows staff/manager/admin; /manager/* allows manager/admin.
- Admin sidebar links into manager and staff routes. Inventory and reports reuse route screens.
- Supabase Realtime uses database changes and branch broadcast; inspect private topic policies before changing subscriptions.
- Database runner previously blocked by Docker daemon. Never mark SQL/RLS checks passed without a real PostgreSQL run.


## Implemented and reviewable
- 54 separate lazy route entries: Staff 16 (KDS/cashier additionally position-gated), Manager 19, Admin 19. Each area owns its screen modules; validated forms, hooks and services remain shared components.
- Staff: personal overview, POS, dedicated KDS/till, availability-only menu, read-only table canvas, own profile/shifts/attendance/payslips, waste form, privacy requests, notices, preferences/security/sessions.
- Manager: branch overview/actions, order supervision with assisted-entry drawer, priority KDS queue with version check, cash-close approvals, branch menu/layout/staff/schedule/attendance/inventory/reports, hours-only payroll, read-only branch/audit, branch privacy processing and sessions.
- Admin: system overview, paged order history/CSV, per-branch KDS controls and menu editor, system personnel/payroll/branches/audit/privacy, global attendance/schedule/shift and stock views, full layout editor and device/session controls.
- Denied routes audited via a sanitized RPC; API denied endpoints audited with server-verified identity. Unknown registered endpoint families deny by default. Sensitive existing handlers retain AAL2 and row scope.
- Private Supabase broadcast topics use branch RLS; staff workstation mutations have DB triggers. Session registration/limit/revocation/kiosk configuration use RPCs with RLS and server time. No new parallel socket server.
- Identity changes replace query/form state and isolate IndexedDB queue and cart drafts. Money requires online confirmation. Existing order/layout optimistic versions and idempotency remain; editing presence is advisory, server versions resolve conflicts.
- Navigation uses mobile tabs + More, tablet icon rail and desktop sidebar; touch targets, safe-area footer and Wake Lock on KDS/cashier. Service adapters and pages load on demand; Staff does not precache management screens.
- Found and fixed pre-existing 0023 shortage-summary regression: FEFO returns `shortage_qty`; payment looked up `qty_shortage` and returned an empty warning list despite recording shortages.

## Validation record
- PostgreSQL 18 temporary cluster bound to 127.0.0.1:55439 in ignored `tmp/role-separation-pg`; no hosted or production data modified.
- New SQL tests cover role/branch scope, MFA, private topics, unregistered/revoked sessions, limits, IDOR, direct registration, workstation denial and RLS on every public table.
- Playwright synthetic-service UI sweep: Staff 14 generally available screens, Manager/Admin 19 each on iPhone 13, Pixel 7, iPad and desktop; no horizontal overflow/page errors. Dedicated position screens exercised separately. Screenshots include 390/768/1366/1920px; two browser contexts exercise remote-logout UI. Artifacts: `tmp/role-ui/`.
- Final local CI measured initial JS 188.8 KB gzip; heaviest route 259.0 KB; total app 391.1 KB; full-app budget raised from 345 to 400 KB for 54 isolated entries and device/workspace controls. Initial 200 KB and per-route 260 KB budgets retained. Build numbers rechecked in final CI log.

## Remaining acceptance scope (do not call the full original brief complete)
- Live Supabase Auth/Realtime two-device synchronization, presence/optimistic-conflict e2e and throughput/load measurement; mobile LCP under real/throttled 4G. The SQL and synthetic UI suites do not verify those network/server behaviors.
- Remaining workflow refinements: configurable approval/cancel thresholds beyond the implemented discount limit; dedicated global attendance/legal-rule editing UI (parameters remain in `legal_params`); independent kiosk device-to-zone reassignment. Admin order interventions preserve the existing state machine; paid orders require the payment/reversal workflow.
- Kiosk follows the authenticated account's branch and position; independent device-to-zone reassignment is not yet implemented. Browser privacy restrictions can reset the locally stored device identifier.
- Hosted migration/deployment and remote CI result are tracked separately; no live test pass is inferred from local checks.


## Additional management workflows (`0026`)
Admin can export up to 10,000 orders as XLSX (server-side paging, filters, AAL2, audit before file delivery), intervene via the audited/versioned state machine, clone missing menu items between branches and manage suppliers/recipe quantities. Managers may discount unpaid orders within the Admin-configured integer-VND branch limit; concurrent/stale versions fail. Discounts remain applied when line quantities change. Admin reopening creates one linked successor cash shift with the original counted balance, preserving the closed original and idempotent retries. Admin scheduling exposes all-system listing plus branch-specific validated schedule/template editing.

Validation for these workflows: 18/18 dedicated PostgreSQL assertions covering role/MFA, branch scope, server totals, limits, optimistic versions, audit, atomic recipe validation and successor shift invariants; API export tests cover Admin/AAL2 and fail-closed audit errors. New private-broadcast regression test verifies multiple screen subscriptions and sending share one channel without removing another screen's subscription.

Measured public-login LCP before eager login optimization: 2,508 ms at 390px, 150ms latency, 1.6Mbps down, CPU ×4 in local Chrome. This sample missed the 2,500ms target; it is not a measurement of authenticated Staff pages.

After eager login optimization: public `/login` LCP **1,952ms** under the same Chrome network/CPU emulation. It meets the 2.5s target for that public route only. Authenticated Staff live-route LCP is still unmeasured.


## Final local checks
`npm run ci` passed on the final code on the temporary PostgreSQL 18 cluster: lint/typecheck, **370 web / 122 API / 74 script tests**, **651 SQL assertions**, a **54-table RLS audit**, concurrency checks, dependency audit, built-in/gitleaks scan, production build and Staff chunk isolation. Concurrency checks cover atomic paid-order stock deduction, refresh coalescing and 22 guarded write cases. Backup/restore passed for 54 RLS tables plus sentinel. Playwright produced 94 screenshots and passed 208 generally available route/device combinations plus dedicated barista/cashier screens and synthetic two-context remote logout. Local artifacts are in ignored `tmp/`.

Final bundle: **188.8 KB initial JS**, heaviest route **259.0 KB**, total app **391.1 KB** gzip. Static JS for Staff Overview/Order measured about 203/222 KB excluding CSS and initial-only chunks; the <=200 KB target is met by initial JS, not the complete authenticated POS screen.

Follow-up validation is required against the real Supabase Auth/Realtime service before deployment. Migrations are committed for review; no hosted migration or production deployment has been performed. The graph update is AST-only; SQL symbol extraction is unavailable in the installed graphify tree-sitter bundle, so SQL contracts remain documented and tested directly.
