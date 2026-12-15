import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, Check, Pencil, Plus, Repeat, Split, Trash2 } from 'lucide-react';
import {
  CURRENCY_LIST,
  calculateAccountBalance,
  convertCurrency,
  formatCurrency,
  roundMoney,
  type CurrencyCode,
  type RecurringItemDTO,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import {
  deleteRecurringItem,
  payRecurringItem,
  saveRecurringItem,
} from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { parseDecimalInput, sanitizeDecimalInput } from '../../lib/numbers';
import { toLocalDateInputValue } from '../../lib/dates';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from '../../components/MotionPrimitives';
import { ConfirmModal } from '../../components/ConfirmModal';

const FREQUENCY_LABELS = {
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quincenal',
  MONTHLY: 'Mensual',
  YEARLY: 'Anual',
} as const;

const QUICK_RECURRING_PRESETS: {
  title: string;
  type: 'EXPENSE' | 'INCOME';
  currency: CurrencyCode;
  frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'YEARLY';
}[] = [
  { title: 'Internet Fibra', type: 'EXPENSE', currency: 'USD', frequency: 'MONTHLY' },
  { title: 'Plan Datos Móvil', type: 'EXPENSE', currency: 'VES', frequency: 'MONTHLY' },
  { title: 'Netflix / Streaming', type: 'EXPENSE', currency: 'USD', frequency: 'MONTHLY' },
  { title: 'Alquiler / Condominio', type: 'EXPENSE', currency: 'USD', frequency: 'MONTHLY' },
  { title: 'Gimnasio', type: 'EXPENSE', currency: 'USD', frequency: 'MONTHLY' },
  { title: 'Quincena / Salario', type: 'INCOME', currency: 'USD', frequency: 'BIWEEKLY' },
];

function getDaysUntil(isoDate: string): number {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const due = new Date(isoDate);
  due.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function RecurringPanel() {
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<RecurringItemDTO | null>(null);
  const [payingItem, setPayingItem] = useState<RecurringItemDTO | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [splitPay, setSplitPay] = useState(false);
  const [payAmount1, setPayAmount1] = useState('');
  const [payAccount2Id, setPayAccount2Id] = useState('');
  const [payAmount2, setPayAmount2] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Form state
  const [type, setType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [frequency, setFrequency] = useState<'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'YEARLY'>(
    'MONTHLY'
  );
  const [nextDueDate, setNextDueDate] = useState(() => toLocalDateInputValue());
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');

  const items = useLiveQuery(
    () => db.recurringItems.filter((r) => !r.deletedAt && r.isActive).toArray(),
    [],
    []
  );
  const accounts = useLiveQuery(
    () => db.accounts.filter((a) => !a.deletedAt && !a.isArchived).toArray(),
    [],
    []
  );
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

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const filteredCategories = categories
    .filter((c) => c.type === type)
    .sort((a, b) => a.name.localeCompare(b.name));
  const balanceMap = new Map(
    accounts.map((a) => [a.id, calculateAccountBalance(a, transactions)])
  );
  const sortedItems = [...items].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));

  // Totales mensuales equivalentes en USD
  const monthlyFactor = (freq: RecurringItemDTO['frequency']) =>
    freq === 'WEEKLY' ? 4 : freq === 'BIWEEKLY' ? 2 : freq === 'YEARLY' ? 1 / 12 : 1;

  const monthlyCommittedUsd = items
    .filter((i) => i.type === 'EXPENSE')
    .reduce(
      (sum, i) =>
        sum + convertCurrency(i.amount, i.currency, 'USD', usdToVesRate) * monthlyFactor(i.frequency),
      0
    );

  const monthlyFixedIncomeUsd = items
    .filter((i) => i.type === 'INCOME')
    .reduce(
      (sum, i) =>
        sum + convertCurrency(i.amount, i.currency, 'USD', usdToVesRate) * monthlyFactor(i.frequency),
      0
    );

  const dueSoonCount = items.filter((i) => i.type === 'EXPENSE' && getDaysUntil(i.nextDueDate) <= 7).length;

  function openCreateModal() {
    setEditingItem(null);
    setType('EXPENSE');
    setTitle('');
    setAmount('');
    setCurrency('USD');
    setFrequency('MONTHLY');
    setNextDueDate(toLocalDateInputValue());
    setAccountId('');
    setCategoryId('');
    setShowModal(true);
  }

  function openEditModal(item: RecurringItemDTO) {
    setEditingItem(item);
    setType(item.type);
    setTitle(item.title);
    setAmount(String(item.amount));
    setCurrency(item.currency);
    setFrequency(item.frequency);
    setNextDueDate(toLocalDateInputValue(item.nextDueDate));
    setAccountId(item.accountId ?? '');
    setCategoryId(item.categoryId ?? '');
    setShowModal(true);
  }

  function applyPreset(preset: (typeof QUICK_RECURRING_PRESETS)[number]) {
    setEditingItem(null);
    setTitle(preset.title);
    setType(preset.type);
    setCurrency(preset.currency);
    setFrequency(preset.frequency);
    setNextDueDate(toLocalDateInputValue());
    setAccountId('');
    setCategoryId('');
    setShowModal(true);
  }

  function openPayModal(item: RecurringItemDTO) {
    const firstAcc = accounts.find((a) => a.id === item.accountId) ?? accounts[0];
    const secondAcc = accounts.find((a) => a.id !== firstAcc?.id);
    setPayingItem(item);
    setPayAccountId(firstAcc?.id ?? '');
    setPayAccount2Id(secondAcc?.id ?? '');
    setSplitPay(false);
    setPayError(null);
    if (firstAcc) {
      const fullInFirst = convertCurrency(item.amount, item.currency, firstAcc.currency, usdToVesRate);
      const halfInFirst = roundMoney(fullInFirst / 2);
      setPayAmount1(String(halfInFirst));
      if (secondAcc) {
        const remainingInItemCurrency = Math.max(
          0,
          item.amount - convertCurrency(halfInFirst, firstAcc.currency, item.currency, usdToVesRate)
        );
        const remInSecond = convertCurrency(
          remainingInItemCurrency,
          item.currency,
          secondAcc.currency,
          usdToVesRate
        );
        setPayAmount2(String(roundMoney(remInSecond)));
      } else {
        setPayAmount2('');
      }
    }
  }

  function computeInitialSplitAmount1(item: RecurringItemDTO, acc1Id: string): string {
    const acc1 = accountMap.get(acc1Id);
    if (!acc1) return '';
    const full1 = convertCurrency(item.amount, item.currency, acc1.currency, usdToVesRate);
    const avail1 = balanceMap.get(acc1.id) ?? 0;
    if (avail1 > 0 && avail1 < full1) {
      return String(roundMoney(avail1));
    }
    return String(roundMoney(full1 / 2));
  }

  function recalcSplitSecond(nextAcc1Id: string, nextAmount1Str: string, nextAcc2Id: string) {
    if (!payingItem) return;
    const acc1 = accountMap.get(nextAcc1Id);
    const acc2 = accountMap.get(nextAcc2Id);
    if (!acc1 || !acc2) return;
    const amt1 = parseDecimalInput(nextAmount1Str) || 0;
    const paidInItemCurrency = convertCurrency(amt1, acc1.currency, payingItem.currency, usdToVesRate);
    const remainingInItemCurrency = Math.max(0, payingItem.amount - paidInItemCurrency);
    const remInAcc2 = convertCurrency(
      remainingInItemCurrency,
      payingItem.currency,
      acc2.currency,
      usdToVesRate
    );
    setPayAmount2(String(roundMoney(remInAcc2)));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const parsedAmount = parseDecimalInput(amount);
    if (!title.trim() || !(parsedAmount > 0)) return;

    await saveRecurringItem({
      id: editingItem?.id,
      type,
      title: title.trim(),
      amount: parsedAmount,
      currency,
      frequency,
      nextDueDate: new Date(`${nextDueDate}T12:00:00`).toISOString(),
      accountId: accountId || null,
      cardId: editingItem?.cardId ?? null,
      categoryId: categoryId || null,
      lastPaidAt: editingItem?.lastPaidAt ?? null,
      notes: editingItem?.notes ?? null,
      isActive: true,
    });

    setShowModal(false);
    setEditingItem(null);
    setTitle('');
    setAmount('');
    void syncNow();
  }

  async function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payingItem || !payAccountId) return;
    setPayError(null);

    try {
      if (splitPay && payingItem.type === 'EXPENSE') {
        const amt1 = parseDecimalInput(payAmount1);
        const amt2 = parseDecimalInput(payAmount2);
        if (!payAccount2Id || payAccount2Id === payAccountId) {
          setPayError('Elige dos cuentas diferentes para dividir el pago.');
          return;
        }
        if (!(amt1 > 0) || !(amt2 > 0)) {
          setPayError('Ingresa montos mayores a 0 en ambas cuentas.');
          return;
        }
        await payRecurringItem({
          item: payingItem,
          payments: [
            { accountId: payAccountId, amount: amt1 },
            { accountId: payAccount2Id, amount: amt2 },
          ],
          exchangeRate: usdToVesRate,
        });
      } else {
        await payRecurringItem({
          item: payingItem,
          accountId: payAccountId,
          exchangeRate: usdToVesRate,
        });
      }
      setPayingItem(null);
      void syncNow();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
    }
  }

  function handleDelete(id: string) {
    setDeletingId(id);
  }

  async function confirmDelete() {
    if (!deletingId) return;
    await deleteRecurringItem(deletingId);
    setDeletingId(null);
    void syncNow();
  }

  return (
    <div className="space-y-5">
      {/* Resumen de compromisos fijos */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border hairline bg-[#17181B] p-4">
          <p className="text-xs text-[#A1A6B0]">Gastos fijos al mes</p>
          <p className="mt-1.5 font-mono text-xl font-medium tabular-nums text-[#F4F4F5]">
            {formatCurrency(monthlyCommittedUsd, 'USD')}
          </p>
          <p className="font-mono text-[11px] tabular-nums text-[#6C717C] mt-0.5">
            {formatCurrency(convertCurrency(monthlyCommittedUsd, 'USD', 'VES', usdToVesRate), 'VES')}
          </p>
        </div>

        <div className="rounded-2xl border hairline bg-[#17181B] p-4">
          <p className="text-xs text-[#A1A6B0]">Ingresos fijos al mes</p>
          <p className="mt-1.5 font-mono text-xl font-medium tabular-nums text-[#2DD4BF]">
            {formatCurrency(monthlyFixedIncomeUsd, 'USD')}
          </p>
          <p className="text-[11px] text-[#6C717C] mt-0.5">Quincenas y entradas fijas</p>
        </div>

        <div className="rounded-2xl border hairline bg-[#17181B] p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#A1A6B0]">Próximos 7 días</p>
            <p className="mt-1.5 font-mono text-xl font-medium tabular-nums text-[#F4F4F5]">
              {dueSoonCount} {dueSoonCount === 1 ? 'pago' : 'pagos'}
            </p>
            <p className="text-[11px] text-amber-400/90 mt-0.5">Por vencer o vencidos</p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-[10px] bg-[#F4F4F5] hover:bg-white px-3.5 py-2 text-xs font-medium text-[#111214] transition-colors shrink-0"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} />
            Agregar
          </button>
        </div>
      </div>

      {/* Plantillas rápidas */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[#6C717C] mr-1">Frecuentes:</span>
        {QUICK_RECURRING_PRESETS.map((preset) => (
          <button
            key={preset.title}
            type="button"
            onClick={() => applyPreset(preset)}
            className="rounded-[10px] border hairline bg-[#17181B] hover:bg-[#1E2024] px-3 py-1.5 text-xs text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
          >
            {preset.title}
          </button>
        ))}
      </div>

      {/* Lista de recurrentes */}
      {sortedItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed hairline bg-[#17181B] p-10 text-center space-y-2.5">
          <Repeat className="h-7 w-7 mx-auto text-[#6C717C]" strokeWidth={1.5} />
          <p className="text-sm text-[#A1A6B0]">
            Registra tus pagos fijos (internet, saldo, Netflix, alquiler) para controlar tu mes
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border hairline bg-[#17181B] divide-y divide-white/[0.06]">
          {sortedItems.map((item) => {
            const days = getDaysUntil(item.nextDueDate);
            const linkedAcc = item.accountId ? accountMap.get(item.accountId) : undefined;
            const dueLabel =
              days < 0
                ? `Vencido hace ${Math.abs(days)} d`
                : days === 0
                  ? 'Vence hoy'
                  : days === 1
                    ? 'Vence mañana'
                    : `En ${days} días`;

            return (
              <div
                key={item.id}
                className="px-5 py-3.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 hover:bg-[#1E2024]/50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="h-9 w-9 rounded-[10px] bg-[#1E2024] border hairline flex items-center justify-center shrink-0 text-[#A1A6B0]">
                    <CalendarClock className="h-4 w-4" strokeWidth={1.5} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm text-[#F4F4F5] truncate">{item.title}</p>
                      <span className="text-[11px] text-[#6C717C]">
                        {FREQUENCY_LABELS[item.frequency]}
                      </span>
                    </div>
                    <p className="text-xs text-[#6C717C] mt-0.5">
                      <span
                        className={
                          days <= 0
                            ? 'text-rose-400'
                            : days <= 5
                              ? 'text-amber-400'
                              : 'text-[#A1A6B0]'
                        }
                      >
                        {dueLabel}
                      </span>
                      {' • '}
                      {new Date(item.nextDueDate).toLocaleDateString('es-VE')}
                      {linkedAcc ? ` • ${linkedAcc.name}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 ml-auto">
                  <span
                    className={`font-mono text-sm tabular-nums ${
                      item.type === 'INCOME' ? 'text-[#2DD4BF]' : 'text-[#F4F4F5]'
                    }`}
                  >
                    {item.type === 'INCOME' ? '+' : '-'}
                    {formatCurrency(item.amount, item.currency)}
                  </span>

                  <button
                    type="button"
                    disabled={accounts.length === 0}
                    onClick={() => openPayModal(item)}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border hairline bg-[#1E2024] hover:bg-[#24262B] disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors"
                  >
                    <Check className="h-3.5 w-3.5 text-[#2DD4BF]" strokeWidth={1.75} />
                    {item.type === 'INCOME' ? 'Cobrar' : 'Pagar'}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-[#F4F4F5] transition-colors"
                    aria-label="Editar recurrente"
                  >
                    <Pencil className="h-4 w-4" strokeWidth={1.5} />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-rose-400 transition-colors"
                    aria-label="Eliminar recurrente"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal crear / editar recurrente */}
      <ModalShell
        open={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingItem(null);
        }}
        title={
          editingItem
            ? `Editar — ${editingItem.title}`
            : 'Nuevo gasto o ingreso recurrente'
        }
        subtitle="Te avisará cuando se acerque la fecha y podrás pagarlo en 1 clic"
      >
        <div className="grid grid-cols-2 rounded-xl border hairline bg-[#111214] p-1 text-xs font-medium mb-4">
          <button
            type="button"
            onClick={() => setType('EXPENSE')}
            className={`rounded-lg py-2 transition-colors ${
              type === 'EXPENSE' ? 'bg-[#24262B] text-[#F4F4F5]' : 'text-[#6C717C]'
            }`}
          >
            Gasto fijo
          </button>
          <button
            type="button"
            onClick={() => setType('INCOME')}
            className={`rounded-lg py-2 transition-colors ${
              type === 'INCOME' ? 'bg-[#24262B] text-[#F4F4F5]' : 'text-[#6C717C]'
            }`}
          >
            Ingreso fijo
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Nombre</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Internet fibra, Netflix, alquiler"
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] outline-none focus:border-[#2DD4BF]/60"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Monto</label>
              <input
                required
                type="text"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(sanitizeDecimalInput(e.target.value))}
                placeholder="35,00"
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
              <label className="block text-xs text-[#A1A6B0]">Frecuencia</label>
              <select
                value={frequency}
                onChange={(e) =>
                  setFrequency(e.target.value as 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'YEARLY')
                }
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                <option value="WEEKLY">Semanal</option>
                <option value="BIWEEKLY">Quincenal</option>
                <option value="MONTHLY">Mensual</option>
                <option value="YEARLY">Anual</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Próxima fecha</label>
              <input
                type="date"
                required
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              />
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
              <label className="block text-xs text-[#A1A6B0]">Cuenta preferida</label>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                <option value="">Elegir al pagar</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Guardar recurrente
          </button>
        </form>
      </ModalShell>

      {/* Modal confirmar pago (simple o dividido en 2 cuentas) */}
      <ModalShell
        open={Boolean(payingItem)}
        onClose={() => {
          setPayingItem(null);
          setPayError(null);
        }}
        title={payingItem ? `Confirmar — ${payingItem.title}` : 'Confirmar pago'}
        subtitle="Se creará el movimiento en tu cuenta y avanzará la próxima fecha"
      >
        {payingItem && (() => {
          const acc1 = accountMap.get(payAccountId);
          const acc2 = accountMap.get(payAccount2Id);
          const bal1 = acc1 ? (balanceMap.get(acc1.id) ?? 0) : 0;
          const bal2 = acc2 ? (balanceMap.get(acc2.id) ?? 0) : 0;
          const singleConverted = acc1
            ? convertCurrency(payingItem.amount, payingItem.currency, acc1.currency, usdToVesRate)
            : payingItem.amount;

          const insufficientSingle =
            !splitPay &&
            payingItem.type === 'EXPENSE' &&
            acc1 !== undefined &&
            singleConverted > bal1 + 0.001;

          const amt1Num = parseDecimalInput(payAmount1) || 0;
          const amt2Num = parseDecimalInput(payAmount2) || 0;
          const insufficientSplit1 =
            splitPay &&
            payingItem.type === 'EXPENSE' &&
            acc1 !== undefined &&
            amt1Num > bal1 + 0.001;
          const insufficientSplit2 =
            splitPay &&
            payingItem.type === 'EXPENSE' &&
            acc2 !== undefined &&
            amt2Num > bal2 + 0.001;

          const hasInsufficient = insufficientSingle || insufficientSplit1 || insufficientSplit2;

          return (
            <form onSubmit={handleConfirmPay} className="space-y-4">
              <div className="rounded-xl border hairline bg-[#111214] p-3.5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#A1A6B0]">Monto del compromiso</span>
                  <span className="font-mono text-sm font-medium tabular-nums text-[#F4F4F5]">
                    {formatCurrency(payingItem.amount, payingItem.currency)}
                  </span>
                </div>
                {payingItem.currency !== 'USD' && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#6C717C]">Equivalente en USD</span>
                    <span className="font-mono tabular-nums text-[#A1A6B0]">
                      {formatCurrency(
                        convertCurrency(payingItem.amount, payingItem.currency, 'USD', usdToVesRate),
                        'USD'
                      )}
                      {payingItem.currency !== 'VES' && (
                        <>
                          {' • '}
                          {formatCurrency(
                            convertCurrency(
                              payingItem.amount,
                              payingItem.currency,
                              'VES',
                              usdToVesRate
                            ),
                            'VES'
                          )}
                        </>
                      )}
                    </span>
                  </div>
                )}
                {!splitPay && acc1 && acc1.currency !== payingItem.currency && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#6C717C]">
                      A descontar en {acc1.name} ({acc1.currency})
                    </span>
                    <span className="font-mono tabular-nums text-[#2DD4BF]">
                      {formatCurrency(singleConverted, acc1.currency)}
                    </span>
                  </div>
                )}
              </div>

              {payingItem.type === 'EXPENSE' && accounts.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !splitPay;
                    setSplitPay(next);
                    setPayError(null);
                    if (next && acc1) {
                      const init1 = computeInitialSplitAmount1(payingItem, payAccountId);
                      setPayAmount1(init1);
                      const targetAcc2 =
                        payAccount2Id && payAccount2Id !== payAccountId
                          ? payAccount2Id
                          : (accounts.find((a) => a.id !== payAccountId)?.id ?? '');
                      setPayAccount2Id(targetAcc2);
                      recalcSplitSecond(payAccountId, init1, targetAcc2);
                    }
                  }}
                  className={`w-full flex items-center justify-between rounded-[10px] border px-3.5 py-2 text-xs transition-colors ${
                    splitPay
                      ? 'border-[#2DD4BF]/40 bg-[#2DD4BF]/10 text-[#2DD4BF]'
                      : 'hairline bg-[#111214] text-[#A1A6B0] hover:text-[#F4F4F5]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    <Split className="h-3.5 w-3.5" strokeWidth={1.6} />
                    Dividir pago en 2 cuentas (pago mixto)
                  </span>
                  <span className="text-[11px]">{splitPay ? 'Activo' : 'Opcional'}</span>
                </button>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">
                  {splitPay ? 'Cuenta 1' : 'Cuenta'}
                </label>
                <select
                  required
                  value={payAccountId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setPayAccountId(nextId);
                    setPayError(null);
                    if (splitPay) {
                      let next2 = payAccount2Id;
                      if (next2 === nextId) {
                        next2 = accounts.find((a) => a.id !== nextId)?.id ?? '';
                        setPayAccount2Id(next2);
                      }
                      const nextAmt1 = computeInitialSplitAmount1(payingItem, nextId);
                      setPayAmount1(nextAmt1);
                      recalcSplitSecond(nextId, nextAmt1, next2);
                    }
                  }}
                  className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.currency}) — Disp: {formatCurrency(balanceMap.get(a.id) ?? 0, a.currency)}
                    </option>
                  ))}
                </select>
              </div>

              {splitPay && (
                <>
                  <div
                    className={
                      acc1 && acc1.currency !== payingItem.currency ? 'grid grid-cols-2 gap-3' : ''
                    }
                  >
                    <div className="space-y-1.5">
                      <label className="block text-xs text-[#A1A6B0]">
                        Monto en {acc1?.currency ?? 'Cuenta 1'}
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        required
                        value={payAmount1}
                        onChange={(e) => {
                          const val = sanitizeDecimalInput(e.target.value);
                          setPayAmount1(val);
                          setPayError(null);
                          recalcSplitSecond(payAccountId, val, payAccount2Id);
                        }}
                        className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                      />
                    </div>

                    {acc1 && acc1.currency !== payingItem.currency && (
                      <div className="space-y-1.5">
                        <label className="block text-xs text-[#2DD4BF]">
                          Equivalente ({payingItem.currency})
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={
                            parseDecimalInput(payAmount1) > 0
                              ? String(
                                  convertCurrency(
                                    parseDecimalInput(payAmount1),
                                    acc1.currency,
                                    payingItem.currency,
                                    usdToVesRate
                                  )
                                )
                              : ''
                          }
                          onChange={(e) => {
                            const valInItem = parseDecimalInput(sanitizeDecimalInput(e.target.value));
                            setPayError(null);
                            if (valInItem > 0) {
                              const inAcc1 = String(
                                convertCurrency(
                                  valInItem,
                                  payingItem.currency,
                                  acc1.currency,
                                  usdToVesRate
                                )
                              );
                              setPayAmount1(inAcc1);
                              recalcSplitSecond(payAccountId, inAcc1, payAccount2Id);
                            } else {
                              setPayAmount1('');
                              recalcSplitSecond(payAccountId, '0', payAccount2Id);
                            }
                          }}
                          className="w-full rounded-[10px] border border-[#2DD4BF]/40 bg-[#111214] px-3 py-2 font-mono text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs text-[#A1A6B0]">Cuenta 2 (resto)</label>
                    <select
                      required
                      value={payAccount2Id}
                      onChange={(e) => {
                        setPayAccount2Id(e.target.value);
                        setPayError(null);
                        recalcSplitSecond(payAccountId, payAmount1, e.target.value);
                      }}
                      className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                    >
                      {accounts
                        .filter((a) => a.id !== payAccountId)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.currency}) — Disp:{' '}
                            {formatCurrency(balanceMap.get(a.id) ?? 0, a.currency)}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs text-[#A1A6B0]">
                      Monto desde {acc2?.name ?? 'Cuenta 2'} ({acc2?.currency ?? ''})
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={payAmount2}
                      onChange={(e) => {
                        setPayAmount2(sanitizeDecimalInput(e.target.value));
                        setPayError(null);
                      }}
                      className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                    />
                  </div>
                </>
              )}

              {(hasInsufficient || payError) && (
                <div className="rounded-[10px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {payError ??
                    (insufficientSingle && acc1
                      ? `Saldo insuficiente en ${acc1.name} (disponible: ${formatCurrency(bal1, acc1.currency)}, requerido: ${formatCurrency(singleConverted, acc1.currency)}).`
                      : insufficientSplit1 && acc1
                        ? `Saldo insuficiente en ${acc1.name} (disponible: ${formatCurrency(bal1, acc1.currency)}).`
                        : acc2
                          ? `Saldo insuficiente en ${acc2.name} (disponible: ${formatCurrency(bal2, acc2.currency)}).`
                          : 'Saldo insuficiente.')}
                </div>
              )}

              <button
                type="submit"
                disabled={hasInsufficient}
                className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed py-2.5 text-sm font-medium text-[#111214] transition-colors"
              >
                {splitPay ? 'Confirmar pago dividido' : 'Confirmar registro'}
              </button>
            </form>
          );
        })()}
      </ModalShell>

      <ConfirmModal
        open={Boolean(deletingId)}
        title="¿Eliminar este pago recurrente?"
        description="Dejará de aparecer en tus compromisos fijos mensuales. Los movimientos ya registrados no se borrarán."
        confirmLabel="Eliminar recurrente"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}
