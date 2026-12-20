# Remove Recent Reauthentication Requirement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Allow authenticated AAL2 admins/managers to complete permitted writes after any session age, while requiring an explicit shared confirmation dialog for deletes.

**Architecture:** Keep authentication, role checks, AAL2, RLS, audit, and domain validation intact. Remove only the five-minute password-auth timestamp gate from admin writes and payroll approval/locking. Add a small accessible React dialog and use it for employee and branch deletes.

**Tech Stack:** Fastify, TypeScript, Vitest, React, Testing Library, Supabase clients.

**Spec:** User-provided CoffeeManage request, Giai đoạn 1.

## Global Constraints

- Preserve role checks, AAL2 checks, RLS, audit, payment, inventory, and payroll domain rules.
- Delete confirmation must be Vietnamese, cancellable, and must not request a password or re-login.
- Do not log tokens, passwords, or personal data.
- Use integer VND and existing project schemas.

---

### Task 1: Remove the five-minute gate from API writes

**Files:**
- Modify: `apps/api/src/routes/admin-users.ts`
- Modify: `apps/api/src/routes/payroll.ts`
- Test: `apps/api/src/routes/admin-users.test.ts`
- Test: `apps/api/src/routes/payroll.test.ts`

- [x] Update tests so stale or absent password-auth timestamps still allow permitted writes, while staff and AAL1 requests remain 403.
- [x] Run the focused API tests and verify the old `REAUTH_REQUIRED` assertions fail.
- [x] Remove the timestamp gate from admin write/delete prehandlers and payroll approve/lock prehandlers; keep authentication, role, AAL2, lockout, and service validation.
- [x] Run focused API tests and then the API workspace test suite.

### Task 2: Add and use a shared delete confirmation dialog

**Files:**
- Create: `apps/web/src/components/ui/ConfirmDeleteDialog.tsx`
- Modify: `apps/web/src/components/admin/EmployeeDetailPanel.tsx`
- Modify: `apps/web/src/pages/AdminBranchesPage.tsx`
- Test: `apps/web/src/components/ui/ConfirmDeleteDialog.test.tsx`

- [x] Write a test proving cancel does not invoke deletion and confirm invokes it once.
- [x] Run the test to verify the shared component is missing.
- [x] Implement the accessible dialog with cancel/delete actions and optional children for hard-delete email confirmation.
- [x] Replace employee and branch delete confirmation paths with the component; retain hard-delete email matching and existing API checks.
- [x] Run focused web tests and the web workspace test suite.

### Task 3: Remove obsolete payroll reauthentication UI

**Files:**
- Modify: `apps/web/src/features/payroll/types.ts`
- Modify: `apps/web/src/features/payroll/api-payroll-client.ts`
- Modify: `apps/web/src/features/payroll/payroll-context.tsx`
- Modify: `apps/web/src/pages/AdminPayrollPage.tsx`
- Modify: `apps/web/src/features/payroll/payroll-pages.test.tsx`

- [x] Change the test to verify approval calls the API directly after clicking confirm, with no password/TOTP form.
- [x] Run the test to verify it fails against the current reauthentication UI.
- [x] Remove the client reauthentication method and render a simple approval/lock confirmation action.
- [x] Run web tests, typecheck, lint, and build.

### Task 4: Document and verify the phase

**Files:**
- Create: `docs/PHASE1_REAUTH_DELETE_REPORT.md`
- Modify: `docs/PROGRESS.md`

- [x] Record changed files, tests, and remaining infrastructure-dependent work.
- [x] Run the required verification commands and inspect `git diff`.
- [x] Commit only the phase files with a focused message.
- [x] Run `graphify update .` and record the next task.
