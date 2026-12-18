export interface SecurityHeadersOptions {
  mode: 'development' | 'preview' | 'production';
  supabaseUrl: string;
  apiUrl: string;
}

const CLOUDINARY_ORIGIN = 'https://res.cloudinary.com';
const CLOUDINARY_UPLOAD_ORIGIN = 'https://api.cloudinary.com';

function extractOrigin(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

function toWebsocketOrigin(origin: string): string {
  if (origin.startsWith('https://')) {
    return `wss://${origin.slice('https://'.length)}`;
  }
  if (origin.startsWith('http://')) {
    return `ws://${origin.slice('http://'.length)}`;
  }
  return origin;
}

export function buildCsp({ mode, supabaseUrl, apiUrl }: SecurityHeadersOptions): string {
  const supabaseOrigin = extractOrigin(supabaseUrl);
  const apiOrigin = extractOrigin(apiUrl);
  const isDev = mode === 'development';

  const connectSources = ["'self'"];
  if (supabaseOrigin) {
    connectSources.push(supabaseOrigin, toWebsocketOrigin(supabaseOrigin));
  }
  if (apiOrigin && !connectSources.includes(apiOrigin)) {
    connectSources.push(apiOrigin);
  }
  connectSources.push(CLOUDINARY_ORIGIN, CLOUDINARY_UPLOAD_ORIGIN);
  if (isDev) {
    connectSources.push('ws://localhost:*', 'ws://127.0.0.1:*');
  }

  // Dev mode requires inline script/style for Vite HMR React Fast Refresh preamble.
  // Preview and production enforce strict CSP with zero unsafe-inline or unsafe-eval.
  const scriptSrc = isDev ? "'self' 'unsafe-inline'" : "'self'";
  const styleSrc = isDev ? "'self' 'unsafe-inline'" : "'self'";

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    "font-src 'self'",
    `img-src 'self' data: ${CLOUDINARY_ORIGIN}`,
    `connect-src ${connectSources.join(' ')}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  return directives.join('; ');
}

export function buildSecurityHeaders(
  options: SecurityHeadersOptions,
): Record<string, string> {
  return {
    'Content-Security-Policy': buildCsp(options),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'geolocation=(self), camera=(), microphone=(), payment=()',
    'X-Frame-Options': 'DENY',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  };
}
