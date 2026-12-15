import type { SyncPullResponse, SyncPushPayload } from '@app-gasto/shared';
import { db, deduplicateLocalCategories } from './database';
import { apiFetch } from '../lib/api';
import { useAppStore } from '../store/useAppStore';

let syncInFlightPromise: Promise<boolean> | null = null;

export async function syncNow(): Promise<boolean> {
  const state = useAppStore.getState();
  if (state.mode !== 'cloud' || !state.accessToken) return false;
  if (!navigator.onLine) {
    state.setSyncState('offline');
    return false;
  }
  if (syncInFlightPromise) return syncInFlightPromise;

  syncInFlightPromise = runSync().finally(() => {
    syncInFlightPromise = null;
  });

  return syncInFlightPromise;
}

async function runSync(): Promise<boolean> {
  const state = useAppStore.getState();
  state.setSyncState('syncing');

  try {
    // 1. Recolectar cambios pendientes en syncOutbox
    const outbox = await db.syncOutbox.toArray();

    if (outbox.length > 0) {
      const idsByType = {
        accounts: [] as string[],
        cards: [] as string[],
        categories: [] as string[],
        transactions: [] as string[],
        debts: [] as string[],
        debtPayments: [] as string[],
        exchangeRates: [] as string[],
        recurringItems: [] as string[],
      };

      for (const item of outbox) {
        idsByType[item.entityType].push(item.entityId);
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
        db.accounts.bulkGet(idsByType.accounts),
        db.cards.bulkGet(idsByType.cards),
        db.categories.bulkGet(idsByType.categories),
        db.transactions.bulkGet(idsByType.transactions),
        db.debts.bulkGet(idsByType.debts),
        db.debtPayments.bulkGet(idsByType.debtPayments),
        db.exchangeRates.bulkGet(idsByType.exchangeRates),
        db.recurringItems.bulkGet(idsByType.recurringItems),
      ]);

      const payload: SyncPushPayload = {
        accounts: accounts.filter((x): x is NonNullable<typeof x> => Boolean(x)),
        cards: cards.filter((x): x is NonNullable<typeof x> => Boolean(x)),
        categories: categories.filter((x): x is NonNullable<typeof x> => Boolean(x)),
        transactions: transactions.filter((x): x is NonNullable<typeof x> => Boolean(x)),
        debts: debts.filter((x): x is NonNullable<typeof x> => Boolean(x)),
        debtPayments: debtPayments.filter((x): x is NonNullable<typeof x> => Boolean(x)),
        exchangeRates: exchangeRates.filter((x): x is NonNullable<typeof x> => Boolean(x)),
        recurringItems: recurringItems.filter((x): x is NonNullable<typeof x> => Boolean(x)),
      };

      await apiFetch<{ ok: boolean; serverTime: string }>('/api/v1/sync/push', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      await db.syncOutbox.bulkDelete(outbox.map((o) => o.key));
    }

    // 2. Descargar cambios remotos desde lastSyncAt
    const sinceQuery = state.lastSyncAt
      ? `?since=${encodeURIComponent(state.lastSyncAt)}`
      : '';
    const pulled = await apiFetch<SyncPullResponse>(`/api/v1/sync/pull${sinceQuery}`);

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
      ],
      async () => {
        if (pulled.categories.length) await db.categories.bulkPut(pulled.categories);
        if (pulled.accounts.length) await db.accounts.bulkPut(pulled.accounts);
        if (pulled.cards.length) await db.cards.bulkPut(pulled.cards);
        if (pulled.transactions.length) await db.transactions.bulkPut(pulled.transactions);
        if (pulled.debts.length) await db.debts.bulkPut(pulled.debts);
        if (pulled.debtPayments.length) await db.debtPayments.bulkPut(pulled.debtPayments);
        if (pulled.exchangeRates.length) await db.exchangeRates.bulkPut(pulled.exchangeRates);
        if (pulled.recurringItems?.length) await db.recurringItems.bulkPut(pulled.recurringItems);
      }
    );

    if (pulled.exchangeRates.length > 0) {
      useAppStore.getState().setUsdToVesRate(pulled.exchangeRates[0].rate);
    }

    await deduplicateLocalCategories();

    useAppStore.getState().setSyncState('synced', null, pulled.serverTime);
    return true;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error al sincronizar';
    useAppStore.getState().setSyncState('error', message);
    return false;
  }
}
