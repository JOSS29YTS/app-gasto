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

export async function deduplicateLocalCategories(): Promise<void> {
  const now = new Date().toISOString();

  await db.transaction(
    'rw',
    [db.categories, db.transactions, db.debts, db.recurringItems],
    async () => {
      const active = await db.categories.filter((c) => !c.deletedAt).toArray();
      if (active.length <= 1) return;

      const groups = new Map<string, CategoryDTO[]>();
      for (const cat of active) {
        const key = `${cat.type}:${cat.name.trim().toLowerCase()}`;
        const list = groups.get(key) ?? [];
        list.push(cat);
        groups.set(key, list);
      }

      const remap = new Map<string, string>();
      const toSoftDelete: CategoryDTO[] = [];

      for (const list of groups.values()) {
        if (list.length <= 1) continue;
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        const canonical = list[0];
        for (let i = 1; i < list.length; i++) {
          const dup = list[i];
          remap.set(dup.id, canonical.id);
          toSoftDelete.push({
            ...dup,
            deletedAt: now,
            updatedAt: now,
          });
        }
      }

      if (toSoftDelete.length === 0) return;

      const duplicateIds = new Set(remap.keys());

      const affectedTx = await db.transactions
        .filter((t) => Boolean(t.categoryId && duplicateIds.has(t.categoryId)))
        .toArray();
      if (affectedTx.length > 0) {
        await db.transactions.bulkPut(
          affectedTx.map((t) => ({
            ...t,
            categoryId: remap.get(t.categoryId!) ?? t.categoryId,
            updatedAt: now,
          }))
        );
      }

      const affectedDebts = await db.debts
        .filter((d) => Boolean(d.categoryId && duplicateIds.has(d.categoryId)))
        .toArray();
      if (affectedDebts.length > 0) {
        await db.debts.bulkPut(
          affectedDebts.map((d) => ({
            ...d,
            categoryId: remap.get(d.categoryId!) ?? d.categoryId,
            updatedAt: now,
          }))
        );
      }

      const affectedRecurring = await db.recurringItems
        .filter((r) => Boolean(r.categoryId && duplicateIds.has(r.categoryId)))
        .toArray();
      if (affectedRecurring.length > 0) {
        await db.recurringItems.bulkPut(
          affectedRecurring.map((r) => ({
            ...r,
            categoryId: remap.get(r.categoryId!) ?? r.categoryId,
            updatedAt: now,
          }))
        );
      }

      await db.categories.bulkPut(toSoftDelete);
    }
  );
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
