import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import {
  DEFAULT_CATEGORIES,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
} from '@app-gasto/shared';
import { prisma } from '../../lib/prisma.js';

const REFRESH_TTL_DAYS = 30;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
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
