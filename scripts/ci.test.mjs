import { describe, expect, it } from 'vitest';
import { resolveNpmInvocation } from './ci.mjs';

describe('ci.mjs npm invocation', () => {
  it('uses node + npm_execpath without shell when npm_execpath is set', () => {
    const spec = resolveNpmInvocation(['run', 'lint'], {
      platform: 'win32',
      execPath: 'C:\\Program Files\\nodejs\\node.exe',
      env: { npm_execpath: 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js' },
    });

    expect(spec.command).toBe('C:\\Program Files\\nodejs\\node.exe');
    expect(spec.args).toEqual([
      'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js',
      'run',
      'lint',
    ]);
    expect(spec.options.shell).not.toBe(true);
  });

  it('falls back to cmd.exe /d /s /c without shell:true on Windows when npm_execpath is absent', () => {
    const spec = resolveNpmInvocation(['run', 'lint'], {
      platform: 'win32',
      execPath: 'C:\\Program Files\\nodejs\\node.exe',
      env: { ComSpec: 'C:\\Windows\\System32\\cmd.exe' },
    });

    expect(spec.command).toBe('C:\\Windows\\System32\\cmd.exe');
    expect(spec.args).toEqual(['/d', '/s', '/c', 'npm.cmd', 'run', 'lint']);
    expect(spec.options.shell).not.toBe(true);
  });

  it('invokes npm directly without shell on non-Windows platforms', () => {
    const spec = resolveNpmInvocation(['run', 'test'], {
      platform: 'linux',
      execPath: '/usr/bin/node',
      env: {},
    });

    expect(spec.command).toBe('npm');
    expect(spec.args).toEqual(['run', 'test']);
    expect(spec.options.shell).not.toBe(true);
  });
});
