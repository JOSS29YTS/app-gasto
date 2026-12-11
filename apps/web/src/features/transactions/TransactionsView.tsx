import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CreditCard,
  Plus,
  Trash2,
} from 'lucide-react';
import { formatCurrency } from '@app-gasto/shared';
import { db } from '../../db/database';
import { deleteTransaction } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { useAppStore } from '../../store/useAppStore';
import { EASE_EXACT } from '../../components/MotionPrimitives';
import { RecurringPanel } from './RecurringPanel';

export function TransactionsView() {
  const setQuickTxOpen = useAppStore((s) => s.setQuickTxOpen);
  const [section, setSection] = useState<'HISTORY' | 'RECURRING'>('HISTORY');
  const [filter, setFilter] = useState<'ALL' | 'EXPENSE' | 'INCOME' | 'TRANSFER'>('ALL');

  const accounts = useLiveQuery(
    () => db.accounts.filter((a) => !a.deletedAt && !a.isArchived).toArray(),
    [],
    []
  );
  const cards = useLiveQuery(() => db.cards.filter((c) => !c.deletedAt).toArray(), [], []);
  const categories = useLiveQuery(
    () => db.categories.filter((c) => !c.deletedAt).toArray(),
    [],
    []
  );
  const transactions = useLiveQuery(
    () => db.transactions.filter((t) => !t.deletedAt).toArray(),
    [],
    []
  );
  const recurringCount = useLiveQuery(
    () => db.recurringItems.filter((r) => !r.deletedAt && r.isActive).count(),
    [],
    0
  );

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  const filteredTx = transactions
    .filter((t) => (filter === 'ALL' ? true : t.type === filter))
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate));

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este movimiento?')) return;
    await deleteTransaction(id);
    void syncNow();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#F4F4F5]">Movimientos</h2>
          <p className="text-xs text-[#A1A6B0] mt-1">
            Historial de operaciones y pagos fijos recurrentes
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Sub-pestaña Historial / Recurrentes */}
          <div className="inline-flex rounded-xl border hairline bg-[#17181B] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setSection('HISTORY')}
              className={`relative rounded-lg px-3.5 py-1.5 transition-colors ${
                section === 'HISTORY' ? 'text-[#F4F4F5]' : 'text-[#6C717C] hover:text-[#A1A6B0]'
              }`}
            >
              {section === 'HISTORY' && (
                <motion.div
                  layoutId="tx-section-tab"
                  transition={{ duration: 0.18, ease: EASE_EXACT }}
                  className="absolute inset-0 rounded-lg bg-[#24262B] border hairline"
                />
              )}
              <span className="relative z-10">Historial</span>
            </button>
            <button
              type="button"
              onClick={() => setSection('RECURRING')}
              className={`relative rounded-lg px-3.5 py-1.5 transition-colors inline-flex items-center gap-1.5 ${
                section === 'RECURRING' ? 'text-[#F4F4F5]' : 'text-[#6C717C] hover:text-[#A1A6B0]'
              }`}
            >
              {section === 'RECURRING' && (
                <motion.div
                  layoutId="tx-section-tab"
                  transition={{ duration: 0.18, ease: EASE_EXACT }}
                  className="absolute inset-0 rounded-lg bg-[#24262B] border hairline"
                />
              )}
              <span className="relative z-10">Recurrentes</span>
              {recurringCount > 0 && (
                <span className="relative z-10 font-mono text-[10px] text-[#2DD4BF]">
                  {recurringCount}
                </span>
              )}
            </button>
          </div>

          {section === 'HISTORY' && (
            <button
              type="button"
              onClick={() => setQuickTxOpen(true)}
              className="inline-flex items-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white px-4 py-2 text-xs font-medium text-[#111214] transition-colors"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              Nuevo
            </button>
          )}
        </div>
      </div>

      {section === 'RECURRING' ? (
        <RecurringPanel />
      ) : (
        <>
          {accounts.length === 0 && (
            <div className="rounded-xl border hairline bg-[#17181B] px-4 py-3 text-xs text-[#A1A6B0]">
              Primero crea al menos una cuenta en la sección Cuentas para registrar movimientos
            </div>
          )}

          {/* Filtros */}
          <div className="inline-flex rounded-xl border hairline bg-[#17181B] p-1 text-xs">
            {(
              [
                ['ALL', 'Todos'],
                ['EXPENSE', 'Gastos'],
                ['INCOME', 'Ingresos'],
                ['TRANSFER', 'Transferencias'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`relative rounded-lg px-3.5 py-1.5 font-medium transition-colors ${
                  filter === key ? 'text-[#F4F4F5]' : 'text-[#6C717C] hover:text-[#A1A6B0]'
                }`}
              >
                {filter === key && (
                  <motion.div
                    layoutId="tx-filter-active"
                    transition={{ duration: 0.18, ease: EASE_EXACT }}
                    className="absolute inset-0 rounded-lg bg-[#24262B] border hairline"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>

          {/* Libro de movimientos */}
          <div className="rounded-2xl border hairline bg-[#17181B] divide-y divide-white/[0.06]">
            {filteredTx.length === 0 ? (
              <p className="p-10 text-center text-xs text-[#6C717C]">
                No hay movimientos en esta vista
              </p>
            ) : (
              filteredTx.map((tx) => {
                const origin = accountMap.get(tx.accountId);
                const dest = tx.destinationAccountId
                  ? accountMap.get(tx.destinationAccountId)
                  : undefined;
                const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                const card = tx.cardId ? cardMap.get(tx.cardId) : undefined;

                return (
                  <div
                    key={tx.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#1E2024]/50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-[10px] bg-[#1E2024] border hairline flex items-center justify-center shrink-0 text-[#A1A6B0]">
                        {tx.type === 'INCOME' ? (
                          <ArrowDownLeft className="h-4 w-4 text-[#2DD4BF]" strokeWidth={1.5} />
                        ) : tx.type === 'TRANSFER' ? (
                          <ArrowLeftRight className="h-4 w-4" strokeWidth={1.5} />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm text-[#F4F4F5] truncate">{tx.description}</p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6C717C] mt-0.5">
                          <span>
                            {origin?.name ?? 'Cuenta'}
                            {dest ? ` → ${dest.name}` : ''}
                          </span>
                          {card && (
                            <span className="inline-flex items-center gap-1 text-[#A1A6B0]">
                              <CreditCard className="h-3 w-3" strokeWidth={1.5} />
                              {card.alias}
                            </span>
                          )}
                          {cat && <span>• {cat.name}</span>}
                          <span>• {new Date(tx.transactionDate).toLocaleDateString('es-VE')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p
                          className={`font-mono text-sm tabular-nums ${
                            tx.type === 'INCOME' ? 'text-[#2DD4BF]' : 'text-[#F4F4F5]'
                          }`}
                        >
                          {tx.type === 'INCOME' ? '+' : tx.type === 'EXPENSE' ? '-' : ''}
                          {formatCurrency(tx.amount, tx.currency)}
                        </p>
                        {tx.type === 'TRANSFER' &&
                          tx.destinationAmount &&
                          tx.destinationCurrency && (
                            <p className="font-mono text-[11px] tabular-nums text-[#6C717C]">
                              → {formatCurrency(tx.destinationAmount, tx.destinationCurrency)}
                            </p>
                          )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDelete(tx.id)}
                        className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-rose-400 transition-colors"
                        aria-label="Eliminar movimiento"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
