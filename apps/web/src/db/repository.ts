import type {
  AccountDTO,
  CardDTO,
  DebtDTO,
  DebtPaymentDTO,
  ExchangeRateDTO,
  RecurringItemDTO,
  TransactionDTO,
} from '@app-gasto/shared';
import {
  calculateAccountBalance,
  calculateDebtSummary,
  computeNextDueDate,
  convertCurrency,
  formatCurrency,
  roundMoney,
} from '@app-gasto/shared';
import { db, type SyncEntityType } from './database';

const RECURRING_TAG_RE = /\[rec:([0-9a-fA-F-]+)\|([^\]]+)\]/;

export function buildRecurringNotes(
  baseNotes: string | null | undefined,
  itemId: string,
  previousDueDate: string
): string {
  const clean = (baseNotes ?? 'Pago recurrente').replace(RECURRING_TAG_RE, '').trim();
  const tag = `[rec:${itemId}|${previousDueDate}]`;
  return clean ? `${clean} ${tag}` : tag;
}

export function parseRecurringTag(
  notes: string | null | undefined
): { itemId: string; previousDueDate: string } | null {
  if (!notes) return null;
  const match = notes.match(RECURRING_TAG_RE);
  if (!match) return null;
  return { itemId: match[1], previousDueDate: match[2] };
}

export function stripRecurringTag(notes: string | null | undefined): string {
  if (!notes) return '';
  return notes.replace(RECURRING_TAG_RE, '').trim();
}

async function enqueue(entityType: SyncEntityType, entityId: string, updatedAt: string) {
  await db.syncOutbox.put({
    key: `${entityType}:${entityId}`,
    entityType,
    entityId,
    updatedAt,
  });
}

export async function saveAccount(
  input: Omit<AccountDTO, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string }
): Promise<AccountDTO> {
  const now = new Date().toISOString();
  const existing = input.id ? await db.accounts.get(input.id) : undefined;
  const record: AccountDTO = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
  await db.transaction('rw', db.accounts, db.syncOutbox, async () => {
    await db.accounts.put(record);
    await enqueue('accounts', record.id, now);
  });
  return record;
}

export async function deleteAccount(id: string): Promise<void> {
  const existing = await db.accounts.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  await db.transaction('rw', db.accounts, db.syncOutbox, async () => {
    await db.accounts.put({ ...existing, deletedAt: now, updatedAt: now });
    await enqueue('accounts', id, now);
  });
}

export async function saveCard(
  input: Omit<CardDTO, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string }
): Promise<CardDTO> {
  const now = new Date().toISOString();
  const existing = input.id ? await db.cards.get(input.id) : undefined;
  const record: CardDTO = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
  await db.transaction('rw', db.cards, db.syncOutbox, async () => {
    await db.cards.put(record);
    await enqueue('cards', record.id, now);
  });
  return record;
}

export async function deleteCard(id: string): Promise<void> {
  const existing = await db.cards.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  await db.transaction('rw', db.cards, db.syncOutbox, async () => {
    await db.cards.put({ ...existing, deletedAt: now, updatedAt: now });
    await enqueue('cards', id, now);
  });
}

export async function saveTransaction(
  input: Omit<TransactionDTO, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string }
): Promise<TransactionDTO> {
  const now = new Date().toISOString();
  const existing = input.id ? await db.transactions.get(input.id) : undefined;
  const record: TransactionDTO = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
  await db.transaction('rw', db.transactions, db.syncOutbox, async () => {
    await db.transactions.put(record);
    await enqueue('transactions', record.id, now);
  });
  return record;
}

export async function deleteTransaction(id: string): Promise<void> {
  const existing = await db.transactions.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  const recMeta = parseRecurringTag(existing.notes);

  await db.transaction(
    'rw',
    [db.transactions, db.recurringItems, db.debtPayments, db.debts, db.syncOutbox],
    async () => {
      await db.transactions.put({ ...existing, deletedAt: now, updatedAt: now });
      await enqueue('transactions', id, now);

      // Si el movimiento venía de un pago recurrente, devolver el recurrente a su fecha anterior
      if (recMeta) {
        const recItem = await db.recurringItems.get(recMeta.itemId);
        if (recItem && !recItem.deletedAt && recItem.nextDueDate > recMeta.previousDueDate) {
          await db.recurringItems.put({
            ...recItem,
            nextDueDate: recMeta.previousDueDate,
            lastPaidAt: null,
            updatedAt: now,
          });
          await enqueue('recurringItems', recItem.id, now);
        }
      }

      // Si el movimiento era un abono de deuda, anular ese abono y recalcular el estado de la deuda
      const linkedPayments = await db.debtPayments
        .filter((p) => p.transactionId === id && !p.deletedAt)
        .toArray();

      for (const payment of linkedPayments) {
        await db.debtPayments.put({ ...payment, deletedAt: now, updatedAt: now });
        await enqueue('debtPayments', payment.id, now);

        const debt = await db.debts.get(payment.debtId);
        if (debt && !debt.deletedAt) {
          const remainingPayments = await db.debtPayments
            .filter((p) => p.debtId === debt.id && !p.deletedAt)
            .toArray();
          const summary = calculateDebtSummary(debt, remainingPayments);
          const nextStatus: DebtDTO['status'] =
            summary.remaining <= 0 ? 'PAID' : summary.paid > 0 ? 'PARTIAL' : 'OPEN';

          await db.debts.put({
            ...debt,
            status: nextStatus,
            updatedAt: now,
          });
          await enqueue('debts', debt.id, now);
        }
      }
    }
  );
}

export async function saveSplitExpense(params: {
  splits: { accountId: string; amount: number }[];
  categoryId: string | null;
  description: string;
  exchangeRate: number;
  transactionDate: string;
}): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction('rw', [db.transactions, db.accounts, db.syncOutbox], async () => {
    const allTx = await db.transactions.filter((t) => !t.deletedAt).toArray();

    for (const split of params.splits) {
      const account = await db.accounts.get(split.accountId);
      if (!account) throw new Error('Cuenta no encontrada.');
      const available = calculateAccountBalance(account, allTx);
      if (split.amount > available + 0.001) {
        throw new Error(
          `Saldo insuficiente en ${account.name} (disponible: ${formatCurrency(available, account.currency)}).`
        );
      }
    }

    const totalParts = params.splits.length;
    for (let i = 0; i < totalParts; i++) {
      const split = params.splits[i];
      const account = await db.accounts.get(split.accountId);
      if (!account) continue;

      const record: TransactionDTO = {
        id: crypto.randomUUID(),
        accountId: account.id,
        destinationAccountId: null,
        cardId: null,
        categoryId: params.categoryId,
        type: 'EXPENSE',
        amount: roundMoney(split.amount),
        currency: account.currency,
        destinationAmount: null,
        destinationCurrency: null,
        exchangeRate: params.exchangeRate,
        feeAmount: 0,
        description:
          totalParts > 1 ? `${params.description} (parte ${i + 1}/${totalParts})` : params.description,
        notes: totalParts > 1 ? 'Pago dividido' : null,
        transactionDate: params.transactionDate,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      await db.transactions.put(record);
      await enqueue('transactions', record.id, now);
    }
  });
}

export async function saveDebt(
  input: Omit<DebtDTO, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string }
): Promise<DebtDTO> {
  const now = new Date().toISOString();
  const existing = input.id ? await db.debts.get(input.id) : undefined;
  const record: DebtDTO = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
  await db.transaction('rw', db.debts, db.syncOutbox, async () => {
    await db.debts.put(record);
    await enqueue('debts', record.id, now);
  });
  return record;
}

export async function deleteDebt(id: string): Promise<void> {
  const existing = await db.debts.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  await db.transaction('rw', db.debts, db.syncOutbox, async () => {
    await db.debts.put({ ...existing, deletedAt: now, updatedAt: now });
    await enqueue('debts', id, now);
  });
}

/**
 * Registra un abono a una deuda y opcionalmente genera la transacción real
 * en la cuenta bancaria/billetera elegida para mantener los saldos cuadrados.
 */
export async function recordDebtPayment(params: {
  debt: DebtDTO;
  amount: number;
  accountId?: string;
  accountAmount?: number;
  exchangeRate?: number;
  notes?: string;
}): Promise<DebtPaymentDTO> {
  const now = new Date().toISOString();
  let transactionId: string | null = null;

  await db.transaction(
    'rw',
    [db.debts, db.debtPayments, db.transactions, db.accounts, db.syncOutbox],
    async () => {
      if (params.accountId) {
        const account = await db.accounts.get(params.accountId);
        if (account) {
          transactionId = crypto.randomUUID();
          const txType = params.debt.direction === 'I_OWE' ? 'EXPENSE' : 'INCOME';
          const txAmount =
            params.accountAmount && params.accountAmount > 0
              ? roundMoney(params.accountAmount)
              : account.currency === params.debt.currency
                ? params.amount
                : convertCurrency(
                    params.amount,
                    params.debt.currency,
                    account.currency,
                    params.exchangeRate ?? 1
                  );

          if (txType === 'EXPENSE') {
            const allTx = await db.transactions.filter((t) => !t.deletedAt).toArray();
            const available = calculateAccountBalance(account, allTx);
            if (txAmount > available + 0.001) {
              throw new Error(
                `Saldo insuficiente en ${account.name} (disponible: ${formatCurrency(available, account.currency)}).`
              );
            }
          }

          const txRecord: TransactionDTO = {
            id: transactionId,
            accountId: account.id,
            destinationAccountId: null,
            cardId: null,
            categoryId: params.debt.categoryId ?? null,
            type: txType,
            amount: Number(txAmount.toFixed(2)),
            currency: account.currency,
            destinationAmount: null,
            destinationCurrency: null,
            exchangeRate: params.exchangeRate ?? null,
            feeAmount: 0,
            description:
              params.debt.direction === 'I_OWE'
                ? `Abono deuda a ${params.debt.personName}`
                : `Cobro deuda de ${params.debt.personName}`,
            notes: params.notes ?? params.debt.description,
            transactionDate: now,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          };

          await db.transactions.put(txRecord);
          await enqueue('transactions', txRecord.id, now);
        }
      }

      const payment: DebtPaymentDTO = {
        id: crypto.randomUUID(),
        debtId: params.debt.id,
        transactionId,
        amount: params.amount,
        exchangeRate: params.exchangeRate ?? null,
        paymentDate: now,
        notes: params.notes ?? null,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      await db.debtPayments.put(payment);
      await enqueue('debtPayments', payment.id, now);

      const allPayments = await db.debtPayments
        .where('debtId')
        .equals(params.debt.id)
        .toArray();
      const summary = calculateDebtSummary(params.debt, allPayments);
      const nextStatus: DebtDTO['status'] =
        summary.remaining <= 0 ? 'PAID' : summary.paid > 0 ? 'PARTIAL' : 'OPEN';

      await db.debts.put({
        ...params.debt,
        status: nextStatus,
        updatedAt: now,
      });
      await enqueue('debts', params.debt.id, now);
    }
  );

  const latest = await db.debtPayments.where('debtId').equals(params.debt.id).last();
  return latest!;
}

export async function saveExchangeRate(rate: number, source = 'MANUAL'): Promise<ExchangeRateDTO> {
  const now = new Date().toISOString();
  const record: ExchangeRateDTO = {
    id: crypto.randomUUID(),
    baseCurrency: 'USD',
    quoteCurrency: 'VES',
    rate,
    source,
    effectiveAt: now,
    createdAt: now,
  };
  await db.transaction('rw', db.exchangeRates, db.syncOutbox, async () => {
    await db.exchangeRates.put(record);
    await enqueue('exchangeRates', record.id, now);
  });
  return record;
}

export async function saveRecurringItem(
  input: Omit<RecurringItemDTO, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string }
): Promise<RecurringItemDTO> {
  const now = new Date().toISOString();
  const existing = input.id ? await db.recurringItems.get(input.id) : undefined;
  const record: RecurringItemDTO = {
    ...input,
    id: input.id ?? crypto.randomUUID(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: null,
  };
  await db.transaction('rw', db.recurringItems, db.syncOutbox, async () => {
    await db.recurringItems.put(record);
    await enqueue('recurringItems', record.id, now);
  });
  return record;
}

export async function deleteRecurringItem(id: string): Promise<void> {
  const existing = await db.recurringItems.get(id);
  if (!existing) return;
  const now = new Date().toISOString();
  await db.transaction('rw', db.recurringItems, db.syncOutbox, async () => {
    await db.recurringItems.put({ ...existing, deletedAt: now, updatedAt: now });
    await enqueue('recurringItems', id, now);
  });
}

/**
 * Registra el pago/cobro de un gasto o ingreso recurrente:
 * 1. Crea la transacción real en la cuenta seleccionada.
 * 2. Actualiza lastPaidAt y avanza nextDueDate al siguiente ciclo.
 */
export async function payRecurringItem(params: {
  item: RecurringItemDTO;
  accountId?: string;
  payments?: { accountId: string; amount: number }[];
  exchangeRate: number;
}): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(
    'rw',
    [db.recurringItems, db.transactions, db.accounts, db.syncOutbox],
    async () => {
      const allTx = await db.transactions.filter((t) => !t.deletedAt).toArray();

      let resolvedPayments: { account: AccountDTO; amount: number }[] = [];

      if (params.payments && params.payments.length > 0) {
        for (const p of params.payments) {
          const account = await db.accounts.get(p.accountId);
          if (!account) throw new Error('Cuenta no encontrada.');
          resolvedPayments.push({ account, amount: roundMoney(p.amount) });
        }
      } else if (params.accountId) {
        const account = await db.accounts.get(params.accountId);
        if (!account) throw new Error('Cuenta no encontrada.');
        const converted = convertCurrency(
          params.item.amount,
          params.item.currency,
          account.currency,
          params.exchangeRate
        );
        resolvedPayments = [{ account, amount: roundMoney(converted) }];
      } else {
        throw new Error('Selecciona al menos una cuenta.');
      }

      // Validar saldo disponible para gastos
      if (params.item.type === 'EXPENSE') {
        const totalsByAccount = new Map<string, { account: AccountDTO; needed: number }>();
        for (const p of resolvedPayments) {
          const prev = totalsByAccount.get(p.account.id);
          totalsByAccount.set(p.account.id, {
            account: p.account,
            needed: roundMoney((prev?.needed ?? 0) + p.amount),
          });
        }
        for (const { account, needed } of totalsByAccount.values()) {
          const available = calculateAccountBalance(account, allTx);
          if (needed > available + 0.001) {
            throw new Error(
              `Saldo insuficiente en ${account.name} (disponible: ${formatCurrency(available, account.currency)}, requerido: ${formatCurrency(needed, account.currency)}).`
            );
          }
        }
      }

      const taggedNotes = buildRecurringNotes(
        params.item.notes,
        params.item.id,
        params.item.nextDueDate
      );

      const isSplit = resolvedPayments.length > 1;
      for (let i = 0; i < resolvedPayments.length; i++) {
        const { account, amount } = resolvedPayments[i];
        const txRecord: TransactionDTO = {
          id: crypto.randomUUID(),
          accountId: account.id,
          destinationAccountId: null,
          cardId: params.item.cardId ?? null,
          categoryId: params.item.categoryId ?? null,
          type: params.item.type,
          amount: roundMoney(amount),
          currency: account.currency,
          destinationAmount: null,
          destinationCurrency: null,
          exchangeRate: params.exchangeRate,
          feeAmount: 0,
          description: isSplit
            ? `${params.item.title} (parte ${i + 1}/${resolvedPayments.length})`
            : params.item.title,
          notes: taggedNotes,
          transactionDate: now,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
        };

        await db.transactions.put(txRecord);
        await enqueue('transactions', txRecord.id, now);
      }

      const updatedItem: RecurringItemDTO = {
        ...params.item,
        lastPaidAt: now,
        nextDueDate: computeNextDueDate(params.item.nextDueDate, params.item.frequency),
        updatedAt: now,
      };
      await db.recurringItems.put(updatedItem);
      await enqueue('recurringItems', updatedItem.id, now);
    }
  );
}
