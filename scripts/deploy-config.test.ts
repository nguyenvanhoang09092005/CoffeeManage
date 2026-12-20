import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function readRepoFile(relPath: string): string {
  const fullPath = join(ROOT, relPath);
  expect(existsSync(fullPath), `Missing required file: ${relPath}`).toBe(true);
  return readFileSync(fullPath, 'utf8');
}

describe('P10 deployment, backup, monitoring, perf & UAT deliverables', () => {
  it('defines production docker-compose with internal network, healthchecks, limits, restart policy, and non-root containers', () => {
    const compose = readRepoFile('deploy/docker-compose.prod.yml');

    for (const svc of ['caddy:', 'api:', 'db:', 'auth:', 'rest:', 'realtime:', 'storage:', 'kong:', 'backup:']) {
      expect(compose).toContain(svc);
    }

    expect(compose).toContain('internal: true');
    expect(compose).toContain('restart: unless-stopped');
    expect(compose).toContain('healthcheck:');
    expect(compose).toContain('limits:');
    expect(compose).toContain('cpus:');
    expect(compose).toContain('memory:');
    expect(compose).toContain('no-new-privileges:true');
    expect(compose).toMatch(/user:\s*["']?\d+:\d+["']?/);
    expect(compose).not.toContain('docker.sock');

    // Only caddy should expose host ports 80 and 443
    const portBlocks = compose.match(/^\s{4}ports:\s*$/gm) ?? [];
    expect(portBlocks.length).toBe(1);
    expect(compose).toContain('"80:80"');
    expect(compose).toContain('"443:443"');
  });

  it('configures Caddyfile with automatic TLS, security headers, static web dist, and no-cache API proxy', () => {
    const caddy = readRepoFile('deploy/Caddyfile');

    expect(caddy).toContain('{$DOMAIN}');
    expect(caddy).toContain('Strict-Transport-Security');
    expect(caddy).toContain('Content-Security-Policy');
    expect(caddy).toContain("frame-ancestors 'none'");
    expect(caddy).toContain('X-Content-Type-Options');
    expect(caddy).toContain('Referrer-Policy');
    expect(caddy).toContain('Permissions-Policy');
    expect(caddy).toContain('reverse_proxy api:4000');
    expect(caddy).toContain('file_server');
    expect(caddy).toContain('/assets/*');
    expect(caddy).toContain('immutable');
    expect(caddy).toContain('no-store');
  });

  it('documents server hardening and Cloudflare setup in deploy/SERVER_SETUP.md', () => {
    const doc = readRepoFile('deploy/SERVER_SETUP.md');

    expect(doc).toMatch(/Ubuntu\s+24\.04|Ubuntu\s+LTS/i);
    expect(doc).toContain('PasswordAuthentication no');
    expect(doc).toContain('PermitRootLogin no');
    expect(doc).toContain('ufw');
    expect(doc).toMatch(/cloudflare/i);
    expect(doc).toContain('fail2ban');
    expect(doc).toContain('unattended-upgrades');
    expect(doc).toMatch(/Full\s*\(strict\)/i);
    expect(doc).toMatch(/WAF/i);
    expect(doc).toMatch(/rate\s*limit/i);
    expect(doc).toContain('/assets');
  });

  it('provides encrypted daily pg_dump + WAL backup, >=30d retention, restore script, and RPO/RTO', () => {
    const backupSh = readRepoFile('deploy/backup/backup.sh');
    const restoreSh = readRepoFile('deploy/backup/restore.sh');
    const backupReadme = readRepoFile('deploy/backup/README.md');
    const testRestore = readRepoFile('scripts/test-backup-restore.mjs');

    expect(backupSh).toContain('pg_dump');
    expect(backupSh).toMatch(/wal|archive/i);
    expect(backupSh).toContain('age');
    expect(backupSh).toMatch(/rclone|s3|offsite/i);
    expect(backupSh).toMatch(/30/);

    expect(restoreSh).toContain('age -d');
    expect(restoreSh).toMatch(/pg_restore|psql/);

    expect(backupReadme).toMatch(/RPO/i);
    expect(backupReadme).toMatch(/RTO/i);
    expect(testRestore).toContain('pg_dump');
  });

  it('provides monitoring configs for Uptime Kuma, Netdata/Grafana, and Telegram/email alerts', () => {
    const kuma = readRepoFile('deploy/monitoring/uptime-kuma-monitors.json');
    const monCompose = readRepoFile('deploy/monitoring/docker-compose.monitoring.yml');
    const alerts = readRepoFile('deploy/monitoring/alerts.yml');

    expect(kuma).toContain('/health');
    expect(monCompose).toContain('uptime-kuma');
    expect(monCompose).toMatch(/netdata|grafana/i);
    expect(alerts).toMatch(/cpu/i);
    expect(alerts).toMatch(/ram|memory/i);
    expect(alerts).toMatch(/disk/i);
    expect(alerts).toMatch(/postgres|db/i);
    expect(alerts).toMatch(/telegram/i);
    expect(alerts).toMatch(/email/i);
  });

  it('provides SHA-pinned GitHub Actions deploy workflow with migration-first, healthcheck, and auto-rollback', () => {
    const workflow = readRepoFile('.github/workflows/deploy.yml');
    const deployScript = readRepoFile('deploy/deploy.sh');
    const migrateScript = readRepoFile('deploy/migrate.sh');

    // Every external uses: must be pinned to a 40-char commit SHA
    const usesLines = workflow.match(/uses:\s+[^\s]+/g) ?? [];
    expect(usesLines.length).toBeGreaterThan(0);
    for (const line of usesLines) {
      expect(line, `Action not pinned to SHA: ${line}`).toMatch(/@[0-9a-f]{40}$/);
    }

    expect(workflow).toMatch(/migrate/i);
    expect(workflow).toMatch(/ssh/i);
    expect(workflow).toMatch(/health/i);
    expect(workflow).toMatch(/rollback/i);

    expect(deployScript).toContain('docker compose');
    expect(deployScript).toMatch(/rollback/i);
    expect(deployScript).toMatch(/health/i);
    expect(migrateScript).toContain('supabase/migrations');
  });

  it('provides the measured Free-tier stepped baseline with a 1.5s p95 guardrail', () => {
    const k6Script = readRepoFile('tests/perf/order-load.js');
    const executable = k6Script.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(executable).toMatch(/executor:\s*'ramping-vus'/);
    for (const target of [5, 10, 20, 50, 100]) {
      expect(executable).toMatch(new RegExp(`target:\\s*${target}\\s*}`));
    }
    expect(executable).toContain("__ENV.LOAD_ALLOW_HIGH_VUS === '1'");
    expect(executable).toMatch(/http_req_duration:\s*\[\s*'p\(95\)<1500'\s*\]/);
    expect(executable).toMatch(/http_req_failed:\s*\[\s*'rate<0\.01'\s*\]/);
    expect(executable).toContain('/rest/v1/rpc/submit_order');
  });

  it('provides UAT scenarios with anonymized data and 1-page guides for admin, manager, and staff', () => {
    const uat = readRepoFile('docs/UAT.md');
    const adminGuide = readRepoFile('docs/HUONG_DAN_admin.md');
    const managerGuide = readRepoFile('docs/HUONG_DAN_manager.md');
    const staffGuide = readRepoFile('docs/HUONG_DAN_staff.md');

    expect(uat).toMatch(/admin/i);
    expect(uat).toMatch(/manager/i);
    expect(uat).toMatch(/staff/i);
    expect(uat).toMatch(/ẩn danh|anonymized/i);
    expect(uat).toMatch(/ký duyệt/i);

    // 1-page guides: concise (<= 90 lines each) and role-specific
    expect(adminGuide.split('\n').length).toBeLessThanOrEqual(90);
    expect(managerGuide.split('\n').length).toBeLessThanOrEqual(90);
    expect(staffGuide.split('\n').length).toBeLessThanOrEqual(90);
    expect(adminGuide).toMatch(/MFA|lương|quyền/i);
    expect(managerGuide).toMatch(/ca|kho|báo cáo/i);
    expect(staffGuide).toMatch(/order|chấm công|phiếu lương/i);
  });
});
