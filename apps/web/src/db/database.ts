import Dexie, { type Table } from 'dexie';
import {
  DEFAULT_CATEGORIES,
  type AccountDTO,
  type CardDTO,
  type CategoryDTO,
  type DebtDTO,
  type DebtPaymentDTO,
  type ExchangeRateDTO,
  type RecurringItemDTO,
  type TransactionDTO,
} from '@app-gasto/shared';

export type SyncEntityType =
  | 'accounts'
  | 'cards'
  | 'categories'
  | 'transactions'
  | 'debts'
  | 'debtPayments'
  | 'exchangeRates'
  | 'recurringItems';

export interface SyncOutboxItem {
  key: string; // `${entityType}:${entityId}`
  entityType: SyncEntityType;
  entityId: string;
  updatedAt: string;
}

export interface AppMetaItem {
  key: string;
  value: string;
}

class AppGastoDatabase extends Dexie {
  accounts!: Table<AccountDTO, string>;
  cards!: Table<CardDTO, string>;
  categories!: Table<CategoryDTO, string>;
  transactions!: Table<TransactionDTO, string>;
  debts!: Table<DebtDTO, string>;
  debtPayments!: Table<DebtPaymentDTO, string>;
  exchangeRates!: Table<ExchangeRateDTO, string>;
  recurringItems!: Table<RecurringItemDTO, string>;
  syncOutbox!: Table<SyncOutboxItem, string>;
  appMeta!: Table<AppMetaItem, string>;

  constructor() {
    super('app_gasto_v1');
    this.version(1).stores({
      accounts: 'id, institution, currency, isArchived, updatedAt, deletedAt',
      cards: 'id, accountId, cardType, isActive, updatedAt, deletedAt',
      categories: 'id, type, name, updatedAt, deletedAt',
      transactions: 'id, accountId, destinationAccountId, cardId, categoryId, type, transactionDate, updatedAt, deletedAt',
      debts: 'id, direction, status, dueDate, updatedAt, deletedAt',
      debtPayments: 'id, debtId, transactionId, paymentDate, updatedAt, deletedAt',
      exchangeRates: 'id, baseCurrency, quoteCurrency, effectiveAt',
      syncOutbox: 'key, entityType, updatedAt',
      appMeta: 'key',
    });
    this.version(2).stores({
      accounts: 'id, institution, currency, isArchived, updatedAt, deletedAt',
      cards: 'id, accountId, cardType, isActive, updatedAt, deletedAt',
      categories: 'id, type, name, updatedAt, deletedAt',
      transactions: 'id, accountId, destinationAccountId, cardId, categoryId, type, transactionDate, updatedAt, deletedAt',
      debts: 'id, direction, status, dueDate, updatedAt, deletedAt',
      debtPayments: 'id, debtId, transactionId, paymentDate, updatedAt, deletedAt',
      exchangeRates: 'id, baseCurrency, quoteCurrency, effectiveAt',
      recurringItems: 'id, type, nextDueDate, isActive, updatedAt, deletedAt',
      syncOutbox: 'key, entityType, updatedAt',
      appMeta: 'key',
    });
  }
}

export const db = new AppGastoDatabase();

let seedCategoriesPromise: Promise<void> | null = null;

export async function seedDefaultCategoriesIfNeeded(): Promise<void> {
  if (seedCategoriesPromise) return seedCategoriesPromise;

  seedCategoriesPromise = (async () => {
    const now = new Date().toISOString();

    await db.transaction('rw', db.categories, db.syncOutbox, async () => {
      const existingActive = await db.categories.filter((c) => !c.deletedAt).count();
      if (existingActive > 0) return;

      const items: CategoryDTO[] = DEFAULT_CATEGORIES.map((cat) => ({
        id: crypto.randomUUID(),
        name: cat.name,
        type: cat.type,
        icon: cat.icon,
        color: cat.color,
        isDefault: true,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      }));

      await db.categories.bulkPut(items);
      await db.syncOutbox.bulkPut(
        items.map((c) => ({
          key: `categories:${c.id}`,
          entityType: 'categories',
          entityId: c.id,
          updatedAt: now,
        }))
      );
    });
  })().finally(() => {
    seedCategoriesPromise = null;
  });

  return seedCategoriesPromise;
}

export async function clearLocalUserData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.accounts,
      db.cards,
      db.categories,
      db.transactions,
      db.debts,
      db.debtPayments,
      db.exchangeRates,
      db.recurringItems,
      db.syncOutbox,
      db.appMeta,
    ],
    async () => {
      await Promise.all([
        db.accounts.clear(),
        db.cards.clear(),
        db.categories.clear(),
        db.transactions.clear(),
        db.debts.clear(),
        db.debtPayments.clear(),
        db.exchangeRates.clear(),
        db.recurringItems.clear(),
        db.syncOutbox.clear(),
        db.appMeta.clear(),
      ]);
    }
  );
}
