import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { env } from './lib/env.js';
import { prisma } from './lib/prisma.js';
import { registerAuthPlugin } from './plugins/auth.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { syncRoutes } from './modules/sync/sync.routes.js';
import { ratesRoutes } from './modules/rates/rates.routes.js';

const app = Fastify({
  bodyLimit: 1024 * 1024, // 1 MiB
  trustProxy: true,
  logger: {
    level: env.isProd ? 'info' : 'debug',
  },
});

await app.register(cookie);

// Rechazo explícito 403 para orígenes no autorizados antes de llegar a las rutas
app.addHook('onRequest', async (request, reply) => {
  const origin = request.headers.origin;
  if (origin && !env.corsOrigins.includes(origin)) {
    return reply.status(403).send({ error: 'Origen no permitido.' });
  }
});

await app.register(cors, {
  origin: (origin, cb) => {
    if (!origin) return cb(null, true);
    if (env.corsOrigins.includes(origin)) {
      return cb(null, true);
    }
    return cb(null, false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

// Cabeceras de seguridad en todas las respuestas
app.addHook('onSend', async (request, reply, payload) => {
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'DENY');
  reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  if (env.isProd || request.headers['x-forwarded-proto'] === 'https') {
    reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  return payload;
});

await app.register(rateLimit, {
  max: 120,
  timeWindow: '1 minute',
  errorResponseBuilder: () => {
    const err = new Error('Demasiadas solicitudes. Intenta nuevamente más tarde.') as Error & {
      statusCode?: number;
    };
    err.statusCode = 429;
    return err;
  },
});

// Manejador global de errores sanitizado (cero stack traces ni detalles de Prisma/BD)
app.setErrorHandler((err, request, reply) => {
  request.log.error({ err, url: request.url, method: request.method }, 'Error en solicitud');

  const statusCode =
    typeof (err as { statusCode?: number }).statusCode === 'number'
      ? (err as { statusCode: number }).statusCode
      : 500;

  if (statusCode === 429) {
    return reply
      .status(429)
      .send({ error: 'Demasiados intentos. Espera unos minutos e intenta de nuevo.' });
  }

  if (statusCode === 413) {
    return reply.status(413).send({ error: 'El tamaño de la solicitud excede el límite permitido.' });
  }

  if (statusCode === 400 && (err as { code?: string }).code === 'FST_ERR_CTP_INVALID_JSON_BODY') {
    return reply.status(400).send({ error: 'JSON inválido en el cuerpo de la solicitud.' });
  }

  if (statusCode >= 400 && statusCode < 500) {
    return reply.status(statusCode).send({ error: 'Solicitud inválida.' });
  }

  return reply.status(500).send({ error: 'Error interno del servidor.' });
});

await registerAuthPlugin(app);

app.get('/health', async () => {
  return { status: 'ok', timestamp: new Date().toISOString() };
});

await app.register(authRoutes);
await app.register(syncRoutes);
await app.register(ratesRoutes);

const shutdown = async () => {
  await app.close();
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  await app.listen({ port: env.port, host: env.host });
  app.log.info(`API lista en http://${env.host}:${env.port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
