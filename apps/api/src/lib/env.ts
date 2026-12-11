import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '0.0.0.0',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-jwt-secret-change-in-production-32chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret-change-in-production-32chars',
  corsOrigins: (
    process.env.CORS_ORIGIN ??
    'http://localhost:5173,http://localhost:1420,capacitor://localhost,https://localhost'
  )
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
};
