/* global __ENV, __VU, __ITER */
/**
 * k6 stepped load test: CoffeeManage POS + KDS + Menu workload (default 5 -> 10 -> 20 VUs).
 * 50/100 VUs require LOAD_ALLOW_HIGH_VUS=1.
 *
 * Uses actual production RPCs (`submit_order`) and PostgREST endpoints.
 * No real money payments are executed.
 *
 * Usage:
 *   k6 run \
 *     -e BASE_URL="https://<project>.supabase.co" \
 *     -e SUPABASE_ANON_KEY="..." \
 *     -e STAFF_JWT="..." \
 *     -e BRANCH_ID="..." \
 *     -e MENU_ITEM_ID="..." \
 *     tests/perf/order-load.js
 *
 * Smoke mode against local Fastify API (/healthz):
 *   k6 run -e BASE_URL="http://127.0.0.1:3001" -e MODE="api-smoke" tests/perf/order-load.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

function uuidV4() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export const options = {
  scenarios: {
    stepped_cafe_load: {
      executor: 'ramping-vus',
      startVUs: 5,
      stages: [
        { duration: '20s', target: 5 },
        { duration: '20s', target: 10 },
        { duration: '20s', target: 20 },
        ...(__ENV.LOAD_ALLOW_HIGH_VUS === '1' ? [{ duration: '20s', target: 50 }, { duration: '20s', target: 100 }] : []),
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<1500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3001';
const MODE = __ENV.MODE || 'orders';

export default function () {
  if (MODE === 'api-smoke') {
    const res = http.get(`${BASE_URL}/healthz`);
    check(res, {
      'healthz status 200': (r) => r.status === 200,
    });
    sleep(0.2);
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    apikey: __ENV.SUPABASE_ANON_KEY || 'REPLACE_ANON_KEY',
    Authorization: `Bearer ${__ENV.STAFF_JWT || 'REPLACE_STAFF_JWT'}`,
  };
  const branchId = __ENV.BRANCH_ID || '00000000-0000-0000-0000-000000000001';

  // 1. Read menu
  const menuRes = http.get(
    `${BASE_URL}/rest/v1/menu_items?select=id,name,price_vnd&branch_id=eq.${branchId}&is_active=eq.true`,
    { headers, tags: { endpoint: 'pos_read_menu' } },
  );
  check(menuRes, { 'menu 200': (r) => r.status === 200 });

  // 2. Submit order (non-payment)
  const payload = JSON.stringify({
    p_client_key: uuidV4(),
    p_table_label: `LT-${(__VU % 20) + 1}`,
    p_items: [
      {
        menu_item_id: __ENV.MENU_ITEM_ID || '00000000-0000-0000-0000-000000000101',
        qty: 1,
        note: `k6-vu-${__VU}-iter-${__ITER}`,
      },
    ],
  });

  const orderRes = http.post(`${BASE_URL}/rest/v1/rpc/submit_order`, payload, {
    headers,
    tags: { endpoint: 'submit_order' },
  });
  check(orderRes, {
    'order created (200/201)': (r) => r.status === 200 || r.status === 201,
  });

  // 3. Edit unpaid order (25% of iterations: add delta item with optimistic locking + idempotency)
  if (orderRes.status === 200 && __ITER % 4 === 0) {
    try {
      const created = JSON.parse(orderRes.body);
      if (created && created.id) {
        const editPayload = JSON.stringify({
          p_order_id: created.id,
          p_expected_version: created.version || 1,
          p_idempotency_key: uuidV4(),
          p_table_label: null,
          p_operations: [
            {
              op: 'add',
              menu_item_id: __ENV.MENU_ITEM_ID || '00000000-0000-0000-0000-000000000101',
              qty: 1,
              note: 'delta-k6',
            },
          ],
        });
        const editRes = http.post(`${BASE_URL}/rest/v1/rpc/edit_order`, editPayload, {
          headers,
          tags: { endpoint: 'edit_order' },
        });
        check(editRes, {
          'order edited (200)': (r) => r.status === 200,
        });
      }
    } catch {
      // ignore JSON parse errors
    }
  }

  sleep(0.5);
}
