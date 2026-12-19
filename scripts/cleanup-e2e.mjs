import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { loadLiveEnvFiles } from './lib/live-env.mjs';

const { Client: PgClient } = pg;

export async function cleanupE2eData({ verbose = true } = {}) {
  const { resolved } = loadLiveEnvFiles();
  if (!resolved.supabaseUrl || !resolved.serviceRoleKey) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for cleanup');
  }

  const admin = createClient(resolved.supabaseUrl, resolved.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Find e2e_ branches
  const { data: branches } = await admin
    .from('branches')
    .select('id, name')
    .ilike('name', 'e2e_%');
  const branchIds = (branches || []).map((b) => b.id);

  // 2. Find e2e_ auth users
  const e2eUserIds = [];
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) {
      if ((u.email || '').toLowerCase().startsWith('e2e_')) {
        e2eUserIds.push(u.id);
      }
    }
    if (data.users.length < 200) break;
    page += 1;
  }

  const { data: e2eProfiles } = await admin
    .from('profiles')
    .select('id')
    .ilike('full_name', 'e2e_%');
  for (const p of e2eProfiles || []) {
    if (!e2eUserIds.includes(p.id)) e2eUserIds.push(p.id);
  }

  // 3. Use direct Postgres cleanup ONLY if databaseUrl points to the same target host as supabaseUrl
  // (e.g., LIVE_DATABASE_URL for Supabase Cloud, or local DATABASE_URL when testing local Supabase).
  let usedPg = false;
  let pgEligible = false;
  if (resolved.databaseUrl) {
    try {
      const dbHost = new URL(resolved.databaseUrl).hostname;
      const supaHost = new URL(resolved.supabaseUrl).hostname;
      const isLocalBoth =
        (dbHost === '127.0.0.1' || dbHost === 'localhost') &&
        (supaHost === '127.0.0.1' || supaHost === 'localhost');
      const isRemoteSupabase =
        !isLocalBoth && (dbHost.includes('supabase.co') || dbHost.includes('supabase.com') || dbHost === supaHost);
      pgEligible = isLocalBoth || isRemoteSupabase;
    } catch {
      pgEligible = false;
    }
  }

  if (pgEligible && (branchIds.length > 0 || e2eUserIds.length > 0)) {
    const isLocalDb = resolved.databaseUrl.includes('127.0.0.1') || resolved.databaseUrl.includes('localhost');
    const pgClient = new PgClient({
      connectionString: resolved.databaseUrl,
      ssl: isLocalDb ? false : { rejectUnauthorized: false },
    });
    await pgClient.connect();
    usedPg = true;
    try {
      await pgClient.query('BEGIN');
      await pgClient.query("SET LOCAL session_replication_role = 'replica'");

      if (branchIds.length > 0) {
        await pgClient.query(
          `DELETE FROM public.invoices WHERE order_id IN (SELECT id FROM public.orders WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(
          `DELETE FROM public.payments WHERE order_id IN (SELECT id FROM public.orders WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(
          `DELETE FROM public.order_items WHERE order_id IN (SELECT id FROM public.orders WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(`DELETE FROM public.orders WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.cash_shifts WHERE branch_id = ANY($1::uuid[])`, [branchIds]);

        await pgClient.query(
          `DELETE FROM public.recipe_lines WHERE recipe_id IN (
             SELECT r.id FROM public.recipes r
             JOIN public.menu_items m ON m.id = r.menu_item_id
             WHERE m.branch_id = ANY($1::uuid[])
           )`,
          [branchIds],
        );
        await pgClient.query(
          `DELETE FROM public.recipes WHERE menu_item_id IN (SELECT id FROM public.menu_items WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(`DELETE FROM public.menu_items WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.menu_categories WHERE branch_id = ANY($1::uuid[])`, [branchIds]);

        await pgClient.query(
          `DELETE FROM public.stocktake_lines WHERE stocktake_id IN (SELECT id FROM public.stocktakes WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(`DELETE FROM public.stocktakes WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(
          `DELETE FROM public.po_lines WHERE po_id IN (SELECT id FROM public.purchase_orders WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(`DELETE FROM public.purchase_orders WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.stock_movements WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.batches WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.stock_levels WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.suppliers WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(
          `DELETE FROM public.unit_conversions WHERE inventory_item_id IN (SELECT id FROM public.inventory_items WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(`DELETE FROM public.inventory_items WHERE branch_id = ANY($1::uuid[])`, [branchIds]);

        await pgClient.query(`DELETE FROM public.alerts WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.attendance_corrections WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.attendance_punches WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.attendance_days WHERE branch_id = ANY($1::uuid[])`, [branchIds]);

        await pgClient.query(`DELETE FROM public.shift_swaps WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.leave_requests WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.shifts WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.shift_templates WHERE branch_id = ANY($1::uuid[])`, [branchIds]);

        await pgClient.query(
          `DELETE FROM public.payslip_lines WHERE payslip_id IN (SELECT id FROM public.payslips WHERE branch_id = ANY($1::uuid[]))`,
          [branchIds],
        );
        await pgClient.query(`DELETE FROM public.payslips WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
        await pgClient.query(`DELETE FROM public.payroll_periods WHERE branch_id = ANY($1::uuid[])`, [branchIds]);
      }

      if (e2eUserIds.length > 0) {
        await pgClient.query(`DELETE FROM public.devices WHERE user_id = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.availability WHERE user_id = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.employment_contracts WHERE user_id = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.advances WHERE user_id = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.deductions WHERE user_id = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.consents WHERE user_id = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.data_requests WHERE user_id = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.report_refresh_log WHERE triggered_by = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.audit_log WHERE actor = ANY($1::uuid[])`, [e2eUserIds]);
        await pgClient.query(`DELETE FROM public.profiles WHERE id = ANY($1::uuid[])`, [e2eUserIds]);
      }

      if (branchIds.length > 0) {
        await pgClient.query(`DELETE FROM public.branches WHERE id = ANY($1::uuid[])`, [branchIds]);
      }

      await pgClient.query('COMMIT');
    } catch (err) {
      await pgClient.query('ROLLBACK');
      throw err;
    } finally {
      await pgClient.end();
    }
  }

  // 4. Fallback PostgREST cleanup when direct Postgres URL for the live host is not provided
  if (!usedPg && (branchIds.length > 0 || e2eUserIds.length > 0)) {
    const safeDel = async (table, col, vals) => {
      if (!vals || vals.length === 0) return;
      await admin.from(table).delete().in(col, vals);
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
      await safeDel('purchase_orders', 'branch_id', branchIds);
      await safeDel('batches', 'branch_id', branchIds);
      await safeDel('stock_levels', 'branch_id', branchIds);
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
      await safeDel('payroll_periods', 'branch_id', branchIds);
    }
    if (e2eUserIds.length > 0) {
      await safeDel('devices', 'user_id', e2eUserIds);
      await safeDel('availability', 'user_id', e2eUserIds);
      await safeDel('employment_contracts', 'user_id', e2eUserIds);
      await safeDel('advances', 'user_id', e2eUserIds);
      await safeDel('deductions', 'user_id', e2eUserIds);
      await safeDel('consents', 'user_id', e2eUserIds);
      await safeDel('data_requests', 'user_id', e2eUserIds);
    }
  }

  // 5. Delete e2e_ auth users via Supabase Admin API
  for (const uid of e2eUserIds) {
    const { error } = await admin.auth.admin.deleteUser(uid);
    if (error && verbose) {
      console.warn(`  [warn] deleteUser ${uid}: ${error.message}`);
    }
  }

  // Fallback branch deletion if direct PG wasn't used
  if (!usedPg && branchIds.length > 0) {
    await admin.from('branches').delete().in('id', branchIds);
  }

  // 5. Verify remaining counts = 0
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
    console.log(`Deleted: ${e2eUserIds.length} users, ${branchIds.length} branches`);
    console.log(`Remaining e2e_ counts: ${JSON.stringify(remaining)} (total=${totalRemaining})`);
  }

  return {
    deletedUsers: e2eUserIds.length,
    deletedBranches: branchIds.length,
    remaining,
    totalRemaining,
    usedPg,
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
