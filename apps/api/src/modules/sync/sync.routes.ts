import type { FastifyInstance } from 'fastify';
import { syncPushPayloadSchema } from '@app-gasto/shared';
import { prisma } from '../../lib/prisma.js';

export async function syncRoutes(app: FastifyInstance) {
  app.post('/api/v1/sync/push', { preHandler: [app.authenticate] }, async (request, reply) => {
    const parsed = syncPushPayloadSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Payload de sincronización inválido',
        details: parsed.error.flatten(),
      });
    }

    const userId = request.user.sub;
    const payload = parsed.data;

    await prisma.$transaction(async (tx) => {
      const categoryIdRemap = new Map<string, string>();
      const resolveCategoryId = (categoryId: string | null | undefined): string | null => {
        if (!categoryId) return null;
        return categoryIdRemap.get(categoryId) ?? categoryId;
      };

      // 1. Categories
      for (const item of payload.categories) {
        const existing = await tx.category.findUnique({ where: { id: item.id } });
        if (existing && existing.userId !== userId) continue;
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
          });

          if (canonical) {
            categoryIdRemap.set(item.id, canonical.id);
            const now = new Date();
            // Guardar como soft-deleted para que clientes antiguos lo limpien en su próximo pull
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
        const existing = await tx.account.findUnique({ where: { id: item.id } });
        if (existing && existing.userId !== userId) continue;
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
        const existing = await tx.card.findUnique({ where: { id: item.id } });
        if (existing && existing.userId !== userId) continue;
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
        const existing = await tx.transaction.findUnique({ where: { id: item.id } });
        if (existing && existing.userId !== userId) continue;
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
            categoryId: resolveCategoryId(item.categoryId),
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
            categoryId: resolveCategoryId(item.categoryId),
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
        const existing = await tx.debt.findUnique({ where: { id: item.id } });
        if (existing && existing.userId !== userId) continue;
        const incomingUpdated = new Date(item.updatedAt);
        if (existing && existing.updatedAt > incomingUpdated) continue;

        await tx.debt.upsert({
          where: { id: item.id },
          create: {
            id: item.id,
            userId,
            categoryId: resolveCategoryId(item.categoryId),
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
            categoryId: resolveCategoryId(item.categoryId),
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
        const parentDebt = await tx.debt.findUnique({ where: { id: item.debtId } });
        if (!parentDebt || parentDebt.userId !== userId) continue;

        const existing = await tx.debtPayment.findUnique({ where: { id: item.id } });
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
        const existing = await tx.exchangeRate.findUnique({ where: { id: item.id } });
        if (existing) continue;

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
        const existing = await tx.recurringItem.findUnique({ where: { id: item.id } });
        if (existing && existing.userId !== userId) continue;
        const incomingUpdated = new Date(item.updatedAt);
        if (existing && existing.updatedAt > incomingUpdated) continue;

        await tx.recurringItem.upsert({
          where: { id: item.id },
          create: {
            id: item.id,
            userId,
            accountId: item.accountId ?? null,
            cardId: item.cardId ?? null,
            categoryId: resolveCategoryId(item.categoryId),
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
            categoryId: resolveCategoryId(item.categoryId),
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

    return reply.send({ ok: true, serverTime: new Date().toISOString() });
  });

  app.get('/api/v1/sync/pull', { preHandler: [app.authenticate] }, async (request, reply) => {
    const userId = request.user.sub;
    const { since } = request.query as { since?: string };
    const sinceDate = since ? new Date(since) : undefined;
    const updatedFilter =
      sinceDate && !Number.isNaN(sinceDate.getTime()) ? { gte: sinceDate } : undefined;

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
        ...a,
        initialBalance: Number(a.initialBalance),
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
        deletedAt: a.deletedAt?.toISOString() ?? null,
      })),
      cards: cards.map((c) => ({
        ...c,
        creditLimit: c.creditLimit !== null ? Number(c.creditLimit) : null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: c.deletedAt?.toISOString() ?? null,
      })),
      categories: categories.map((c) => ({
        ...c,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        deletedAt: c.deletedAt?.toISOString() ?? null,
      })),
      transactions: transactions.map((t) => ({
        ...t,
        amount: Number(t.amount),
        destinationAmount: t.destinationAmount !== null ? Number(t.destinationAmount) : null,
        exchangeRate: t.exchangeRate !== null ? Number(t.exchangeRate) : null,
        feeAmount: Number(t.feeAmount),
        transactionDate: t.transactionDate.toISOString(),
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        deletedAt: t.deletedAt?.toISOString() ?? null,
      })),
      debts: debts.map((d) => ({
        ...d,
        totalAmount: Number(d.totalAmount),
        startDate: d.startDate.toISOString(),
        dueDate: d.dueDate?.toISOString() ?? null,
        createdAt: d.createdAt.toISOString(),
        updatedAt: d.updatedAt.toISOString(),
        deletedAt: d.deletedAt?.toISOString() ?? null,
      })),
      debtPayments: debtPayments.map((p) => ({
        ...p,
        amount: Number(p.amount),
        exchangeRate: p.exchangeRate !== null ? Number(p.exchangeRate) : null,
        paymentDate: p.paymentDate.toISOString(),
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        deletedAt: p.deletedAt?.toISOString() ?? null,
      })),
      exchangeRates: exchangeRates.map((r) => ({
        ...r,
        rate: Number(r.rate),
        effectiveAt: r.effectiveAt.toISOString(),
        createdAt: r.createdAt.toISOString(),
      })),
      recurringItems: recurringItems.map((r) => ({
        ...r,
        amount: Number(r.amount),
        nextDueDate: r.nextDueDate.toISOString(),
        lastPaidAt: r.lastPaidAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
        deletedAt: r.deletedAt?.toISOString() ?? null,
      })),
    });
  });
}
