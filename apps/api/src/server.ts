import { buildApp } from './app.js';
import { parseApiEnv } from './config/env.js';

async function start(): Promise<void> {
  const config = parseApiEnv(process.env);
  const app = buildApp(config);

  try {
    await app.listen({ host: config.host, port: config.port });
  } catch (error) {
    app.log.error({ err: error }, 'Failed to start API server');
    process.exit(1);
  }
}

void start();
