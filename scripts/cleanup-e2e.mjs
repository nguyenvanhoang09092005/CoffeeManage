import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { loadLiveEnvFiles } from './lib/live-env.mjs';

const { Client: PgClient } = pg;

const IMMUTABLE_TRIGGERS = [
  'payments_immutable',
  'cash_shifts_immutable_final',
  'stock_movements_immutable',
  'attendance_punches_immutable',
  'audit_log_immutable',
  'invoices_immutable',
  'stocktakes_immutable_final',
  'consents_immutable',
  'report_refresh_log_immutable',
];

export function maskEmail(email) {
  if (!email || typeof email !== 'string') return '(empty)';
  const atIdx = email.indexOf('@');
  if (atIdx <= 0) return '****';
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  const visible = local.length > 6 ? local.slice(0, 6) : local.slice(0, 4);
  return `${visible}***@${domain}`;
}

export async function cleanupE2eData({ verbose = true } = {}) {
  const { resolved } = loadLiveEnvFiles();
  if (!resolved.supabaseUrl || !resolved.serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for cleanup');
  }

  const admin = createClient(resolved.supabaseUrl, resolved.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const stepErrors = [];

  // 1. Find e2e_ branches
  const { data: branches } = await admin
    .from('branches')
    .select('id, name')
    .ilike('name', 'e2e_%');
  const branchIds = (branches || []).map((b) => b.id);

  // 2. Find e2e_ auth users (STRICTLY email starting with e2e_)
  const e2eAuthUsers = [];
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) {
      if ((u.email || '').toLowerCase().startsWith('e2e_')) {
        e2eAuthUsers.push({ id: u.id, email: u.email });
      }
    }
    if (data.users.length < 200) break;
    page += 1;
  }

  const e2eAuthUserIds = e2eAuthUsers.map((u) => u.id);
  const e2eProfileIds = [...e2eAuthUserIds];

  const { data: e2eProfiles } = await admin
    .from('profiles')
    .select('id')
    .ilike('full_name', 'e2e_%');
  for (const p of e2eProfiles || []) {
    if (!e2eProfileIds.includes(p.id)) e2eProfileIds.push(p.id);
  }

  if (verbose && e2eAuthUsers.length > 0) {
    console.log(`Auth users to delete (${e2eAuthUsers.length}, prefix e2e_ only):`);
    for (const u of e2eAuthUsers) {
      console.log(`  - ${maskEmail(u.email)}`);
    }
  }

  // 3. Use direct Postgres cleanup ONLY if databaseUrl points to the same target host as supabaseUrl
  let usedPg = false;
  let pgEligible = false;
  let triggersVerified = false;
  if (resolved.databaseUrl) {
    try {
      const dbHost = new URL(resolved.databaseUrl).hostname;
      const supaHost = new URL(resolved.supabaseUrl).hostname;
      const isLocalBoth =
        (dbHost === '127.0.0.1' || dbHost === 'localhost') &&
        (supaHost === '127.0.0.1' || supaHost === 'localhost');
      const isRemoteSupabase =
        !isLocalBoth &&
        (dbHost.includes('supabase.co') || dbHost.includes('supabase.com') || dbHost === supaHost);
      pgEligible = isLocalBoth || isRemoteSupabase;
    } catch {
      pgEligible = false;
    }
  }

  if (pgEligible) {
    const isLocalDb =
      resolved.databaseUrl.includes('127.0.0.1') || resolved.databaseUrl.includes('localhost');
    const pgClient = new PgClient({
      connectionString: resolved.databaseUrl,
      ssl: isLocalDb ? false : { rejectUnauthorized: false },
    });
    await pgClient.connect();
    usedPg = true;

    let spIndex = 0;
    const runStep = async (stepName, sql, params = []) => {
      spIndex += 1;
      const sp = `sp_cleanup_${spIndex}`;
      try {
        await pgClient.query(`SAVEPOINT ${sp}`);
        await pgClient.query(sql, params);
        await pgClient.query(`RELEASE SAVEPOINT ${sp}`);
      } catch (err) {
        try {
          await pgClient.query(`ROLLBACK TO SAVEPOINT ${sp}`);
          await pgClient.query(`RELEASE SAVEPOINT ${sp}`);
        } catch {
          // ignore savepoint rollback error
        }
        stepErrors.push({ step: stepName, message: err.message });
        if (verbose) {
          console.warn(`  [step-error] ${stepName}: ${err.message}`);
        }
      }
    };

    try {
      await pgClient.query('BEGIN');
      // Disable triggers ONLY for this single cleanup transaction (auto-resets on COMMIT/ROLLBACK)
      await pgClient.query("SET LOCAL session_replication_role = 'replica'");

      const hasBranches = branchIds.length > 0;
      const hasProfiles = e2eProfileIds.length > 0;

      // Order & payment children (FK order: invoices -> payments -> order_items -> orders -> cash_shifts)
      await runStep(
        'delete:invoices',
        `DELETE FROM public.invoices
         WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
            OR order_id IN (
              SELECT id FROM public.orders
              WHERE table_label ILIKE 'e2e_%'
                 OR ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
                 OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))
            )`,
        [branchIds, e2eProfileIds],
      );
      await runStep(
        'delete:payments',
        `DELETE FROM public.payments
         WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
            OR ($2::uuid[] <> '{}'::uuid[] AND paid_by = ANY($2::uuid[]))
            OR order_id IN (
              SELECT id FROM public.orders
              WHERE table_label ILIKE 'e2e_%'
                 OR ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
                 OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))
            )`,
        [branchIds, e2eProfileIds],
      );
      await runStep(
        'delete:order_items',
        `DELETE FROM public.order_items
         WHERE order_id IN (
           SELECT id FROM public.orders
           WHERE table_label ILIKE 'e2e_%'
              OR ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))
         )
         OR menu_item_id IN (
           SELECT id FROM public.menu_items
           WHERE name ILIKE 'e2e_%'
              OR ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
         )`,
        [branchIds, e2eProfileIds],
      );
      await runStep(
        'delete:orders',
        `DELETE FROM public.orders
         WHERE table_label ILIKE 'e2e_%'
            OR ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
            OR ($2::uuid[] <> '{}'::uuid[] AND (created_by = ANY($2::uuid[]) OR voided_by = ANY($2::uuid[])))`,
        [branchIds, e2eProfileIds],
      );
      if (hasBranches || hasProfiles) {
        await runStep(
          'delete:cash_shifts',
          `DELETE FROM public.cash_shifts
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (opened_by = ANY($2::uuid[]) OR closed_by = ANY($2::uuid[]) OR approved_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
      }

      // Recipes & menu (FK order: recipe_lines -> recipes -> menu_items -> menu_categories)
      await runStep(
        'delete:recipe_lines',
        `DELETE FROM public.recipe_lines
         WHERE recipe_id IN (
           SELECT r.id FROM public.recipes r
           JOIN public.menu_items m ON m.id = r.menu_item_id
           WHERE m.name ILIKE 'e2e_%'
              OR ($1::uuid[] <> '{}'::uuid[] AND (r.branch_id = ANY($1::uuid[]) OR m.branch_id = ANY($1::uuid[])))
         )
         OR ($1::uuid[] <> '{}'::uuid[] AND item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[])))`,
        [branchIds],
      );
      await runStep(
        'delete:recipes',
        `DELETE FROM public.recipes
         WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
            OR menu_item_id IN (
              SELECT id FROM public.menu_items
              WHERE name ILIKE 'e2e_%'
                 OR ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
            )`,
        [branchIds],
      );
      await runStep(
        'delete:menu_items',
        `DELETE FROM public.menu_items
         WHERE name ILIKE 'e2e_%'
            OR ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))`,
        [branchIds],
      );
      if (hasBranches) {
        await runStep(
          'delete:menu_categories',
          `DELETE FROM public.menu_categories WHERE branch_id = ANY($1::uuid[])`,
          [branchIds],
        );
      }

      // Inventory (FK order: stocktake_lines -> stocktakes -> stock_movements -> batches -> po_lines -> purchase_orders -> stock_levels -> unit_conversions -> suppliers -> inventory_items)
      // All inventory detail tables use item_id (verified against information_schema.columns & 0007_inventory.sql)
      if (hasBranches || hasProfiles) {
        await runStep(
          'delete:stocktake_lines',
          `DELETE FROM public.stocktake_lines
           WHERE stocktake_id IN (
             SELECT id FROM public.stocktakes
             WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
                OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))
           )
           OR ($1::uuid[] <> '{}'::uuid[] AND item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:stocktakes',
          `DELETE FROM public.stocktakes
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (created_by = ANY($2::uuid[]) OR approved_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:stock_movements',
          `DELETE FROM public.stock_movements
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($1::uuid[] <> '{}'::uuid[] AND item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[])))
              OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:batches',
          `DELETE FROM public.batches
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($1::uuid[] <> '{}'::uuid[] AND item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[])))`,
          [branchIds],
        );
        await runStep(
          'delete:po_lines',
          `DELETE FROM public.po_lines
           WHERE po_id IN (
             SELECT id FROM public.purchase_orders
             WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
                OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))
           )
           OR ($1::uuid[] <> '{}'::uuid[] AND item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:purchase_orders',
          `DELETE FROM public.purchase_orders
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
      }
      if (hasBranches) {
        await runStep(
          'delete:stock_levels',
          `DELETE FROM public.stock_levels
           WHERE branch_id = ANY($1::uuid[])
              OR item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await runStep(
          'delete:unit_conversions',
          `DELETE FROM public.unit_conversions
           WHERE branch_id = ANY($1::uuid[])
              OR item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await runStep(
          'delete:suppliers',
          `DELETE FROM public.suppliers WHERE branch_id = ANY($1::uuid[])`,
          [branchIds],
        );
        await runStep(
          'delete:inventory_items',
          `DELETE FROM public.inventory_items WHERE branch_id = ANY($1::uuid[])`,
          [branchIds],
        );
      }

      // Attendance & scheduling (FK order: alerts -> attendance_corrections -> attendance_punches -> attendance_days -> shift_swaps -> leave_requests -> shifts -> shift_templates)
      if (hasBranches || hasProfiles) {
        await runStep(
          'delete:alerts',
          `DELETE FROM public.alerts
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR resolved_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:attendance_corrections',
          `DELETE FROM public.attendance_corrections
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR reviewed_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:attendance_punches',
          `DELETE FROM public.attendance_punches
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND user_id = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:attendance_days',
          `DELETE FROM public.attendance_days
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND user_id = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:shift_swaps',
          `DELETE FROM public.shift_swaps
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (requester_id = ANY($2::uuid[]) OR target_user_id = ANY($2::uuid[]) OR reviewed_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:leave_requests',
          `DELETE FROM public.leave_requests
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR reviewed_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:shifts',
          `DELETE FROM public.shifts
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR created_by = ANY($2::uuid[]) OR published_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
      }
      if (hasBranches) {
        await runStep(
          'delete:shift_templates',
          `DELETE FROM public.shift_templates WHERE branch_id = ANY($1::uuid[])`,
          [branchIds],
        );
      }

      // Payroll (FK order: payslip_lines -> payslips -> advances -> deductions -> payroll_periods -> employment_contracts)
      if (hasBranches || hasProfiles) {
        await runStep(
          'delete:payslip_lines',
          `DELETE FROM public.payslip_lines
           WHERE payslip_id IN (
             SELECT id FROM public.payslips
             WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
                OR ($2::uuid[] <> '{}'::uuid[] AND user_id = ANY($2::uuid[]))
           )
           OR ($2::uuid[] <> '{}'::uuid[] AND user_id = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:payslips',
          `DELETE FROM public.payslips
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND user_id = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:advances',
          `DELETE FROM public.advances
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR created_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:deductions',
          `DELETE FROM public.deductions
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR created_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:payroll_periods',
          `DELETE FROM public.payroll_periods
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND created_by = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:employment_contracts',
          `DELETE FROM public.employment_contracts
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR created_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
      }

      // User-owned & auxiliary tables
      if (hasBranches || hasProfiles) {
        await runStep(
          'delete:devices',
          `DELETE FROM public.devices
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND (user_id = ANY($2::uuid[]) OR approved_by = ANY($2::uuid[])))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:availability',
          `DELETE FROM public.availability
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND user_id = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
        await runStep(
          'delete:report_refresh_log',
          `DELETE FROM public.report_refresh_log
           WHERE ($1::uuid[] <> '{}'::uuid[] AND branch_id = ANY($1::uuid[]))
              OR ($2::uuid[] <> '{}'::uuid[] AND triggered_by = ANY($2::uuid[]))`,
          [branchIds, e2eProfileIds],
        );
      }
      if (hasProfiles) {
        await runStep(
          'delete:consents',
          `DELETE FROM public.consents WHERE user_id = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:data_requests',
          `DELETE FROM public.data_requests WHERE user_id = ANY($1::uuid[]) OR handled_by = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:data_retention_runs',
          `DELETE FROM public.data_retention_runs WHERE ran_by = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:idempotency_keys',
          `DELETE FROM public.idempotency_keys WHERE actor_id = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:user_invites',
          `DELETE FROM public.user_invites WHERE user_id = ANY($1::uuid[]) OR invited_by = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:manager_action_requests',
          `DELETE FROM public.manager_action_requests WHERE target_user_id = ANY($1::uuid[]) OR requested_by = ANY($1::uuid[]) OR resolved_by = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:employee_sensitive_profiles',
          `DELETE FROM public.employee_sensitive_profiles WHERE user_id = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:stock_shortages',
          `DELETE FROM public.stock_shortages WHERE created_by = ANY($1::uuid[]) OR resolved_by = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:audit_log',
          `DELETE FROM public.audit_log WHERE actor = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
        await runStep(
          'delete:profiles',
          `DELETE FROM public.profiles WHERE id = ANY($1::uuid[])`,
          [e2eProfileIds],
        );
      }
      if (hasBranches) {
        await runStep(
          'delete:profiles_by_branch',
          `DELETE FROM public.profiles WHERE branch_id = ANY($1::uuid[]) AND full_name ILIKE 'e2e_%'`,
          [branchIds],
        );
        await runStep(
          'delete:branches',
          `DELETE FROM public.branches WHERE id = ANY($1::uuid[])`,
          [branchIds],
        );
      }

      await pgClient.query('COMMIT');

      // Verify session_replication_role returned to 'origin' and all immutable triggers remain enabled
      const roleRes = await pgClient.query(`SHOW session_replication_role`);
      const repRole = roleRes.rows[0]?.session_replication_role;
      const trigRes = await pgClient.query(
        `SELECT tgname, tgenabled
         FROM pg_trigger
         WHERE NOT tgisinternal
           AND tgname = ANY($1::text[])`,
        [IMMUTABLE_TRIGGERS],
      );
      const disabledTrigs = trigRes.rows.filter((r) => r.tgenabled !== 'O');
      triggersVerified = repRole === 'origin' && disabledTrigs.length === 0 && trigRes.rows.length > 0;
      if (verbose) {
        console.log(
          `Triggers verified active: session_replication_role=${repRole}, immutable_triggers=${trigRes.rows.length - disabledTrigs.length}/${trigRes.rows.length} enabled`,
        );
      }
      if (!triggersVerified) {
        throw new Error(
          `Trigger verification failed: role=${repRole}, disabled=${JSON.stringify(disabledTrigs)}`,
        );
      }
    } catch (err) {
      try {
        await pgClient.query('ROLLBACK');
      } catch {
        // ignore rollback error if already committed
      }
      throw err;
    } finally {
      await pgClient.end();
    }
  }

  // 4. Fallback PostgREST cleanup when direct Postgres URL for the live host is not provided
  if (!usedPg && (branchIds.length > 0 || e2eProfileIds.length > 0)) {
    const safeDel = async (table, col, vals) => {
      if (!vals || vals.length === 0) return;
      try {
        const { error } = await admin.from(table).delete().in(col, vals);
        if (error) {
          stepErrors.push({ step: `rest:${table}`, message: error.message });
          if (verbose) console.warn(`  [step-error] rest:${table}: ${error.message}`);
        }
      } catch (err) {
        stepErrors.push({ step: `rest:${table}`, message: err.message });
        if (verbose) console.warn(`  [step-error] rest:${table}: ${err.message}`);
      }
    };
    if (branchIds.length > 0) {
      const { data: menuItems } = await admin.from('menu_items').select('id').in('branch_id', branchIds);
      const mIds = (menuItems || []).map((m) => m.id);
      if (mIds.length > 0) {
        const { data: recs } = await admin.from('recipes').select('id').in('menu_item_id', mIds);
        await safeDel('recipe_lines', 'recipe_id', (recs || []).map((r) => r.id));
        await safeDel('recipes', 'menu_item_id', mIds);
      }
      await safeDel('menu_items', 'branch_id', branchIds);
      await safeDel('menu_categories', 'branch_id', branchIds);
      const { data: sts } = await admin.from('stocktakes').select('id').in('branch_id', branchIds);
      await safeDel('stocktake_lines', 'stocktake_id', (sts || []).map((s) => s.id));
      await safeDel('stocktakes', 'branch_id', branchIds);
      const { data: pos } = await admin.from('purchase_orders').select('id').in('branch_id', branchIds);
      await safeDel('po_lines', 'po_id', (pos || []).map((p) => p.id));
      await safeDel('batches', 'branch_id', branchIds);
      await safeDel('purchase_orders', 'branch_id', branchIds);
      await safeDel('stock_levels', 'branch_id', branchIds);
      await safeDel('unit_conversions', 'branch_id', branchIds);
      await safeDel('suppliers', 'branch_id', branchIds);
      await safeDel('inventory_items', 'branch_id', branchIds);
      await safeDel('alerts', 'branch_id', branchIds);
      await safeDel('attendance_corrections', 'branch_id', branchIds);
      await safeDel('attendance_days', 'branch_id', branchIds);
      await safeDel('shift_swaps', 'branch_id', branchIds);
      await safeDel('leave_requests', 'branch_id', branchIds);
      await safeDel('shifts', 'branch_id', branchIds);
      await safeDel('shift_templates', 'branch_id', branchIds);
      const { data: periods } = await admin.from('payroll_periods').select('id').in('branch_id', branchIds);
      const pIds = (periods || []).map((p) => p.id);
      if (pIds.length > 0) {
        const { data: slips } = await admin.from('payslips').select('id').in('period_id', pIds);
        await safeDel('payslip_lines', 'payslip_id', (slips || []).map((s) => s.id));
        await safeDel('payslips', 'period_id', pIds);
      }
      await safeDel('advances', 'branch_id', branchIds);
      await safeDel('deductions', 'branch_id', branchIds);
      await safeDel('payroll_periods', 'branch_id', branchIds);
    }
    if (e2eProfileIds.length > 0) {
      await safeDel('devices', 'user_id', e2eProfileIds);
      await safeDel('availability', 'user_id', e2eProfileIds);
      await safeDel('employment_contracts', 'user_id', e2eProfileIds);
      await safeDel('advances', 'user_id', e2eProfileIds);
      await safeDel('deductions', 'user_id', e2eProfileIds);
      await safeDel('consents', 'user_id', e2eProfileIds);
      await safeDel('data_requests', 'user_id', e2eProfileIds);
    }
  }

  // 5. Delete e2e_ auth users via Supabase Admin API (STRICTLY prefix e2e_ only)
  let deletedAuthUsers = 0;
  for (const u of e2eAuthUsers) {
    if (!(u.email || '').toLowerCase().startsWith('e2e_')) {
      continue;
    }
    try {
      const { error } = await admin.auth.admin.deleteUser(u.id);
      if (error) {
        stepErrors.push({ step: `deleteUser:${maskEmail(u.email)}`, message: error.message });
        if (verbose) {
          console.warn(`  [step-error] deleteUser ${maskEmail(u.email)}: ${error.message}`);
        }
      } else {
        deletedAuthUsers += 1;
      }
    } catch (err) {
      stepErrors.push({ step: `deleteUser:${maskEmail(u.email)}`, message: err.message });
      if (verbose) {
        console.warn(`  [step-error] deleteUser ${maskEmail(u.email)}: ${err.message}`);
      }
    }
  }

  // Fallback branch deletion if direct PG wasn't used
  if (!usedPg && branchIds.length > 0) {
    try {
      const { error } = await admin.from('branches').delete().in('id', branchIds);
      if (error) {
        stepErrors.push({ step: 'rest:branches', message: error.message });
      }
    } catch (err) {
      stepErrors.push({ step: 'rest:branches', message: err.message });
    }
  }

  // 6. Verify remaining counts = 0
  const { count: remBranches } = await admin
    .from('branches')
    .select('id', { count: 'exact', head: true })
    .ilike('name', 'e2e_%');

  const { count: remProfiles } = await admin
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .ilike('full_name', 'e2e_%');

  const { count: remMenu } = await admin
    .from('menu_items')
    .select('id', { count: 'exact', head: true })
    .ilike('name', 'e2e_%');

  const { count: remOrders } = await admin
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .ilike('table_label', 'e2e_%');

  let remUsers = 0;
  let verifyPage = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page: verifyPage, perPage: 200 });
    if (error) throw error;
    remUsers += data.users.filter((u) => (u.email || '').toLowerCase().startsWith('e2e_')).length;
    if (data.users.length < 200) break;
    verifyPage += 1;
  }

  const remaining = {
    branches: remBranches ?? 0,
    profiles: remProfiles ?? 0,
    authUsers: remUsers,
    menuItems: remMenu ?? 0,
    orders: remOrders ?? 0,
  };
  const totalRemaining = Object.values(remaining).reduce((a, b) => a + b, 0);

  if (verbose) {
    console.log('=== CLEANUP E2E SUMMARY ===');
    console.log(`Deleted: ${deletedAuthUsers} e2e_ auth users, ${branchIds.length} e2e_ branches`);
    console.log(`Step errors: ${stepErrors.length}`);
    console.log(`Remaining e2e_ counts: ${JSON.stringify(remaining)} (total=${totalRemaining})`);
  }

  return {
    deletedUsers: deletedAuthUsers,
    deletedBranches: branchIds.length,
    remaining,
    totalRemaining,
    usedPg,
    triggersVerified,
    stepErrors,
  };
}

const isMain = process.argv[1] && process.argv[1].endsWith('cleanup-e2e.mjs');
if (isMain) {
  cleanupE2eData({ verbose: true })
    .then((res) => {
      process.exit(res.totalRemaining === 0 ? 0 : 1);
    })
    .catch((err) => {
      console.error('Cleanup failed:', err.message);
      process.exit(1);
    });
}
