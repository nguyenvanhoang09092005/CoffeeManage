import { spawnSync } from 'node:child_process';

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const steps = [
  ['run', 'lint'],
  ['run', 'typecheck'],
  ['run', 'test'],
  ['run', 'test:db'],
  ['run', 'audit:prod'],
  ['run', 'check:secrets'],
  ['run', 'build'],
  ['run', 'check:bundle'],
];

for (const args of steps) {
  const label = `npm ${args.join(' ')}`;
  console.log(`\n==> ${label}`);
  const result = spawnSync(npmCmd, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    console.error(`\n[ci] FAILED at step: ${label}`);
    process.exit(result.status ?? 1);
  }
}

console.log('\n[ci] ALL CHECKS PASSED');
