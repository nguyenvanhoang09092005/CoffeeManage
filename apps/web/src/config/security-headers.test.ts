import { describe, expect, it } from 'vitest';
import { buildCsp, buildSecurityHeaders } from './security-headers';

describe('security headers & CSP', () => {
  it('builds strict CSP for preview/production without unsafe-inline or unsafe-eval', () => {
    const csp = buildCsp({
      mode: 'preview',
      supabaseUrl: 'https://supabase.cafe.vn',
      apiUrl: 'https://api.cafe.vn',
    });

    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toContain("'unsafe-inline'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("font-src 'self'");
    expect(csp).toContain("img-src 'self' data: https://res.cloudinary.com");
    expect(csp).toContain(
      "connect-src 'self' https://supabase.cafe.vn wss://supabase.cafe.vn https://api.cafe.vn https://res.cloudinary.com https://api.cloudinary.com",
    );
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
  });

  it('supports http local supabase ws origin in development mode', () => {
    const csp = buildCsp({
      mode: 'development',
      supabaseUrl: 'http://127.0.0.1:54321',
      apiUrl: 'http://127.0.0.1:3001',
    });

    expect(csp).toContain('http://127.0.0.1:54321');
    expect(csp).toContain('ws://127.0.0.1:54321');
    expect(csp).toContain('http://127.0.0.1:3001');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  it('includes all required HTTP security headers', () => {
    const headers = buildSecurityHeaders({
      mode: 'preview',
      supabaseUrl: 'https://supabase.cafe.vn',
      apiUrl: 'https://api.cafe.vn',
    });

    expect(headers['Content-Security-Policy']).toContain("default-src 'self'");
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Permissions-Policy']).toContain('geolocation=(self)');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Strict-Transport-Security']).toContain('max-age=');
  });
});
