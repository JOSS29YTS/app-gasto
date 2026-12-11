import type {
  AccountDTO,
  CardDTO,
  DebtDTO,
  DebtPaymentDTO,
  ExchangeRateDTO,
  RecurringItemDTO,
  TransactionDTO,
} from '@app-gasto/shared';
import { calculateDebtSummary, computeNextDueDate } from '@app-gasto/shared';
import { db, type SyncEntityType } from './database';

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
  await db.transaction('rw', db.transactions, db.syncOutbox, async () => {
    await db.transactions.put({ ...existing, deletedAt: now, updatedAt: now });
    await enqueue('transactions', id, now);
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
            account.currency === params.debt.currency
              ? params.amount
              : params.exchangeRate
                ? account.currency === 'VES'
                  ? params.amount * params.exchangeRate
                  : params.amount / params.exchangeRate
                : params.amount;

          const txRecord: TransactionDTO = {
            id: transactionId,
            accountId: account.id,
            destinationAccountId: null,
            cardId: null,
            categoryId: null,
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
  accountId: string;
  exchangeRate: number;
}): Promise<void> {
  const now = new Date().toISOString();
  await db.transaction(
    'rw',
    [db.recurringItems, db.transactions, db.accounts, db.syncOutbox],
    async () => {
      const account = await db.accounts.get(params.accountId);
      if (!account) return;

      const txAmount =
        account.currency === params.item.currency
          ? params.item.amount
          : account.currency === 'VES'
            ? params.item.amount * params.exchangeRate
            : params.item.amount / params.exchangeRate;

      const txRecord: TransactionDTO = {
        id: crypto.randomUUID(),
        accountId: account.id,
        destinationAccountId: null,
        cardId: params.item.cardId ?? null,
        categoryId: params.item.categoryId ?? null,
        type: params.item.type,
        amount: Number(txAmount.toFixed(2)),
        currency: account.currency,
        destinationAmount: null,
        destinationCurrency: null,
        exchangeRate: params.exchangeRate,
        feeAmount: 0,
        description: params.item.title,
        notes: params.item.notes ?? 'Pago recurrente',
        transactionDate: now,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };

      await db.transactions.put(txRecord);
      await enqueue('transactions', txRecord.id, now);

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
