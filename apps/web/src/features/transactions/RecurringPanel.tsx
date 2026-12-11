import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarClock, Check, Plus, Repeat, Trash2 } from 'lucide-react';
import {
  CURRENCY_LIST,
  convertCurrency,
  formatCurrency,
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
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from '../../components/MotionPrimitives';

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
  const [payingItem, setPayingItem] = useState<RecurringItemDTO | null>(null);
  const [payAccountId, setPayAccountId] = useState('');

  // Form state
  const [type, setType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [frequency, setFrequency] = useState<'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'YEARLY'>(
    'MONTHLY'
  );
  const [nextDueDate, setNextDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountId, setAccountId] = useState('');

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

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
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

  function applyPreset(preset: (typeof QUICK_RECURRING_PRESETS)[number]) {
    setTitle(preset.title);
    setType(preset.type);
    setCurrency(preset.currency);
    setFrequency(preset.frequency);
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !Number(amount)) return;

    await saveRecurringItem({
      type,
      title: title.trim(),
      amount: Number(amount),
      currency,
      frequency,
      nextDueDate: new Date(`${nextDueDate}T12:00:00`).toISOString(),
      accountId: accountId || null,
      cardId: null,
      categoryId: null,
      lastPaidAt: null,
      notes: null,
      isActive: true,
    });

    setShowModal(false);
    setTitle('');
    setAmount('');
    void syncNow();
  }

  async function handleConfirmPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payingItem || !payAccountId) return;
    await payRecurringItem({
      item: payingItem,
      accountId: payAccountId,
      exchangeRate: usdToVesRate,
    });
    setPayingItem(null);
    void syncNow();
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar este pago recurrente?')) return;
    await deleteRecurringItem(id);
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
            onClick={() => setShowModal(true)}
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
                    onClick={() => {
                      setPayingItem(item);
                      setPayAccountId(item.accountId ?? accounts[0]?.id ?? '');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-[10px] border hairline bg-[#1E2024] hover:bg-[#24262B] disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors"
                  >
                    <Check className="h-3.5 w-3.5 text-[#2DD4BF]" strokeWidth={1.75} />
                    {item.type === 'INCOME' ? 'Cobrar' : 'Pagar'}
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

      {/* Modal crear recurrente */}
      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Nuevo gasto o ingreso recurrente"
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
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="35.00"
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

          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Cuenta preferida (opcional)</label>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
            >
              <option value="">Elegir al momento de pagar</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Guardar recurrente
          </button>
        </form>
      </ModalShell>

      {/* Modal confirmar pago en 1 clic */}
      <ModalShell
        open={Boolean(payingItem)}
        onClose={() => setPayingItem(null)}
        title={payingItem ? `Confirmar — ${payingItem.title}` : 'Confirmar pago'}
        subtitle="Se creará el movimiento en tu cuenta y avanzará la próxima fecha"
      >
        <form onSubmit={handleConfirmPay} className="space-y-4">
          <div className="rounded-xl border hairline bg-[#111214] p-3.5 flex items-center justify-between text-xs">
            <span className="text-[#A1A6B0]">Monto</span>
            <span className="font-mono text-sm font-medium tabular-nums text-[#F4F4F5]">
              {payingItem ? formatCurrency(payingItem.amount, payingItem.currency) : ''}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Cuenta</label>
            <select
              required
              value={payAccountId}
              onChange={(e) => setPayAccountId(e.target.value)}
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Confirmar registro
          </button>
        </form>
      </ModalShell>
    </div>
  );
}
