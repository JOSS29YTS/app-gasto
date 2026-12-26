import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

const DEFAULT_DEV_JWT_SECRET = 'dev-only-jwt-secret-do-not-use-in-production-32chars';

function resolveJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 32) {
    if (isProd) {
      throw new Error(
        'JWT_SECRET es obligatorio en producción y debe tener al menos 32 caracteres.'
      );
    }
    return DEFAULT_DEV_JWT_SECRET;
  }
  if (
    isProd &&
    (secret.includes('change-in-production') || secret.includes('cambia-este-secreto'))
  ) {
    throw new Error('JWT_SECRET no puede usar un valor de ejemplo en producción.');
  }
  return secret;
}

const DEFAULT_CORS_ORIGINS = [
  'https://kambio-ve.vercel.app',
  'http://localhost:5173',
  'http://localhost:1420',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'capacitor://localhost',
  'https://localhost',
];

function resolveCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN;
  const list = raw
    ? raw
        .split(',')
        .map((o) => o.trim())
        .filter((o) => Boolean(o) && o !== '*')
    : DEFAULT_CORS_ORIGINS;

  if (!list.includes('https://kambio-ve.vercel.app')) {
    list.push('https://kambio-ve.vercel.app');
  }
  return list;
}

export const env = {
  isProd,
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  jwtSecret: resolveJwtSecret(),
  corsOrigins: resolveCorsOrigins(),
};
