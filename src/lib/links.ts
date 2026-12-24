/** Origen público de la aplicación, preferiblemente fijado por APP_URL. */
export function appOrigin(request?: Request) {
  const configured = process.env.APP_URL?.replace(/\/$/, '');
  if (configured) return configured;
  if (request) return new URL(request.url).origin;
  return 'http://localhost:3000';
}
