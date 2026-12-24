import type { NextConfig } from 'next';

/**
 * Cabeceras de seguridad para toda la aplicación, no solo para el formulario
 * público. La CSP admite estilos y scripts en línea porque Next los inyecta;
 * el siguiente paso sería un nonce por petición desde middleware.
 */
const csp = [
  "default-src 'self'",
  // Next.js development bundles need eval; production must not allow it.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Local development uses HTTP; upgrading assets breaks loading in some browsers.
  ...(process.env.NODE_ENV === 'production' ? ['upgrade-insecure-requests'] : []),
].join('; ');

const base = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=(), interest-cohort=()' },
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' }]
    : []),
];

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  // Garantiza que Vercel empaquete las fuentes y el logo personalizado usados por pdf.ts.
  outputFileTracingIncludes: {
    '/api/public/[token]': ['./src/assets/**/*'],
    '/api/consents/[id]/revocation-pdf': ['./src/assets/**/*'],
  },
  async headers() {
    return [
      { source: '/:path*', headers: base },
      { source: '/c/:path*', headers: [...base, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Cache-Control', value: 'private, no-store' }] },
      { source: '/dashboard/:path*', headers: [...base, { key: 'Cache-Control', value: 'private, no-store' }] },
      { source: '/api/:path*', headers: [...base, { key: 'Cache-Control', value: 'private, no-store' }] },
    ];
  },
};
export default nextConfig;
