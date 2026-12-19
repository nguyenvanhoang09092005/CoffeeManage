import { buildApp } from './app.js';
import { parseApiEnv } from './config/env.js';
import { loadApiDotEnv } from './config/load-env.js';

async function start(): Promise<void> {
  loadApiDotEnv();
  const config = parseApiEnv(process.env);
  const app = buildApp(config);

  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) {
    app.log.warn(
      'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set; authenticated API routes (/reports, /payroll, /admin/users, /media) are disabled.',
    );
  }

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    app.log.error({ err: error }, 'Failed to start API server');
    process.exit(1);
  }
}

void start();
