import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_CATEGORIES,
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
} from '@app-gasto/shared';
import { prisma } from '../../lib/prisma.js';
import { sendAccountCreatedEmail, sendPasswordResetCodeEmail } from '../../lib/mailer.js';

const REFRESH_TTL_DAYS = 30;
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

async function issueTokens(
  app: FastifyInstance,
  user: { id: string; email: string },
  deviceInfo?: string
) {
  const accessToken = app.jwt.sign({ sub: user.id, email: user.email });
  const rawRefresh = crypto.randomBytes(48).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawRefresh),
      deviceInfo: deviceInfo ?? null,
      expiresAt,
    },
  });

  return { accessToken, refreshToken: rawRefresh };
}

export async function authRoutes(app: FastifyInstance) {
  app.post('/api/v1/auth/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }

    const { email, password, fullName, primaryCurrency, secondaryCurrency } = parsed.data;
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return reply.status(409).send({ error: 'Este correo ya está registrado.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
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

    const tokens = await issueTokens(app, user);

    void sendAccountCreatedEmail({ to: user.email, fullName: user.fullName }).catch((err) => {
      app.log.error({ err, email: user.email }, 'No se pudo enviar correo de aviso de registro');
    });

    return reply.status(201).send({ user, ...tokens });
  });

  app.post('/api/v1/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Datos inválidos', details: parsed.error.flatten() });
    }

    const { email, password, deviceInfo } = parsed.data;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return reply.status(401).send({ error: 'Credenciales incorrectas.' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return reply.status(401).send({ error: 'Credenciales incorrectas.' });
    }

    const tokens = await issueTokens(app, user, deviceInfo);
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
  });

  app.post('/api/v1/auth/refresh', async (request, reply) => {
    const parsed = refreshTokenSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Refresh token inválido.' });
    }

    const tokenHash = hashToken(parsed.data.refreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      return reply.status(401).send({ error: 'Sesión expirada. Inicia sesión nuevamente.' });
    }

    const accessToken = app.jwt.sign({ sub: stored.user.id, email: stored.user.email });
    return reply.send({ accessToken });
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const parsed = refreshTokenSchema.safeParse(request.body);
    if (parsed.success) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(parsed.data.refreshToken) },
        data: { revokedAt: new Date() },
      });
    }
    return reply.send({ ok: true });
  });

  app.post('/api/v1/auth/forgot-password', async (request, reply) => {
    const parsed = forgotPasswordSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: 'Ingresa un correo electrónico válido.' });
    }

    const { email } = parsed.data;
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, fullName: true },
    });

    if (!user) {
      return reply
        .status(404)
        .send({ error: 'No existe una cuenta registrada con ese correo.' });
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

    return reply.send({
      ok: true,
      message: 'Enviamos un código de 6 dígitos a tu correo.',
    });
  });

  app.post('/api/v1/auth/reset-password', async (request, reply) => {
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
      return reply
        .status(400)
        .send({ error: 'El código expiró o superó los intentos permitidos. Solicita uno nuevo.' });
    }

    const expectedHash = hashToken(`${user.id}:${code}`);
    if (!safeHashEqual(expectedHash, record.codeHash)) {
      await prisma.passwordResetCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      return reply.status(400).send({ error: 'Código incorrecto. Verifica e intenta de nuevo.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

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

    return reply.send({ ok: true, message: 'Contraseña actualizada correctamente.' });
  });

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
