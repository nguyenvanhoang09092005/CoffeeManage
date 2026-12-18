import { spawn } from 'node:child_process';

const SEED_SQL = `
\\set ON_ERROR_STOP on
insert into auth.users(id) values
 ('00000000-0000-0000-0000-0000000000b1'),
 ('00000000-0000-0000-0000-0000000000c1');

insert into public.branches(id, name, lat, lng, geofence_m) values
 ('11111111-1111-1111-1111-111111111111', 'CN1', 10.7769, 106.7009, 100);

insert into public.profiles(id, branch_id, role, full_name, is_active) values
 ('00000000-0000-0000-0000-0000000000b1', '11111111-1111-1111-1111-111111111111', 'manager', 'Manager CN1', true),
 ('00000000-0000-0000-0000-0000000000c1', '11111111-1111-1111-1111-111111111111', 'staff',   'Staff CN1',   true);

insert into public.menu_items(id, branch_id, name, category, price_vnd, is_active) values
 ('33333333-3333-3333-3333-333333333301', '11111111-1111-1111-1111-111111111111', 'Espresso Double', 'Cà phê', 30000, true);

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b1';

insert into public.inventory_items(id, branch_id, sku, name, base_unit, min_qty) values
 ('aaaaaaaa-1111-1111-1111-000000000001', '11111111-1111-1111-1111-111111111111', 'CF-ESP', 'Cà phê Espresso', 'g', 20);

insert into public.suppliers(id, branch_id, name) values
 ('cccccccc-1111-1111-1111-000000000001', '11111111-1111-1111-1111-111111111111', 'NCC Test');

insert into public.recipes(id, branch_id, menu_item_id) values
 ('dddddddd-1111-1111-1111-000000000001', '11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333301');

insert into public.recipe_lines(recipe_id, item_id, qty_base) values
 ('dddddddd-1111-1111-1111-000000000001', 'aaaaaaaa-1111-1111-1111-000000000001', 60);

-- Nhập đúng 100g cà phê (đủ 1 đơn 60g, không đủ 2 đơn 120g)
do $$ declare v_po public.purchase_orders; v_line uuid; begin
  v_po := public.create_purchase_order(
    '11111111-1111-1111-1111-111111111111',
    'cccccccc-1111-1111-1111-000000000001',
    date '2026-12-20',
    'Seed concurrency',
    jsonb_build_array(jsonb_build_object(
      'item_id', 'aaaaaaaa-1111-1111-1111-000000000001',
      'unit_name', 'g',
      'qty_ordered', 100,
      'unit_cost_vnd', 200
    ))
  );
  select id into v_line from public.po_lines where po_id = v_po.id;
  perform public.receive_goods(
    v_po.id,
    jsonb_build_array(jsonb_build_object(
      'po_line_id', v_line,
      'qty_received', 100,
      'unit_cost_vnd', 200,
      'expiry_date', '2027-02-01',
      'lot_code', 'LOT-CONC-1'
    )),
    'Seed 100g'
  );
end $$;

-- Tạo 2 đơn hàng ở trạng thái served + đã ghi nhận thanh toán
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
do $$ declare v_o1 public.orders; v_o2 public.orders; begin
  v_o1 := public.submit_order(
    '10000000-0000-0000-0000-000000000001',
    'Bàn A',
    jsonb_build_array(jsonb_build_object('menu_item_id', '33333333-3333-3333-3333-333333333301', 'qty', 1))
  );
  perform public.advance_order(v_o1.id, 'preparing');
  perform public.advance_order(v_o1.id, 'ready');
  perform public.advance_order(v_o1.id, 'served');
  perform public.record_payment(v_o1.id, 'cash', 30000, null, null);

  v_o2 := public.submit_order(
    '10000000-0000-0000-0000-000000000002',
    'Bàn B',
    jsonb_build_array(jsonb_build_object('menu_item_id', '33333333-3333-3333-3333-333333333301', 'qty', 1))
  );
  perform public.advance_order(v_o2.id, 'preparing');
  perform public.advance_order(v_o2.id, 'ready');
  perform public.advance_order(v_o2.id, 'served');
  perform public.record_payment(v_o2.id, 'cash', 30000, null, null);
end $$;
`;

function spawnPsql(runner, extraArgs = []) {
  const { cmd, args } = runner.getSpawnSpec('test', extraArgs);
  return spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'] });
}

function runWorker(runner, clientKey) {
  return new Promise((resolve) => {
    const proc = spawnPsql(runner, ['-v', 'ON_ERROR_STOP=1', '-t', '-A']);
    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    proc.on('close', (code) => {
      resolve({ status: code ?? 1, stdout: stdout.trim(), stderr: stderr.trim() });
    });

    const sql = `
SET role authenticated;
SET request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
SELECT pg_advisory_lock_shared(999006);
SELECT pg_advisory_unlock_shared(999006);
SELECT status FROM public.advance_order(
  (SELECT id FROM public.orders WHERE client_key = '${clientKey}'::uuid),
  'paid'
);
`;
    proc.stdin.end(sql);
  });
}

function waitForLine(proc, needle, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for "${needle}" (got: ${buffer})`));
    }, timeoutMs);
    const onData = (chunk) => {
      buffer += chunk.toString('utf8');
      if (buffer.includes(needle)) {
        clearTimeout(timer);
        proc.stdout.off('data', onData);
        resolve(buffer);
      }
    };
    proc.stdout.on('data', onData);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Controller psql exited early with code ${code}: ${buffer}`));
    });
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function runInventoryConcurrencyTest(runner) {
  const seedRes = runner.runSql('test', SEED_SQL, ['-v', 'ON_ERROR_STOP=1']);
  if (seedRes.status !== 0) {
    return {
      passed: false,
      message: `Failed seeding concurrency test: ${seedRes.stderr || seedRes.stdout}`,
    };
  }

  const controller = spawnPsql(runner, ['-t', '-A']);
  let ctrlErr = '';
  controller.stderr.on('data', (d) => {
    ctrlErr += d.toString('utf8');
  });

  try {
    controller.stdin.write("SELECT pg_advisory_lock(999006); SELECT 'BARRIER_LOCKED';\n");
    await waitForLine(controller, 'BARRIER_LOCKED', 5000);

    const w1Promise = runWorker(runner, '10000000-0000-0000-0000-000000000001');
    const w2Promise = runWorker(runner, '10000000-0000-0000-0000-000000000002');

    // Chờ cả 2 phiên đều đang đợi ở barrier advisory lock 999006
    const deadline = Date.now() + 5000;
    let waiters = 0;
    while (Date.now() < deadline) {
      const check = runner.runSql(
        'test',
        "SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND objid = 999006 AND granted = false;",
        ['-t', '-A'],
      );
      waiters = Number.parseInt(check.stdout.trim(), 10) || 0;
      if (waiters >= 2) break;
      await sleep(25);
    }

    if (waiters < 2) {
      return {
        passed: false,
        message: `Expected 2 concurrent sessions waiting at barrier, observed ${waiters}. ctrlErr=${ctrlErr}`,
      };
    }

    // Thả barrier cùng lúc cho 2 kết nối đua vào advance_order(..., 'paid')
    controller.stdin.end("SELECT pg_advisory_unlock(999006);\n\\q\n");

    const [r1, r2] = await Promise.all([w1Promise, w2Promise]);
    const results = [r1, r2];
    const successes = results.filter((r) => r.status === 0);
    const failures = results.filter((r) => r.status !== 0);

    if (successes.length !== 1 || failures.length !== 1) {
      return {
        passed: false,
        message: `Expected 1 paid + 1 insufficient-stock failure, got successes=${successes.length}, failures=${failures.length}. r1=${JSON.stringify(r1)} r2=${JSON.stringify(r2)}`,
      };
    }

    if (!/insufficient stock/i.test(failures[0].stderr)) {
      return {
        passed: false,
        message: `Expected failure reason "insufficient stock", got: ${failures[0].stderr}`,
      };
    }

    const verify = runner.runSql(
      'test',
      `SELECT
        (SELECT count(*) FROM public.orders WHERE status = 'paid') AS paid_count,
        (SELECT count(*) FROM public.orders WHERE status = 'served') AS served_count,
        (SELECT qty_base FROM public.stock_levels WHERE item_id = 'aaaaaaaa-1111-1111-1111-000000000001') AS stock_qty,
        (SELECT sum(qty_delta) FROM public.stock_movements WHERE item_id = 'aaaaaaaa-1111-1111-1111-000000000001') AS ledger_qty;`,
      ['-t', '-A', '-F', '|'],
    );
    const [paidCount, servedCount, stockQty, ledgerQty] = verify.stdout.trim().split('|');
    if (
      paidCount !== '1' ||
      servedCount !== '1' ||
      Number(stockQty) !== 40 ||
      Number(ledgerQty) !== 40
    ) {
      return {
        passed: false,
        message: `Post-race state mismatch: paid=${paidCount}, served=${servedCount}, stock=${stockQty}, ledger=${ledgerQty}`,
      };
    }

    return {
      passed: true,
      message:
        'PASS P6-CONCURRENCY: 2 đơn đồng thời cùng trừ 60g/100g -> 1 paid, 1 rejected (insufficient stock), tồn=40g, sổ cái=40g',
    };
  } finally {
    if (!controller.killed) {
      controller.kill();
    }
  }
}
