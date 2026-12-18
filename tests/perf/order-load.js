/* global __ENV, __VU, __ITER */
/**
 * k6 load test: 50 concurrent staff devices placing orders simultaneously.
 *
 * Target: p95 < 500 ms, error rate < 1%.
 *
 * Usage (against staging/production Supabase PostgREST RPC or local API):
 *   k6 run \
 *     -e BASE_URL="https://DOMAIN_PLACEHOLDER/supabase" \
 *     -e SUPABASE_ANON_KEY="..." \
 *     -e STAFF_JWT="..." \
 *     -e BRANCH_ID="..." \
 *     -e MENU_ITEM_ID="..." \
 *     tests/perf/order-load.js
 *
 * Smoke mode against local Fastify API (/healthz) when Supabase is not mounted:
 *   k6 run -e BASE_URL="http://127.0.0.1:4000" -e MODE="api-smoke" tests/perf/order-load.js
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    concurrent_order_devices: {
      executor: 'ramping-vus',
      startVUs: 10,
      stages: [
        { duration: '15s', target: 50 },
        { duration: '45s', target: 50 },
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:4000';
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
    Prefer: 'return=representation',
  };

  const payload = JSON.stringify({
    p_branch_id: __ENV.BRANCH_ID || '00000000-0000-0000-0000-000000000001',
    p_table_label: `B${(__VU % 20) + 1}`,
    p_note: `k6-vu-${__VU}-iter-${__ITER}`,
    p_items: [
      {
        menu_item_id: __ENV.MENU_ITEM_ID || '00000000-0000-0000-0000-000000000101',
        quantity: 1,
        note: 'Ít đá',
      },
    ],
  });

  const res = http.post(`${BASE_URL}/rest/v1/rpc/create_order_with_items`, payload, {
    headers,
    tags: { endpoint: 'create_order_with_items' },
  });

  check(res, {
    'order created (200/201)': (r) => r.status === 200 || r.status === 201,
    'order latency < 500ms': (r) => r.timings.duration < 500,
  });

  sleep(0.5);
}
