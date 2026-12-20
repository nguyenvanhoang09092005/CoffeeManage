import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { loadLiveEnvFiles } from './lib/live-env.mjs';

const ids = { branch: randomUUID(), user: randomUUID(), menu: randomUUID(), item: randomUUID(), recipe: randomUUID() };
const run = `loadtest_prune_${Date.now()}`;
const orders = [];
const db = new pg.Client({ connectionString: loadLiveEnvFiles().resolved.databaseUrl, connectionTimeoutMillis: 10000 });
const quote = (s) => `"${s.replaceAll('"', '""')}"`;
async function stats() {
  await db.query('select pg_stat_force_next_flush()');
  await db.query('select pg_stat_clear_snapshot()');
  return (await db.query(`select p.tablename, s.n_tup_ins::bigint, s.n_tup_upd::bigint, s.n_tup_del::bigint
    from pg_publication_tables p join pg_stat_user_tables s on s.schemaname=p.schemaname and s.relname=p.tablename
    where p.pubname='supabase_realtime' order by p.tablename`)).rows;
}
async function actor(fn) {
  await db.query('begin');
  try {
    await db.query('set local role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,true), set_config('request.jwt.claim.sub',$2,true)", [JSON.stringify({ sub: ids.user, role: 'authenticated', aal: 'aal2' }), ids.user]);
    const result = await fn();
    await db.query('commit');
    return result;
  } catch (e) { await db.query('rollback'); throw e; }
}
await db.connect();
let result;
let cleanupFailure;
let fixturesCommitted = false;
try {
  if ((await stats()).length !== 21) throw new Error('Measurement must run before publication pruning (21 tables expected)');
  await db.query('begin');
  await db.query('insert into auth.users(id,email) values($1,$2)', [ids.user, `${run}@example.invalid`]);
  await db.query('insert into public.branches(id,name) values($1,$2)', [ids.branch, run]);
  await db.query("insert into public.profiles(id,branch_id,full_name,role,is_active) values($1,$2,$3,'manager',true)", [ids.user, ids.branch, run]);
  await db.query('insert into public.menu_items(id,branch_id,name,price_vnd) values($1,$2,$3,35000)', [ids.menu, ids.branch, run]);
  await db.query("insert into public.inventory_items(id,branch_id,name,base_unit) values($1,$2,$3,'g')", [ids.item, ids.branch, run]);
  await db.query('insert into public.recipes(id,branch_id,menu_item_id) values($1,$2,$3)', [ids.recipe, ids.branch, ids.menu]);
  await db.query('insert into public.recipe_lines(recipe_id,item_id,qty_base) values($1,$2,20)', [ids.recipe, ids.item]);
  await db.query("select app.add_stock_batch($1,$2,100,45000,'in',null,null,$3,'measurement',null,'test fixture',$4)", [ids.branch, ids.item, run, ids.user]);
  await db.query('commit');
  fixturesCommitted = true;
  const before = await stats();
  const shift = await actor(async () => (await db.query('select (public.open_cash_shift(0)).id')).rows[0].id);
  for (let n = 0; n < 6; n++) {
    const order = await actor(async () => (await db.query('select (public.submit_order($1,$2,$3::jsonb)).id', [randomUUID(), `P2-${n}`, JSON.stringify([{ menu_item_id: ids.menu, qty: 1 }])])).rows[0].id);
    orders.push(order);
    for (const status of ['preparing', 'ready', 'served']) await actor(() => db.query('select public.advance_order($1,$2)', [order, status]));
    await actor(() => db.query("select public.pay_and_complete_order($1,'cash',35000,null,$2,$3)", [order, shift, randomUUID()]));
    await actor(() => db.query("select public.save_invoice_result($1,'mock',$2,$3,'issued',null,null)", [order, `${run}-${n}`, randomUUID()]));
  }
  const afterOrders = await stats();
  const invariants = (await db.query('select (select count(*) from public.payments where branch_id=$1) payments, (select count(*) from public.invoices where branch_id=$1) invoices, (select qty_base from public.stock_levels where branch_id=$1) qty, (select sum(qty_shortage) from public.stock_shortages where branch_id=$1) shortage', [ids.branch])).rows[0];
  await actor(() => db.query('select public.close_cash_shift($1,210000,$2)', [shift, 'isolated test']));
  const afterClose = await stats();
  result = { run, ids, measuredAt: new Date().toISOString(), orderCount: 6, before, afterOrders, afterClose, invariants };
} finally {
  await db.query('rollback').catch(() => {});
  if (fixturesCommitted) {
  await db.query('begin');
  try {
    // Immutable test records cannot be deleted by normal application roles.
    // Restore all trigger behavior automatically at transaction end; never disable RLS.
    await db.query("set local session_replication_role='replica'");
    const scoped = ['invoices','payments','stock_shortages','stock_movements','batches','stock_levels','recipes','menu_items','inventory_items','cash_shifts'];
    const auditIds = [...Object.values(ids), ...orders];
    for (const table of scoped) auditIds.push(...(await db.query(`select id::text from public.${quote(table)} where branch_id=$1`,[ids.branch])).rows.map(r => r.id));
    auditIds.push(...(await db.query('select id::text from public.order_items where order_id=any($1::uuid[])',[orders])).rows.map(r => r.id));
    auditIds.push(...(await db.query('select id::text from public.recipe_lines where recipe_id=$1',[ids.recipe])).rows.map(r => r.id));
    await db.query('delete from public.order_items where order_id=any($1::uuid[])', [orders]);
    await db.query('delete from public.recipe_lines where recipe_id=$1', [ids.recipe]);
    await db.query('delete from public.orders where branch_id=$1', [ids.branch]);
    for (const table of scoped) await db.query(`delete from public.${quote(table)} where branch_id=$1`, [ids.branch]);
    await db.query('delete from public.report_refresh_log where branch_id=$1', [ids.branch]);
    await db.query('delete from public.audit_log where actor=$1 or entity_id=any($2::text[])', [ids.user, auditIds]);
    await db.query('delete from public.profiles where id=$1', [ids.user]);
    await db.query('delete from public.branches where id=$1', [ids.branch]);
    await db.query('delete from auth.users where id=$1', [ids.user]);
    await db.query('commit');
    const views = (await db.query("select matviewname from pg_matviews where schemaname='reporting'")).rows;
    for (const { matviewname } of views) await db.query(`refresh materialized view concurrently reporting.${quote(matviewname)}`);
    if (result) {
      result.cleanup = (await db.query("select current_setting('session_replication_role') role, (select count(*) from public.branches where id=$1) branches, (select count(*) from public.orders where branch_id=$1) orders, (select count(*) from public.profiles where id=$2) profiles, (select count(*) from pg_trigger where not tgisinternal and tgenabled<>'O' and tgrelid in(select c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public')) disabled_triggers", [ids.branch, ids.user])).rows[0];
    }
  } catch (e) { await db.query('rollback'); cleanupFailure = e; }
  }
  await db.end();
}
if (cleanupFailure) throw cleanupFailure;
const output = join(tmpdir(), 'coffee-realtime-pruning-measurement.json');
writeFileSync(output, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ output, ...result }));
