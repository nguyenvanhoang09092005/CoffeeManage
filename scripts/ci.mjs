import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STEPS = [
  ['run', 'lint'],
  ['run', 'typecheck'],
  ['run', 'test'],
  ['run', 'test:db'],
  ['run', 'check:rls'],
  ['run', 'audit:prod'],
  ['run', 'check:secrets'],
  ['run', 'build'],
  ['run', 'check:bundle'],
  ['run', 'check:role-chunks'],
];

export function resolveNpmInvocation(
  args,
  runtime = { platform: process.platform, execPath: process.execPath, env: process.env },
) {
  const npmExecPath = runtime.env?.npm_execpath;
  if (npmExecPath) {
    return {
      command: runtime.execPath,
      args: [npmExecPath, ...args],
      options: { stdio: 'inherit', shell: false },
    };
  }

  if (runtime.platform === 'win32') {
    const comSpec = runtime.env?.ComSpec || 'cmd.exe';
    return {
      command: comSpec,
      args: ['/d', '/s', '/c', 'npm.cmd', ...args],
      options: { stdio: 'inherit', shell: false },
    };
  }

  return {
    command: 'npm',
    args,
    options: { stdio: 'inherit', shell: false },
  };
}

function main() {
  for (const args of STEPS) {
    const label = `npm ${args.join(' ')}`;
    console.log(`\n==> ${label}`);
    const { command, args: cmdArgs, options } = resolveNpmInvocation(args);
    const result = spawnSync(command, cmdArgs, options);
    if (result.error) {
      console.error(`\n[ci] FAILED spawning ${label}:`, result.error.message);
      process.exit(1);
    }
    if (result.status !== 0) {
      console.error(`\n[ci] FAILED at step: ${label}`);
      process.exit(result.status ?? 1);
    }
  }

  console.log('\n[ci] ALL CHECKS PASSED');
}

const isMain =
  process.argv[1] !== undefined &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1]);

if (isMain) {
  main();
}
