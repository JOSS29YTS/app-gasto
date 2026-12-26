import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { strictIsoDateOrDatetimeSchema, syncPushPayloadSchema } from '@app-gasto/shared';
import { prisma } from '../../lib/prisma.js';

class ResourceNotFoundError extends Error {
  constructor() {
    super('Recurso no encontrado.');
    this.name = 'ResourceNotFoundError';
  }
}

async function assertAccountOwned(
  tx: Prisma.TransactionClient,
  accountId: string | null | undefined,
  userId: string
): Promise<void> {
  if (!accountId) return;
  const account = await tx.account.findUnique({
    where: { id: accountId },
    select: { userId: true },
  });
  if (!account || account.userId !== userId) {
    throw new ResourceNotFoundError();
  }
}

async function assertCardOwned(
  tx: Prisma.TransactionClient,
  cardId: string | null | undefined,
  userId: string
): Promise<void> {
  if (!cardId) return;
  const card = await tx.card.findUnique({
    where: { id: cardId },
    select: { userId: true },
  });
  if (!card || card.userId !== userId) {
    throw new ResourceNotFoundError();
  }
}

async function assertCategoryOwned(
  tx: Prisma.TransactionClient,
  categoryId: string | null | undefined,
  userId: string
): Promise<void> {
  if (!categoryId) return;
  const category = await tx.category.findUnique({
    where: { id: categoryId },
    select: { userId: true },
  });
  if (!category || category.userId !== userId) {
    throw new ResourceNotFoundError();
  }
}

async function assertTransactionOwned(
  tx: Prisma.TransactionClient,
  transactionId: string | null | undefined,
  userId: string
): Promise<void> {
  if (!transactionId) return;
  const transaction = await tx.transaction.findUnique({
    where: { id: transactionId },
    select: { userId: true },
  });
  if (!transaction || transaction.userId !== userId) {
    throw new ResourceNotFoundError();
  }
}

export async function syncRoutes(app: FastifyInstance) {
  app.post('/api/v1/sync/push', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = syncPushPayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message ?? 'Payload de sincronización inválido.';
      return reply.status(400).send({
        error: firstIssue,
      });
    }

    const userId = request.user.sub;
    const payload = parsed.data;

    try {
      await prisma.$transaction(async (tx) => {
        const categoryIdRemap = new Map<string, string>();
        const resolveCategoryId = (categoryId: string | null | undefined): string | null => {
          if (!categoryId) return null;
          return categoryIdRemap.get(categoryId) ?? categoryId;
        };

        // 1. Categories
        for (const item of payload.categories) {
          const existing = await tx.category.findUnique({
            where: { id: item.id },
            select: { userId: true, updatedAt: true },
          });
          if (existing && existing.userId !== userId) {
            throw new ResourceNotFoundError();
          }
          const incomingUpdated = new Date(item.updatedAt);
          if (existing && existing.updatedAt > incomingUpdated) continue;

          const normalizedName = item.name.trim();

          // Evitar duplicados activos con el mismo nombre y tipo para el mismo usuario
          if (!existing && !item.deletedAt) {
            const canonical = await tx.category.findFirst({
              where: {
                userId,
                type: item.type,
                deletedAt: null,
                name: { equals: normalizedName, mode: 'insensitive' },
              },
              orderBy: { createdAt: 'asc' },
              select: { id: true },
            });

            if (canonical) {
              categoryIdRemap.set(item.id, canonical.id);
              const now = new Date();
              await tx.category.create({
                data: {
                  id: item.id,
                  userId,
                  name: normalizedName,
                  type: item.type,
                  icon: item.icon,
                  color: item.color,
                  isDefault: item.isDefault,
                  createdAt: new Date(item.createdAt),
                  updatedAt: now,
                  deletedAt: now,
                },
              });
              continue;
            }
          }

          await tx.category.upsert({
            where: { id: item.id },
            create: {
              id: item.id,
              userId,
              name: normalizedName,
              type: item.type,
              icon: item.icon,
              color: item.color,
              isDefault: item.isDefault,
              createdAt: new Date(item.createdAt),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
            update: {
              name: normalizedName,
              type: item.type,
              icon: item.icon,
              color: item.color,
              isDefault: item.isDefault,
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
          });
        }

        // 2. Accounts
        for (const item of payload.accounts) {
          const existing = await tx.account.findUnique({
            where: { id: item.id },
            select: { userId: true, updatedAt: true },
          });
          if (existing && existing.userId !== userId) {
            throw new ResourceNotFoundError();
          }
          const incomingUpdated = new Date(item.updatedAt);
          if (existing && existing.updatedAt > incomingUpdated) continue;

          await tx.account.upsert({
            where: { id: item.id },
            create: {
              id: item.id,
              userId,
              name: item.name,
              institution: item.institution,
              accountType: item.accountType,
              currency: item.currency,
              initialBalance: item.initialBalance,
              color: item.color,
              icon: item.icon,
              isArchived: item.isArchived,
              createdAt: new Date(item.createdAt),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
            update: {
              name: item.name,
              institution: item.institution,
              accountType: item.accountType,
              currency: item.currency,
              initialBalance: item.initialBalance,
              color: item.color,
              icon: item.icon,
              isArchived: item.isArchived,
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
          });
        }

        // 3. Cards
        for (const item of payload.cards) {
          const existing = await tx.card.findUnique({
            where: { id: item.id },
            select: { userId: true, updatedAt: true },
          });
          if (existing && existing.userId !== userId) {
            throw new ResourceNotFoundError();
          }
          await assertAccountOwned(tx, item.accountId, userId);

          const incomingUpdated = new Date(item.updatedAt);
          if (existing && existing.updatedAt > incomingUpdated) continue;

          await tx.card.upsert({
            where: { id: item.id },
            create: {
              id: item.id,
              userId,
              accountId: item.accountId ?? null,
              alias: item.alias,
              cardType: item.cardType,
              brand: item.brand,
              lastFour: item.lastFour,
              currency: item.currency,
              creditLimit: item.creditLimit ?? null,
              billingDay: item.billingDay ?? null,
              dueDay: item.dueDay ?? null,
              expiryMonthYear: item.expiryMonthYear ?? null,
              color: item.color,
              isActive: item.isActive,
              createdAt: new Date(item.createdAt),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
            update: {
              accountId: item.accountId ?? null,
              alias: item.alias,
              cardType: item.cardType,
              brand: item.brand,
              lastFour: item.lastFour,
              currency: item.currency,
              creditLimit: item.creditLimit ?? null,
              billingDay: item.billingDay ?? null,
              dueDay: item.dueDay ?? null,
              expiryMonthYear: item.expiryMonthYear ?? null,
              color: item.color,
              isActive: item.isActive,
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
          });
        }

        // 4. Transactions
        for (const item of payload.transactions) {
          const existing = await tx.transaction.findUnique({
            where: { id: item.id },
            select: { userId: true, updatedAt: true },
          });
          if (existing && existing.userId !== userId) {
            throw new ResourceNotFoundError();
          }
          const resolvedCatId = resolveCategoryId(item.categoryId);
          await assertAccountOwned(tx, item.accountId, userId);
          await assertAccountOwned(tx, item.destinationAccountId, userId);
          await assertCardOwned(tx, item.cardId, userId);
          await assertCategoryOwned(tx, resolvedCatId, userId);

          const incomingUpdated = new Date(item.updatedAt);
          if (existing && existing.updatedAt > incomingUpdated) continue;

          await tx.transaction.upsert({
            where: { id: item.id },
            create: {
              id: item.id,
              userId,
              accountId: item.accountId,
              destinationAccountId: item.destinationAccountId ?? null,
              cardId: item.cardId ?? null,
              categoryId: resolvedCatId,
              type: item.type,
              amount: item.amount,
              currency: item.currency,
              destinationAmount: item.destinationAmount ?? null,
              destinationCurrency: item.destinationCurrency ?? null,
              exchangeRate: item.exchangeRate ?? null,
              feeAmount: item.feeAmount ?? 0,
              description: item.description,
              notes: item.notes ?? null,
              transactionDate: new Date(item.transactionDate),
              createdAt: new Date(item.createdAt),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
            update: {
              accountId: item.accountId,
              destinationAccountId: item.destinationAccountId ?? null,
              cardId: item.cardId ?? null,
              categoryId: resolvedCatId,
              type: item.type,
              amount: item.amount,
              currency: item.currency,
              destinationAmount: item.destinationAmount ?? null,
              destinationCurrency: item.destinationCurrency ?? null,
              exchangeRate: item.exchangeRate ?? null,
              feeAmount: item.feeAmount ?? 0,
              description: item.description,
              notes: item.notes ?? null,
              transactionDate: new Date(item.transactionDate),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
          });
        }

        // 5. Debts
        for (const item of payload.debts) {
          const existing = await tx.debt.findUnique({
            where: { id: item.id },
            select: { userId: true, updatedAt: true },
          });
          if (existing && existing.userId !== userId) {
            throw new ResourceNotFoundError();
          }
          const resolvedCatId = resolveCategoryId(item.categoryId);
          await assertCategoryOwned(tx, resolvedCatId, userId);

          const incomingUpdated = new Date(item.updatedAt);
          if (existing && existing.updatedAt > incomingUpdated) continue;

          await tx.debt.upsert({
            where: { id: item.id },
            create: {
              id: item.id,
              userId,
              categoryId: resolvedCatId,
              direction: item.direction,
              personName: item.personName,
              description: item.description,
              totalAmount: item.totalAmount,
              currency: item.currency,
              status: item.status,
              startDate: new Date(item.startDate),
              dueDate: item.dueDate ? new Date(item.dueDate) : null,
              createdAt: new Date(item.createdAt),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
            update: {
              categoryId: resolvedCatId,
              direction: item.direction,
              personName: item.personName,
              description: item.description,
              totalAmount: item.totalAmount,
              currency: item.currency,
              status: item.status,
              startDate: new Date(item.startDate),
              dueDate: item.dueDate ? new Date(item.dueDate) : null,
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
          });
        }

        // 6. Debt Payments
        for (const item of payload.debtPayments) {
          const parentDebt = await tx.debt.findUnique({
            where: { id: item.debtId },
            select: { userId: true },
          });
          if (!parentDebt || parentDebt.userId !== userId) {
            throw new ResourceNotFoundError();
          }

          const existing = await tx.debtPayment.findUnique({
            where: { id: item.id },
            select: { updatedAt: true, debt: { select: { userId: true } } },
          });
          if (existing && existing.debt.userId !== userId) {
            throw new ResourceNotFoundError();
          }
          await assertTransactionOwned(tx, item.transactionId, userId);

          const incomingUpdated = new Date(item.updatedAt);
          if (existing && existing.updatedAt > incomingUpdated) continue;

          await tx.debtPayment.upsert({
            where: { id: item.id },
            create: {
              id: item.id,
              debtId: item.debtId,
              transactionId: item.transactionId ?? null,
              amount: item.amount,
              exchangeRate: item.exchangeRate ?? null,
              paymentDate: new Date(item.paymentDate),
              notes: item.notes ?? null,
              createdAt: new Date(item.createdAt),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
            update: {
              transactionId: item.transactionId ?? null,
              amount: item.amount,
              exchangeRate: item.exchangeRate ?? null,
              paymentDate: new Date(item.paymentDate),
              notes: item.notes ?? null,
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
          });
        }

        // 7. Exchange Rates
        for (const item of payload.exchangeRates) {
          const existing = await tx.exchangeRate.findUnique({
            where: { id: item.id },
            select: { userId: true },
          });
          if (existing) {
            if (existing.userId !== userId) {
              throw new ResourceNotFoundError();
            }
            continue;
          }

          await tx.exchangeRate.create({
            data: {
              id: item.id,
              userId,
              baseCurrency: item.baseCurrency,
              quoteCurrency: item.quoteCurrency,
              rate: item.rate,
              source: item.source,
              effectiveAt: new Date(item.effectiveAt),
              createdAt: new Date(item.createdAt),
            },
          });
        }

        // 8. Recurring Items
        for (const item of payload.recurringItems) {
          const existing = await tx.recurringItem.findUnique({
            where: { id: item.id },
            select: { userId: true, updatedAt: true },
          });
          if (existing && existing.userId !== userId) {
            throw new ResourceNotFoundError();
          }
          const resolvedCatId = resolveCategoryId(item.categoryId);
          await assertAccountOwned(tx, item.accountId, userId);
          await assertCardOwned(tx, item.cardId, userId);
          await assertCategoryOwned(tx, resolvedCatId, userId);

          const incomingUpdated = new Date(item.updatedAt);
          if (existing && existing.updatedAt > incomingUpdated) continue;

          await tx.recurringItem.upsert({
            where: { id: item.id },
            create: {
              id: item.id,
              userId,
              accountId: item.accountId ?? null,
              cardId: item.cardId ?? null,
              categoryId: resolvedCatId,
              type: item.type,
              title: item.title,
              amount: item.amount,
              currency: item.currency,
              frequency: item.frequency,
              nextDueDate: new Date(item.nextDueDate),
              lastPaidAt: item.lastPaidAt ? new Date(item.lastPaidAt) : null,
              notes: item.notes ?? null,
              isActive: item.isActive,
              createdAt: new Date(item.createdAt),
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
            update: {
              accountId: item.accountId ?? null,
              cardId: item.cardId ?? null,
              categoryId: resolvedCatId,
              type: item.type,
              title: item.title,
              amount: item.amount,
              currency: item.currency,
              frequency: item.frequency,
              nextDueDate: new Date(item.nextDueDate),
              lastPaidAt: item.lastPaidAt ? new Date(item.lastPaidAt) : null,
              notes: item.notes ?? null,
              isActive: item.isActive,
              updatedAt: incomingUpdated,
              deletedAt: item.deletedAt ? new Date(item.deletedAt) : null,
            },
          });
        }
      });
    } catch (err) {
      if (err instanceof ResourceNotFoundError) {
        return reply.status(404).send({ error: 'Recurso no encontrado.' });
      }
      throw err;
    }

    return reply.send({ ok: true, serverTime: new Date().toISOString() });
  });

  app.get('/api/v1/sync/pull', { preHandler: [app.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { since } = request.query as { since?: string };

    let updatedFilter: { gte: Date } | undefined;
    if (since !== undefined && since !== '') {
      const parsedSince = strictIsoDateOrDatetimeSchema.safeParse(since);
      if (!parsedSince.success) {
        return reply.status(400).send({ error: 'Parámetro de fecha since inválido.' });
      }
      updatedFilter = { gte: new Date(parsedSince.data) };
    }

    const [
      accounts,
      cards,
      categories,
      transactions,
      debts,
      debtPayments,
      exchangeRates,
      recurringItems,
    ] = await Promise.all([
      prisma.account.findMany({
        where: { userId, ...(updatedFilter ? { updatedAt: updatedFilter } : {}) },
      }),
      prisma.card.findMany({
        where: { userId, ...(updatedFilter ? { updatedAt: updatedFilter } : {}) },
      }),
      prisma.category.findMany({
        where: { userId, ...(updatedFilter ? { updatedAt: updatedFilter } : {}) },
      }),
      prisma.transaction.findMany({
        where: { userId, ...(updatedFilter ? { updatedAt: updatedFilter } : {}) },
      }),
      prisma.debt.findMany({
        where: { userId, ...(updatedFilter ? { updatedAt: updatedFilter } : {}) },
      }),
      prisma.debtPayment.findMany({
        where: {
          debt: { userId },
          ...(updatedFilter ? { updatedAt: updatedFilter } : {}),
        },
      }),
      prisma.exchangeRate.findMany({
        where: { userId, ...(updatedFilter ? { createdAt: updatedFilter } : {}) },
        orderBy: { effectiveAt: 'desc' },
        take: 50,
      }),
      prisma.recurringItem.findMany({
        where: { userId, ...(updatedFilter ? { updatedAt: updatedFilter } : {}) },
      }),
    ]);

    return reply.send({
      serverTime: new Date().toISOString(),
      accounts: accounts.map((a) => ({
        id: a.id,
        name: a.name,
        institution: a.institution,
        accountType: a.accountType,
        currency: a.currency,
        initialBalance: Number(a.initialBalance),
        color: a.color,
        icon: a.icon,
        isArchived: a.isArchived,
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
        deletedAt: a.deletedAt?.toISOString() ?? null,
      })),
      cards: cards.map((c) => ({
        id: c.id,
        accountId: c.accountId,
        alias: c.alias,
        cardType: c.cardType,
        brand: c.brand,
        lastFour: c.lastFour,
        currency: c.currency,
        creditLimit: c.creditLimit !== null ? Number(c.creditLimit) : null,
        billingDay: c.billingDay,
        dueDay: c.dueDay,
        expiryMonthYear: c.expiryMonthYear,
        color: c.color,
        isActive: c.isActive,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: c.deletedAt?.toISOString() ?? null,
      })),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        icon: c.icon,
        color: c.color,
        isDefault: c.isDefault,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: c.deletedAt?.toISOString() ?? null,
      })),
      transactions: transactions.map((t) => ({
        id: t.id,
        accountId: t.accountId,
        destinationAccountId: t.destinationAccountId,
        cardId: t.cardId,
        categoryId: t.categoryId,
        type: t.type,
        amount: Number(t.amount),
        currency: t.currency,
        destinationAmount: t.destinationAmount !== null ? Number(t.destinationAmount) : null,
        destinationCurrency: t.destinationCurrency,
        exchangeRate: t.exchangeRate !== null ? Number(t.exchangeRate) : null,
        feeAmount: Number(t.feeAmount),
        description: t.description,
        notes: t.notes,
        transactionDate: t.transactionDate.toISOString(),
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        deletedAt: t.deletedAt?.toISOString() ?? null,
      })),
      debts: debts.map((d) => ({
        id: d.id,
        categoryId: d.categoryId,
        direction: d.direction,
        personName: d.personName,
        description: d.description,
        totalAmount: Number(d.totalAmount),
        currency: d.currency,
        status: d.status,
        startDate: d.startDate.toISOString(),
        dueDate: d.dueDate?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
        deletedAt: d.deletedAt?.toISOString() ?? null,
      })),
      debtPayments: debtPayments.map((p) => ({
        id: p.id,
        debtId: p.debtId,
        transactionId: p.transactionId,
        amount: Number(p.amount),
        exchangeRate: p.exchangeRate !== null ? Number(p.exchangeRate) : null,
        paymentDate: p.paymentDate.toISOString(),
        notes: p.notes,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        deletedAt: p.deletedAt?.toISOString() ?? null,
      })),
      exchangeRates: exchangeRates.map((r) => ({
        id: r.id,
        baseCurrency: r.baseCurrency,
        quoteCurrency: r.quoteCurrency,
        rate: Number(r.rate),
        source: r.source,
        effectiveAt: r.effectiveAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
      })),
      recurringItems: recurringItems.map((r) => ({
        id: r.id,
        accountId: r.accountId,
        cardId: r.cardId,
        categoryId: r.categoryId,
        type: r.type,
        title: r.title,
        amount: Number(r.amount),
        currency: r.currency,
        frequency: r.frequency,
        nextDueDate: r.nextDueDate.toISOString(),
        lastPaidAt: r.lastPaidAt?.toISOString() ?? null,
        notes: r.notes,
        isActive: r.isActive,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt?.toISOString() ?? null,
      })),
    });
  });
}
