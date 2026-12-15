import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CreditCard,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { convertCurrency, formatCurrency } from '@app-gasto/shared';
import { db } from '../../db/database';
import { deleteTransaction } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { useAppStore } from '../../store/useAppStore';
import { EASE_EXACT } from '../../components/MotionPrimitives';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PaginationBar } from '../../components/PaginationBar';
import { RecurringPanel } from './RecurringPanel';

const TX_PAGE_SIZE = 10;

export function TransactionsView() {
  const setQuickTxOpen = useAppStore((s) => s.setQuickTxOpen);
  const openEditTx = useAppStore((s) => s.openEditTx);
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);
  const accountFilter = useAppStore((s) => s.txAccountFilter);
  const setAccountFilter = useAppStore((s) => s.setTxAccountFilter);
  const [section, setSection] = useState<'HISTORY' | 'RECURRING'>('HISTORY');
  const [filter, setFilter] = useState<'ALL' | 'EXPENSE' | 'INCOME' | 'TRANSFER'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  const selectedAccount = accountFilter !== 'ALL' ? accountMap.get(accountFilter) : undefined;
  const activeAccountFilter = selectedAccount ? accountFilter : 'ALL';
  const selectedCategory =
    categoryFilter !== 'ALL' && categoryFilter !== 'NONE'
      ? categoryMap.get(categoryFilter)
      : undefined;
  const activeCategoryFilter =
    categoryFilter === 'NONE' || selectedCategory ? categoryFilter : 'ALL';

  const accountScopedTx =
    activeAccountFilter === 'ALL'
      ? transactions
      : transactions.filter(
          (t) =>
            t.accountId === activeAccountFilter || t.destinationAccountId === activeAccountFilter
        );

  const scopedTx =
    activeCategoryFilter === 'ALL'
      ? accountScopedTx
      : activeCategoryFilter === 'NONE'
        ? accountScopedTx.filter((t) => !t.categoryId)
        : accountScopedTx.filter((t) => t.categoryId === activeCategoryFilter);

  const filteredTx = scopedTx
    .filter((t) => (filter === 'ALL' ? true : t.type === filter))
    .sort(
      (a, b) =>
        b.transactionDate.localeCompare(a.transactionDate) ||
        b.createdAt.localeCompare(a.createdAt)
    );

  const summaryCurrency = selectedAccount ? selectedAccount.currency : 'USD';
  const totalSpent = scopedTx
    .filter((t) => t.type === 'EXPENSE')
    .reduce((sum, t) => {
      const gross = t.amount + (t.feeAmount ?? 0);
      if (selectedAccount) return sum + gross;
      return sum + convertCurrency(gross, t.currency, 'USD', t.exchangeRate ?? usdToVesRate);
    }, 0);

  const totalIncome = scopedTx
    .filter((t) => t.type === 'INCOME')
    .reduce((sum, t) => {
      if (selectedAccount) return sum + t.amount;
      return sum + convertCurrency(t.amount, t.currency, 'USD', t.exchangeRate ?? usdToVesRate);
    }, 0);

  const netSummary = totalIncome - totalSpent;
  const hasExtraFilter = activeAccountFilter !== 'ALL' || activeCategoryFilter !== 'ALL';

  useEffect(() => {
    setPage(1);
  }, [filter, activeAccountFilter, activeCategoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTx.length / TX_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedTx = filteredTx.slice((safePage - 1) * TX_PAGE_SIZE, safePage * TX_PAGE_SIZE);
  const sortedCategories = categories
    .filter((c) =>
      filter === 'EXPENSE' ? c.type === 'EXPENSE' : filter === 'INCOME' ? c.type === 'INCOME' : true
    )
    .sort((a, b) => a.name.localeCompare(b.name));

  function handleDelete(id: string) {
    setDeletingId(id);
  }

  async function confirmDelete() {
    if (!deletingId) return;
    await deleteTransaction(deletingId);
    setDeletingId(null);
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

          {/* Filtros: tipo + cuenta */}
          <div className="flex flex-wrap items-center justify-between gap-3">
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

            {accounts.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filtrar por categoría"
                  value={activeCategoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-[10px] border hairline bg-[#17181B] px-3 py-2 text-xs text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60 transition-colors"
                >
                  <option value="ALL">Todas las categorías</option>
                  {sortedCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                  <option value="NONE">Sin categoría</option>
                </select>

                <select
                  aria-label="Filtrar por cuenta"
                  value={activeAccountFilter}
                  onChange={(e) => setAccountFilter(e.target.value)}
                  className="rounded-[10px] border hairline bg-[#17181B] px-3 py-2 text-xs text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60 transition-colors"
                >
                  <option value="ALL">Todas las cuentas</option>
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({acc.currency})
                    </option>
                  ))}
                </select>

                {hasExtraFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountFilter('ALL');
                      setCategoryFilter('ALL');
                    }}
                    className="text-xs text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Resumen de gasto/ingreso para el filtro actual */}
          {accounts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border hairline bg-[#17181B] px-4 py-3">
                <p className="text-[11px] text-[#A1A6B0]">
                  {selectedAccount ? `Gastado en ${selectedAccount.name}` : 'Total gastado (USD)'}
                </p>
                <p className="mt-1 font-mono text-lg font-medium tabular-nums text-rose-400">
                  {formatCurrency(totalSpent, summaryCurrency)}
                </p>
              </div>
              <div className="rounded-xl border hairline bg-[#17181B] px-4 py-3">
                <p className="text-[11px] text-[#A1A6B0]">
                  {selectedAccount
                    ? `Ingresado en ${selectedAccount.name}`
                    : 'Total ingresado (USD)'}
                </p>
                <p className="mt-1 font-mono text-lg font-medium tabular-nums text-[#2DD4BF]">
                  {formatCurrency(totalIncome, summaryCurrency)}
                </p>
              </div>
              <div className="rounded-xl border hairline bg-[#17181B] px-4 py-3">
                <p className="text-[11px] text-[#A1A6B0]">Balance neto</p>
                <p
                  className={`mt-1 font-mono text-lg font-medium tabular-nums ${
                    netSummary >= 0 ? 'text-[#F4F4F5]' : 'text-rose-400'
                  }`}
                >
                  {netSummary >= 0 ? '+' : ''}
                  {formatCurrency(netSummary, summaryCurrency)}
                </p>
              </div>
            </div>
          )}

          {/* Libro de movimientos */}
          <div className="rounded-2xl border hairline bg-[#17181B] divide-y divide-white/[0.06]">
            {filteredTx.length === 0 ? (
              <p className="p-10 text-center text-xs text-[#6C717C]">
                No hay movimientos en esta vista
              </p>
            ) : (
              paginatedTx.map((tx) => {
                const origin = accountMap.get(tx.accountId);
                const dest = tx.destinationAccountId
                  ? accountMap.get(tx.destinationAccountId)
                  : undefined;
                const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
                const card = tx.cardId ? cardMap.get(tx.cardId) : undefined;

                return (
                  <div
                    key={tx.id}
                    className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4 hover:bg-[#1E2024]/50 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <span className="h-9 w-9 rounded-[10px] bg-[#1E2024] border hairline flex items-center justify-center shrink-0 text-[#A1A6B0] mt-0.5 sm:mt-0">
                        {tx.type === 'INCOME' ? (
                          <ArrowDownLeft className="h-4 w-4 text-[#2DD4BF]" strokeWidth={1.5} />
                        ) : tx.type === 'TRANSFER' ? (
                          <ArrowLeftRight className="h-4 w-4" strokeWidth={1.5} />
                        ) : (
                          <ArrowUpRight className="h-4 w-4" strokeWidth={1.5} />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-[#F4F4F5] leading-snug break-words sm:truncate">
                          {tx.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#6C717C] mt-1">
                          <span className="text-[#A1A6B0]">
                            {origin?.name ?? 'Cuenta'}
                            {dest ? ` → ${dest.name}` : ''}
                          </span>
                          {card && (
                            <span className="inline-flex items-center gap-1 text-[#A1A6B0]">
                              <span aria-hidden="true">•</span>
                              <CreditCard className="h-3 w-3 shrink-0" strokeWidth={1.5} />
                              {card.alias}
                            </span>
                          )}
                          {cat && <span>• {cat.name}</span>}
                          <span>• {new Date(tx.transactionDate).toLocaleDateString('es-VE')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pl-12 sm:pl-0 shrink-0">
                      <div className="text-left sm:text-right shrink-0">
                        <p
                          className={`font-mono text-[15px] sm:text-sm font-medium tabular-nums whitespace-nowrap ${
                            tx.type === 'INCOME' ? 'text-[#2DD4BF]' : 'text-[#F4F4F5]'
                          }`}
                        >
                          {tx.type === 'INCOME' ? '+' : tx.type === 'EXPENSE' ? '-' : ''}
                          {formatCurrency(tx.amount, tx.currency)}
                        </p>
                        {tx.type === 'TRANSFER' &&
                          tx.destinationAmount &&
                          tx.destinationCurrency && (
                            <p className="font-mono text-[11px] tabular-nums text-[#6C717C] whitespace-nowrap">
                              → {formatCurrency(tx.destinationAmount, tx.destinationCurrency)}
                            </p>
                          )}
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTx(tx)}
                          className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-[#F4F4F5] transition-colors"
                          aria-label="Editar movimiento"
                        >
                          <Pencil className="h-4 w-4" strokeWidth={1.5} />
                        </button>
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
                  </div>
                );
              })
            )}
          </div>

          <PaginationBar
            currentPage={safePage}
            totalItems={filteredTx.length}
            pageSize={TX_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="movimientos"
          />
        </>
      )}

      <ConfirmModal
        open={Boolean(deletingId)}
        title="¿Eliminar este movimiento?"
        description="El movimiento se eliminará del historial y el saldo de tu cuenta se recalculará automáticamente."
        confirmLabel="Eliminar movimiento"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}
