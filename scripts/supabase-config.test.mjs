import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const configPath = join(process.cwd(), 'supabase', 'config.toml');

function parseTomlSections(content) {
  const sections = { root: {} };
  let current = 'root';

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;

    const sectionMatch = /^\[([^\]]+)\]$/.exec(line);
    if (sectionMatch) {
      current = sectionMatch[1].trim();
      sections[current] = sections[current] ?? {};
      continue;
    }

    const kvMatch = /^([A-Za-z0-9_]+)\s*=\s*(.+)$/.exec(line);
    if (!kvMatch) continue;

    const key = kvMatch[1];
    const rawVal = kvMatch[2].trim();
    let value = rawVal;
    if (rawVal === 'true') value = true;
    else if (rawVal === 'false') value = false;
    else if (/^\d+$/.test(rawVal)) value = Number(rawVal);
    else if (rawVal.startsWith('"') && rawVal.endsWith('"')) value = rawVal.slice(1, -1);
    else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      value = rawVal
        .slice(1, -1)
        .split(',')
        .map((item) => item.trim().replace(/^"|"$/g, ''))
        .filter(Boolean);
    }

    sections[current][key] = value;
  }

  return sections;
}

describe('supabase/config.toml security hardening', () => {
  const sections = parseTomlSections(readFileSync(configPath, 'utf8'));

  it('disables public signup in BOTH [auth] and [auth.email], and disables anonymous sign-ins', () => {
    expect(sections.auth?.enable_signup).toBe(false);
    expect(sections['auth.email']?.enable_signup).toBe(false);
    expect(sections.auth?.enable_anonymous_sign_ins).toBe(false);
    expect(sections.auth?.enable_manual_linking).toBe(false);
  });

  it('enforces password length >= 12, strong password_requirements, and short-lived JWT <= 900s', () => {
    expect(sections.auth?.minimum_password_length).toBeGreaterThanOrEqual(12);
    expect(sections.auth?.password_requirements).toBe('lower_upper_letters_digits_symbols');
    expect(sections.auth?.jwt_expiry).toBeLessThanOrEqual(900);
    expect(sections.auth?.jwt_expiry).toBeGreaterThanOrEqual(300);
  });

  it('enables refresh token rotation with bounded reuse interval', () => {
    expect(sections.auth?.enable_refresh_token_rotation).toBe(true);
    expect(sections.auth?.refresh_token_reuse_interval).toBeLessThanOrEqual(10);
  });

  it('enables MFA TOTP enroll/verify and limits max_enrolled_factors to 3', () => {
    expect(sections['auth.mfa']?.max_enrolled_factors).toBe(3);
    expect(sections['auth.mfa.totp']?.enroll_enabled).toBe(true);
    expect(sections['auth.mfa.totp']?.verify_enabled).toBe(true);
  });

  it('enables HIBP leaked password protection and strict auth rate limits', () => {
    expect(sections['auth.password']?.hibp_enabled).toBe(true);
    expect(sections['auth.rate_limit']?.sign_in_sign_ups).toBeLessThanOrEqual(10);
    expect(sections['auth.rate_limit']?.token_verifications).toBeLessThanOrEqual(10);
    expect(sections['auth.rate_limit']?.anonymous_users).toBe(0);
  });

  it('never exposes internal app schema in [api] PostgREST schemas', () => {
    expect(Array.isArray(sections.api?.schemas)).toBe(true);
    expect(sections.api?.schemas).toContain('public');
    expect(sections.api?.schemas).not.toContain('app');
  });
});
