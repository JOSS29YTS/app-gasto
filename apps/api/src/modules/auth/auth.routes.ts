import crypto from 'node:crypto';
import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  DEFAULT_CATEGORIES,
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
} from '@app-gasto/shared';
import { env } from '../../lib/env.js';
import { prisma } from '../../lib/prisma.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { sendAccountCreatedEmail, sendPasswordResetCodeEmail } from '../../lib/mailer.js';

const REFRESH_COOKIE_NAME = 'kambio_refresh';
const REFRESH_TTL_DAYS = 30;
const REFRESH_TTL_SECONDS = REFRESH_TTL_DAYS * 24 * 60 * 60;
const RESET_CODE_TTL_MINUTES = 15;
const MAX_RESET_ATTEMPTS = 5;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeHashEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function setRefreshCookie(reply: FastifyReply, rawRefresh: string) {
  reply.setCookie(REFRESH_COOKIE_NAME, rawRefresh, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/api/v1/auth',
    maxAge: REFRESH_TTL_SECONDS,
  });
}

function clearRefreshCookie(reply: FastifyReply) {
  reply.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? 'none' : 'lax',
    path: '/api/v1/auth',
  });
}

async function issueTokens(
  app: FastifyInstance,
  reply: FastifyReply,
  user: { id: string; email: string },
  deviceInfo?: string
) {
  const accessToken = app.jwt.sign({ sub: user.id, email: user.email });
  const rawRefresh = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawRefresh),
      deviceInfo: deviceInfo ?? null,
      expiresAt,
    },
  });

  setRefreshCookie(reply, rawRefresh);

  return { accessToken, refreshToken: rawRefresh };
}

export async function authRoutes(app: FastifyInstance) {
  app.post(
    '/api/v1/auth/register',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
        return reply.status(400).send({ error: firstIssue });
      }

      const { email, password, fullName, primaryCurrency, secondaryCurrency } = parsed.data;
      const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (existing) {
        return reply.status(409).send({ error: 'Este correo ya está registrado.' });
      }

      const passwordHash = await hashPassword(password);
      const now = new Date();

      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          fullName,
          primaryCurrency,
          secondaryCurrency,
          categories: {
            create: DEFAULT_CATEGORIES.map((cat) => ({
              id: crypto.randomUUID(),
              name: cat.name,
              type: cat.type,
              icon: cat.icon,
              color: cat.color,
              isDefault: true,
              createdAt: now,
              updatedAt: now,
            })),
          },
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          primaryCurrency: true,
          secondaryCurrency: true,
        },
      });

      const tokens = await issueTokens(app, reply, user);

      void sendAccountCreatedEmail({ to: user.email, fullName: user.fullName }).catch((err) => {
        app.log.error({ err, email: user.email }, 'No se pudo enviar correo de aviso de registro');
      });

      return reply.status(201).send({ user, ...tokens });
    }
  );

  app.post(
    '/api/v1/auth/login',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
        return reply.status(400).send({ error: firstIssue });
      }

      const { email, password, deviceInfo } = parsed.data;
      const user = await prisma.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          passwordHash: true,
          fullName: true,
          primaryCurrency: true,
          secondaryCurrency: true,
        },
      });
      if (!user) {
        return reply.status(401).send({ error: 'Credenciales incorrectas.' });
      }

      const { valid, needsRehash } = await verifyPassword(user.passwordHash, password);
      if (!valid) {
        return reply.status(401).send({ error: 'Credenciales incorrectas.' });
      }

      if (needsRehash) {
        const upgradedHash = await hashPassword(password);
        await prisma.user.update({
          where: { id: user.id },
          data: { passwordHash: upgradedHash },
        });
      }

      const tokens = await issueTokens(app, reply, user, deviceInfo);
      return reply.send({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          primaryCurrency: user.primaryCurrency,
          secondaryCurrency: user.secondaryCurrency,
        },
        ...tokens,
      });
    }
  );

  app.post(
    '/api/v1/auth/refresh',
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const cookieToken = request.cookies?.[REFRESH_COOKIE_NAME];
      const bodyParsed = refreshTokenSchema.safeParse(request.body);
      const rawToken = cookieToken ?? (bodyParsed.success ? bodyParsed.data.refreshToken : null);

      if (!rawToken || rawToken.length < 10) {
        clearRefreshCookie(reply);
        return reply.status(401).send({ error: 'Sesión expirada. Inicia sesión nuevamente.' });
      }

      const tokenHash = hashToken(rawToken);
      const stored = await prisma.refreshToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: { id: true, email: true },
          },
        },
      });

      if (!stored) {
        clearRefreshCookie(reply);
        return reply.status(401).send({ error: 'Sesión expirada. Inicia sesión nuevamente.' });
      }

      const now = new Date();

      // Detección de reutilización de refresh token revocado: revocar todas las sesiones del usuario
      if (stored.revokedAt) {
        await prisma.refreshToken.updateMany({
          where: { userId: stored.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        clearRefreshCookie(reply);
        return reply.status(401).send({ error: 'Sesión inválida. Inicia sesión nuevamente.' });
      }

      if (stored.expiresAt < now) {
        clearRefreshCookie(reply);
        return reply.status(401).send({ error: 'Sesión expirada. Inicia sesión nuevamente.' });
      }

      // Rotación de refresh token
      const newRawRefresh = crypto.randomBytes(48).toString('hex');
      const newExpiresAt = new Date(Date.now() + REFRESH_TTL_SECONDS * 1000);

      await prisma.$transaction([
        prisma.refreshToken.update({
          where: { id: stored.id },
          data: { revokedAt: now },
        }),
        prisma.refreshToken.create({
          data: {
            userId: stored.user.id,
            tokenHash: hashToken(newRawRefresh),
            deviceInfo: stored.deviceInfo,
            expiresAt: newExpiresAt,
          },
        }),
      ]);

      const accessToken = app.jwt.sign({ sub: stored.user.id, email: stored.user.email });
      setRefreshCookie(reply, newRawRefresh);

      return reply.send({ accessToken, refreshToken: newRawRefresh });
    }
  );

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const cookieToken = request.cookies?.[REFRESH_COOKIE_NAME];
    const bodyParsed = refreshTokenSchema.safeParse(request.body);
    const rawToken = cookieToken ?? (bodyParsed.success ? bodyParsed.data.refreshToken : null);

    if (rawToken) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(rawToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    clearRefreshCookie(reply);
    return reply.send({ ok: true });
  });

  app.post(
    '/api/v1/auth/forgot-password',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const parsed = forgotPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Ingresa un correo electrónico válido.' });
      }

      const { email } = parsed.data;
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, fullName: true },
      });

      // Respuesta genérica para evitar enumeración de correos registrados
      const genericMessage =
        'Si existe una cuenta con ese correo, enviamos un código de 6 dígitos.';

      if (!user) {
        return reply.send({ ok: true, message: genericMessage });
      }

      const now = new Date();
      const code = crypto.randomInt(100000, 1000000).toString();
      const codeHash = hashToken(`${user.id}:${code}`);
      const expiresAt = new Date(now.getTime() + RESET_CODE_TTL_MINUTES * 60 * 1000);

      await prisma.$transaction([
        prisma.passwordResetCode.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: now },
        }),
        prisma.passwordResetCode.create({
          data: {
            userId: user.id,
            codeHash,
            expiresAt,
          },
        }),
      ]);

      try {
        await sendPasswordResetCodeEmail({
          to: user.email,
          fullName: user.fullName,
          code,
        });
      } catch (err) {
        app.log.error({ err, email: user.email }, 'Error enviando correo de recuperación');
        return reply
          .status(500)
          .send({ error: 'No se pudo enviar el correo de recuperación. Intenta de nuevo.' });
      }

      return reply.send({ ok: true, message: genericMessage });
    }
  );

  app.post(
    '/api/v1/auth/reset-password',
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: '15 minutes',
        },
      },
    },
    async (request, reply) => {
      const parsed = resetPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        const firstIssue = parsed.error.issues[0]?.message ?? 'Datos inválidos.';
        return reply.status(400).send({ error: firstIssue });
      }

      const { email, code, newPassword } = parsed.data;
      const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });

      if (!user) {
        return reply.status(400).send({ error: 'Código inválido o expirado.' });
      }

      const now = new Date();
      const record = await prisma.passwordResetCode.findFirst({
        where: {
          userId: user.id,
          usedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!record || record.attempts >= MAX_RESET_ATTEMPTS) {
        return reply.status(400).send({
          error: 'El código expiró o superó los intentos permitidos. Solicita uno nuevo.',
        });
      }

      const expectedHash = hashToken(`${user.id}:${code}`);
      if (!safeHashEqual(expectedHash, record.codeHash)) {
        await prisma.passwordResetCode.update({
          where: { id: record.id },
          data: { attempts: { increment: 1 } },
        });
        return reply.status(400).send({ error: 'Código incorrecto. Verifica e intenta de nuevo.' });
      }

      const passwordHash = await hashPassword(newPassword);

      await prisma.$transaction([
        prisma.passwordResetCode.update({
          where: { id: record.id },
          data: { usedAt: now },
        }),
        prisma.user.update({
          where: { id: user.id },
          data: { passwordHash },
        }),
        prisma.refreshToken.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: now },
        }),
      ]);

      clearRefreshCookie(reply);
      return reply.send({ ok: true, message: 'Contraseña actualizada correctamente.' });
    }
  );

  app.get('/api/v1/auth/me', { preHandler: [app.authenticate] }, async (request, reply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: {
        id: true,
        email: true,
        fullName: true,
        primaryCurrency: true,
        secondaryCurrency: true,
      },
    });
    if (!user) {
      return reply.status(404).send({ error: 'Usuario no encontrado.' });
    }
    return reply.send({ user });
  });
}
