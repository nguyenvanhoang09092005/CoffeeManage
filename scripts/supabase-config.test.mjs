import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const configPath = join(process.cwd(), 'supabase', 'config.toml');

describe('supabase/config.toml security hardening', () => {
  it('disables public signup and anonymous sign-ins', () => {
    const content = readFileSync(configPath, 'utf8');
    expect(content).toMatch(/^\s*enable_signup\s*=\s*false\b/m);
    expect(content).toMatch(/^\s*enable_anonymous_sign_ins\s*=\s*false\b/m);
  });

  it('enforces password length >= 12 and short-lived JWT <= 900s', () => {
    const content = readFileSync(configPath, 'utf8');
    const pwdMatch = content.match(/^\s*minimum_password_length\s*=\s*(\d+)/m);
    const jwtMatch = content.match(/^\s*jwt_expiry\s*=\s*(\d+)/m);

    expect(pwdMatch).not.toBeNull();
    expect(Number(pwdMatch?.[1])).toBeGreaterThanOrEqual(12);

    expect(jwtMatch).not.toBeNull();
    expect(Number(jwtMatch?.[1])).toBeLessThanOrEqual(900);
    expect(Number(jwtMatch?.[1])).toBeGreaterThanOrEqual(300);
  });

  it('enables refresh token rotation with bounded reuse interval', () => {
    const content = readFileSync(configPath, 'utf8');
    expect(content).toMatch(/^\s*enable_refresh_token_rotation\s*=\s*true\b/m);
    const reuseMatch = content.match(/^\s*refresh_token_reuse_interval\s*=\s*(\d+)/m);
    expect(reuseMatch).not.toBeNull();
    expect(Number(reuseMatch?.[1])).toBeLessThanOrEqual(10);
  });

  it('enables MFA TOTP enroll and verify', () => {
    const content = readFileSync(configPath, 'utf8');
    const totpSection = content.match(/\[auth\.mfa\.totp\][\s\S]*?(?=\n\[|$)/);
    expect(totpSection).not.toBeNull();
    expect(totpSection?.[0]).toMatch(/^\s*enroll_enabled\s*=\s*true\b/m);
    expect(totpSection?.[0]).toMatch(/^\s*verify_enabled\s*=\s*true\b/m);
  });

  it('never exposes internal app schema in PostgREST api schemas', () => {
    const content = readFileSync(configPath, 'utf8');
    const schemasMatch = content.match(/^\s*schemas\s*=\s*\[([^\]]*)\]/m);
    expect(schemasMatch).not.toBeNull();
    expect(schemasMatch?.[1]).toContain('"public"');
    expect(schemasMatch?.[1]).not.toContain('"app"');
  });
});
