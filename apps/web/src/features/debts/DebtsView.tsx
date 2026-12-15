import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import { CheckCircle2, HandCoins, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  CURRENCY_LIST,
  calculateAccountBalance,
  calculateDebtSummary,
  convertCurrency,
  formatCurrency,
  type CurrencyCode,
  type DebtDTO,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import { deleteDebt, recordDebtPayment, saveDebt } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { parseDecimalInput, sanitizeDecimalInput } from '../../lib/numbers';
import { useAppStore } from '../../store/useAppStore';
import { EASE_EXACT, ModalShell } from '../../components/MotionPrimitives';
import { ConfirmModal } from '../../components/ConfirmModal';
import { PaginationBar } from '../../components/PaginationBar';

const DEBTS_PAGE_SIZE = 6;

export function DebtsView() {
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);
  const [tab, setTab] = useState<'I_OWE' | 'OWED_TO_ME'>('I_OWE');
  const [page, setPage] = useState(1);
  const [showModal, setShowModal] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtDTO | null>(null);
  const [payingDebt, setPayingDebt] = useState<DebtDTO | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [personName, setPersonName] = useState('');
  const [description, setDescription] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [dueDate, setDueDate] = useState('');
  const [categoryId, setCategoryId] = useState('');

  const [payAmount, setPayAmount] = useState('');
  const [payAccountId, setPayAccountId] = useState('');
  const [payAccountAmount, setPayAccountAmount] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState<string | null>(null);

  const debts = useLiveQuery(() => db.debts.filter((d) => !d.deletedAt).toArray(), [], []);
  const payments = useLiveQuery(
    () => db.debtPayments.filter((p) => !p.deletedAt).toArray(),
    [],
    []
  );
  const accounts = useLiveQuery(
    () => db.accounts.filter((a) => !a.deletedAt && !a.isArchived).toArray(),
    [],
    []
  );
  const transactions = useLiveQuery(
    () => db.transactions.filter((t) => !t.deletedAt).toArray(),
    [],
    []
  );
  const categories = useLiveQuery(
    () => db.categories.filter((c) => !c.deletedAt).toArray(),
    [],
    []
  );

  const balanceMap = new Map(
    accounts.map((a) => [a.id, calculateAccountBalance(a, transactions)])
  );
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const modalDirection = editingDebt?.direction ?? tab;
  const filteredCategories = categories
    .filter((c) => (modalDirection === 'I_OWE' ? c.type === 'EXPENSE' : c.type === 'INCOME'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const visibleDebts = debts
    .filter((d) => d.direction === tab)
    .sort((a, b) => (a.status === 'PAID' ? 1 : 0) - (b.status === 'PAID' ? 1 : 0));

  useEffect(() => {
    setPage(1);
  }, [tab]);

  const totalPages = Math.max(1, Math.ceil(visibleDebts.length / DEBTS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedDebts = visibleDebts.slice(
    (safePage - 1) * DEBTS_PAGE_SIZE,
    safePage * DEBTS_PAGE_SIZE
  );

  let totalToPayUsd = 0;
  let totalToCollectUsd = 0;
  let openPayCount = 0;
  let openCollectCount = 0;

  for (const debt of debts) {
    const summary = calculateDebtSummary(debt, payments);
    if (summary.remaining <= 0) continue;
    const remUsd = convertCurrency(summary.remaining, debt.currency, 'USD', usdToVesRate);
    if (debt.direction === 'I_OWE') {
      totalToPayUsd += remUsd;
      openPayCount += 1;
    } else {
      totalToCollectUsd += remUsd;
      openCollectCount += 1;
    }
  }

  const netDebtsUsd = totalToCollectUsd - totalToPayUsd;

  function openCreateDebtModal() {
    setEditingDebt(null);
    setPersonName('');
    setDescription('');
    setTotalAmount('');
    setCurrency('USD');
    setDueDate('');
    const defaultCatName = tab === 'I_OWE' ? 'Pago de Deuda' : 'Cobro de Deuda';
    const defaultCat = categories.find(
      (c) =>
        c.name.toLowerCase() === defaultCatName.toLowerCase() &&
        c.type === (tab === 'I_OWE' ? 'EXPENSE' : 'INCOME')
    );
    setCategoryId(defaultCat?.id ?? '');
    setShowModal(true);
  }

  function openEditDebtModal(debt: DebtDTO) {
    setEditingDebt(debt);
    setPersonName(debt.personName);
    setDescription(debt.description);
    setTotalAmount(String(debt.totalAmount));
    setCurrency(debt.currency);
    setDueDate(debt.dueDate ? debt.dueDate.slice(0, 10) : '');
    setCategoryId(debt.categoryId ?? '');
    setShowModal(true);
  }

  async function handleCreateDebt(e: React.FormEvent) {
    e.preventDefault();
    const parsedTotal = parseDecimalInput(totalAmount);
    if (!personName.trim() || !(parsedTotal > 0)) return;
    await saveDebt({
      id: editingDebt?.id,
      categoryId: categoryId || null,
      direction: editingDebt?.direction ?? tab,
      personName: personName.trim(),
      description: description.trim() || 'Préstamo',
      totalAmount: parsedTotal,
      currency,
      status: editingDebt?.status ?? 'OPEN',
      startDate: editingDebt?.startDate ?? new Date().toISOString(),
      dueDate: dueDate ? new Date(`${dueDate}T12:00:00`).toISOString() : null,
    });
    setShowModal(false);
    setEditingDebt(null);
    setPersonName('');
    setDescription('');
    setTotalAmount('');
    setDueDate('');
    void syncNow();
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    const parsedPayAmount = parseDecimalInput(payAmount);
    if (!payingDebt || !(parsedPayAmount > 0)) return;
    setPayError(null);
    const selectedAcc = accounts.find((a) => a.id === payAccountId);
    const isCross = selectedAcc && selectedAcc.currency !== payingDebt.currency;
    const parsedPayAccountAmount = parseDecimalInput(payAccountAmount);
    try {
      await recordDebtPayment({
        debt: payingDebt,
        amount: parsedPayAmount,
        accountId: payAccountId || undefined,
        accountAmount: isCross && parsedPayAccountAmount > 0 ? parsedPayAccountAmount : undefined,
        exchangeRate: usdToVesRate,
        notes: payNotes.trim() || undefined,
      });
      setPayingDebt(null);
      setPayAmount('');
      setPayAccountId('');
      setPayAccountAmount('');
      setPayNotes('');
      void syncNow();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'No se pudo registrar el abono.');
    }
  }

  function handleDelete(id: string) {
    setDeletingId(id);
  }

  async function confirmDelete() {
    if (!deletingId) return;
    await deleteDebt(deletingId);
    setDeletingId(null);
    void syncNow();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#F4F4F5]">
            Deudas y préstamos
          </h2>
          <p className="text-xs text-[#A1A6B0] mt-1">
            Controla lo que debes y lo que te deben con abonos conectados a tus cuentas
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateDebtModal}
          className="inline-flex items-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white px-4 py-2 text-xs font-medium text-[#111214] transition-colors"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Nueva deuda
        </button>
      </div>

      {/* Resumen de deudas por pagar y por cobrar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border hairline bg-[#17181B] p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A1A6B0]">Total por pagar</span>
            <span className="font-mono text-[11px] text-[#6C717C]">{openPayCount} pendientes</span>
          </div>
          <p className="mt-1.5 font-mono text-xl font-medium tabular-nums text-amber-400">
            {formatCurrency(totalToPayUsd, 'USD')}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-[#6C717C] mt-0.5">
            {formatCurrency(convertCurrency(totalToPayUsd, 'USD', 'VES', usdToVesRate), 'VES')}
          </p>
        </div>

        <div className="rounded-2xl border hairline bg-[#17181B] p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#A1A6B0]">Total por cobrar</span>
            <span className="font-mono text-[11px] text-[#6C717C]">
              {openCollectCount} pendientes
            </span>
          </div>
          <p className="mt-1.5 font-mono text-xl font-medium tabular-nums text-[#2DD4BF]">
            {formatCurrency(totalToCollectUsd, 'USD')}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-[#6C717C] mt-0.5">
            {formatCurrency(convertCurrency(totalToCollectUsd, 'USD', 'VES', usdToVesRate), 'VES')}
          </p>
        </div>

        <div className="rounded-2xl border hairline bg-[#17181B] p-4">
          <p className="text-xs text-[#A1A6B0]">Balance neto (cobrar − pagar)</p>
          <p
            className={`mt-1.5 font-mono text-xl font-medium tabular-nums ${
              netDebtsUsd > 0
                ? 'text-[#2DD4BF]'
                : netDebtsUsd < 0
                  ? 'text-rose-400'
                  : 'text-[#F4F4F5]'
            }`}
          >
            {netDebtsUsd > 0 ? '+' : ''}
            {formatCurrency(netDebtsUsd, 'USD')}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-[#6C717C] mt-0.5">
            {formatCurrency(convertCurrency(Math.abs(netDebtsUsd), 'USD', 'VES', usdToVesRate), 'VES')}
          </p>
        </div>
      </div>

      <div className="inline-flex rounded-xl border hairline bg-[#17181B] p-1 text-xs font-medium">
        {(
          [
            ['I_OWE', 'Por pagar'],
            ['OWED_TO_ME', 'Por cobrar'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`relative rounded-lg px-4 py-1.5 transition-colors ${
              tab === key ? 'text-[#F4F4F5]' : 'text-[#6C717C] hover:text-[#A1A6B0]'
            }`}
          >
            {tab === key && (
              <motion.div
                layoutId="debt-tab-active"
                transition={{ duration: 0.18, ease: EASE_EXACT }}
                className="absolute inset-0 rounded-lg bg-[#24262B] border hairline"
              />
            )}
            <span className="relative z-10">{label}</span>
          </button>
        ))}
      </div>

      {visibleDebts.length === 0 ? (
        <div className="rounded-2xl border border-dashed hairline bg-[#17181B] p-12 text-center space-y-3">
          <HandCoins className="h-7 w-7 mx-auto text-[#6C717C]" strokeWidth={1.5} />
          <p className="text-sm text-[#A1A6B0]">
            {tab === 'I_OWE'
              ? 'No tienes deudas pendientes por pagar'
              : 'No tienes préstamos pendientes por cobrar'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {paginatedDebts.map((debt) => {
            const summary = calculateDebtSummary(debt, payments);
            const isPaid = debt.status === 'PAID' || summary.remaining <= 0;

            return (
              <div
                key={debt.id}
                className="rounded-2xl border hairline bg-[#17181B] p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#F4F4F5]">{debt.personName}</h3>
                      {isPaid && (
                        <span className="inline-flex items-center gap-1 text-xs text-[#2DD4BF]">
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                          Pagada
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#A1A6B0] mt-0.5">
                      {debt.description}
                      {debt.categoryId && categoryMap.get(debt.categoryId)
                        ? ` • ${categoryMap.get(debt.categoryId)?.name}`
                        : ''}
                    </p>
                    {debt.dueDate && (
                      <p className="font-mono text-[11px] text-[#6C717C] mt-1">
                        Vence {new Date(debt.dueDate).toLocaleDateString('es-VE')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditDebtModal(debt)}
                      className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-[#F4F4F5] transition-colors"
                      aria-label="Editar deuda"
                    >
                      <Pencil className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(debt.id)}
                      className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-rose-400 transition-colors"
                      aria-label="Eliminar deuda"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-mono tabular-nums text-[#A1A6B0]">
                      {formatCurrency(summary.paid, debt.currency)} de{' '}
                      {formatCurrency(debt.totalAmount, debt.currency)}
                    </span>
                    <span className="font-mono tabular-nums text-[#F4F4F5]">
                      {summary.progress}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#24262B] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        isPaid ? 'bg-[#2DD4BF]' : tab === 'I_OWE' ? 'bg-amber-400' : 'bg-[#2DD4BF]'
                      }`}
                      style={{ width: `${summary.progress}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t hairline">
                  <div>
                    <p className="text-xs text-[#6C717C]">Restante</p>
                    <p className="font-mono text-lg font-medium tabular-nums text-[#F4F4F5]">
                      {formatCurrency(summary.remaining, debt.currency)}
                    </p>
                  </div>
                  {!isPaid && (
                    <button
                      type="button"
                      onClick={() => {
                        const firstAcc = accounts[0];
                        setPayingDebt(debt);
                        setPayError(null);
                        setPayAccountId(firstAcc?.id ?? '');
                        setPayAmount(String(summary.remaining));
                        if (firstAcc && firstAcc.currency !== debt.currency) {
                          setPayAccountAmount(
                            String(
                              convertCurrency(
                                summary.remaining,
                                debt.currency,
                                firstAcc.currency,
                                usdToVesRate
                              )
                            )
                          );
                        } else {
                          setPayAccountAmount('');
                        }
                      }}
                      className="rounded-[10px] border hairline bg-[#1E2024] hover:bg-[#24262B] px-3.5 py-2 text-xs font-medium text-[#F4F4F5] transition-colors"
                    >
                      {tab === 'I_OWE' ? 'Registrar pago' : 'Registrar cobro'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          </div>

          <PaginationBar
            currentPage={safePage}
            totalItems={visibleDebts.length}
            pageSize={DEBTS_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="deudas"
          />
        </div>
      )}

      <ModalShell
        open={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingDebt(null);
        }}
        title={
          editingDebt
            ? `Editar — ${editingDebt.personName}`
            : tab === 'I_OWE'
              ? 'Nueva deuda por pagar'
              : 'Nuevo préstamo por cobrar'
        }
      >
        <form onSubmit={handleCreateDebt} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Persona o entidad</label>
            <input
              required
              value={personName}
              onChange={(e) => setPersonName(e.target.value)}
              placeholder="Carlos, Cashea, tienda"
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] outline-none focus:border-[#2DD4BF]/60"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Motivo (opcional)</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Cuotas equipo, préstamo personal"
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] outline-none focus:border-[#2DD4BF]/60"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Monto total</label>
              <input
                required
                type="text"
                inputMode="decimal"
                value={totalAmount}
                onChange={(e) => setTotalAmount(sanitizeDecimalInput(e.target.value))}
                placeholder="0,00"
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Moneda</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Categoría</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                <option value="">Sin categoría</option>
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Fecha límite (opcional)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Guardar deuda
          </button>
        </form>
      </ModalShell>

      <ModalShell
        open={Boolean(payingDebt)}
        onClose={() => {
          setPayingDebt(null);
          setPayError(null);
        }}
        title={payingDebt ? `Abono — ${payingDebt.personName}` : 'Registrar abono'}
        subtitle="El saldo de la cuenta elegida se actualizará automáticamente"
      >
        {payingDebt && (() => {
          const selectedAcc = accounts.find((a) => a.id === payAccountId);
          const isCrossCurrency = Boolean(selectedAcc && selectedAcc.currency !== payingDebt.currency);
          const available = selectedAcc ? (balanceMap.get(selectedAcc.id) ?? 0) : 0;
          const payAmtNum = parseDecimalInput(payAmount) || 0;
          const payAccAmtNum = parseDecimalInput(payAccountAmount) || 0;
          const requiredInAcc =
            isCrossCurrency && payAccAmtNum > 0
              ? payAccAmtNum
              : selectedAcc && payAmtNum > 0
                ? convertCurrency(payAmtNum, payingDebt.currency, selectedAcc.currency, usdToVesRate)
                : 0;
          const isInsufficient =
            payingDebt.direction === 'I_OWE' &&
            selectedAcc !== undefined &&
            requiredInAcc > available + 0.001;

          return (
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div className={isCrossCurrency ? 'grid grid-cols-2 gap-3' : ''}>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#A1A6B0]">
                    Monto a abonar ({payingDebt.currency})
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    value={payAmount}
                    onChange={(e) => {
                      const val = sanitizeDecimalInput(e.target.value);
                      setPayAmount(val);
                      setPayError(null);
                      if (selectedAcc && selectedAcc.currency !== payingDebt.currency) {
                        const num = parseDecimalInput(val);
                        setPayAccountAmount(
                          num > 0
                            ? String(
                                convertCurrency(
                                  num,
                                  payingDebt.currency,
                                  selectedAcc.currency,
                                  usdToVesRate
                                )
                              )
                            : ''
                        );
                      }
                    }}
                    placeholder="0,00"
                    className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                  />
                </div>

                {isCrossCurrency && selectedAcc && (
                  <div className="space-y-1.5">
                    <label className="block text-xs text-[#2DD4BF]">
                      Monto en {selectedAcc.currency}
                    </label>
                    <input
                      required
                      type="text"
                      inputMode="decimal"
                      value={payAccountAmount}
                      onChange={(e) => {
                        const val = sanitizeDecimalInput(e.target.value);
                        setPayAccountAmount(val);
                        setPayError(null);
                        const num = parseDecimalInput(val);
                        setPayAmount(
                          num > 0
                            ? String(
                                convertCurrency(
                                  num,
                                  selectedAcc.currency,
                                  payingDebt.currency,
                                  usdToVesRate
                                )
                              )
                            : ''
                        );
                      }}
                      placeholder="3000"
                      className="w-full rounded-[10px] border border-[#2DD4BF]/40 bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Cuenta utilizada</label>
                <select
                  value={payAccountId}
                  onChange={(e) => {
                    const nextAccId = e.target.value;
                    setPayAccountId(nextAccId);
                    setPayError(null);

                    const summary = calculateDebtSummary(payingDebt, payments);
                    const nextAcc = accounts.find((a) => a.id === nextAccId);

                    if (!nextAcc) {
                      setPayAmount(String(summary.remaining));
                      setPayAccountAmount('');
                      return;
                    }

                    let targetDebtAmt = summary.remaining;
                    let targetAccAmt =
                      nextAcc.currency !== payingDebt.currency
                        ? convertCurrency(
                            summary.remaining,
                            payingDebt.currency,
                            nextAcc.currency,
                            usdToVesRate
                          )
                        : summary.remaining;

                    if (payingDebt.direction === 'I_OWE') {
                      const nextAvail = balanceMap.get(nextAcc.id) ?? 0;
                      if (nextAvail > 0 && targetAccAmt > nextAvail) {
                        targetAccAmt = nextAvail;
                        targetDebtAmt = convertCurrency(
                          nextAvail,
                          nextAcc.currency,
                          payingDebt.currency,
                          usdToVesRate
                        );
                      }
                    }

                    setPayAmount(String(targetDebtAmt));
                    setPayAccountAmount(
                      nextAcc.currency !== payingDebt.currency ? String(targetAccAmt) : ''
                    );
                  }}
                  className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                >
                  <option value="">No afectar saldo de cuentas</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency}) — Disp:{' '}
                      {formatCurrency(balanceMap.get(a.id) ?? 0, a.currency)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Nota (opcional)</label>
                <input
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Pago móvil ref. 4821"
                  className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] outline-none focus:border-[#2DD4BF]/60"
                />
              </div>

              {(isInsufficient || payError) && (
                <div className="rounded-[10px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {payError ??
                    (selectedAcc
                      ? `Saldo insuficiente en ${selectedAcc.name} (disponible: ${formatCurrency(available, selectedAcc.currency)}, requerido: ${formatCurrency(requiredInAcc, selectedAcc.currency)}).`
                      : 'Saldo insuficiente.')}
                </div>
              )}

              <button
                type="submit"
                disabled={isInsufficient}
                className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed py-2.5 text-sm font-medium text-[#111214] transition-colors"
              >
                Confirmar abono
              </button>
            </form>
          );
        })()}
      </ModalShell>

      <ConfirmModal
        open={Boolean(deletingId)}
        title="¿Eliminar esta deuda?"
        description="Se eliminará el registro de esta deuda de tu lista y se sincronizará en tus dispositivos."
        confirmLabel="Eliminar deuda"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}
