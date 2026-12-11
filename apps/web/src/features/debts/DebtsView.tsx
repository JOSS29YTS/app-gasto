import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import { CheckCircle2, HandCoins, Plus, Trash2 } from 'lucide-react';
import {
  CURRENCY_LIST,
  calculateDebtSummary,
  formatCurrency,
  type CurrencyCode,
  type DebtDTO,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import { deleteDebt, recordDebtPayment, saveDebt } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { useAppStore } from '../../store/useAppStore';
import { EASE_EXACT, ModalShell } from '../../components/MotionPrimitives';

export function DebtsView() {
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);
  const [tab, setTab] = useState<'I_OWE' | 'OWED_TO_ME'>('I_OWE');
  const [showModal, setShowModal] = useState(false);
  const [payingDebt, setPayingDebt] = useState<DebtDTO | null>(null);

  const [personName, setPersonName] = useState('');
  const [description, setDescription] = useState('');
  const [totalAmount, setTotalAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [dueDate, setDueDate] = useState('');

  const [payAmount, setPayAmount] = useState('');
  const [payAccountId, setPayAccountId] = useState('');
  const [payNotes, setPayNotes] = useState('');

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

  const visibleDebts = debts
    .filter((d) => d.direction === tab)
    .sort((a, b) => (a.status === 'PAID' ? 1 : 0) - (b.status === 'PAID' ? 1 : 0));

  async function handleCreateDebt(e: React.FormEvent) {
    e.preventDefault();
    if (!personName.trim() || !Number(totalAmount)) return;
    await saveDebt({
      direction: tab,
      personName: personName.trim(),
      description: description.trim() || 'Préstamo',
      totalAmount: Number(totalAmount),
      currency,
      status: 'OPEN',
      startDate: new Date().toISOString(),
      dueDate: dueDate ? new Date(`${dueDate}T12:00:00`).toISOString() : null,
    });
    setShowModal(false);
    setPersonName('');
    setDescription('');
    setTotalAmount('');
    setDueDate('');
    void syncNow();
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payingDebt || !Number(payAmount)) return;
    await recordDebtPayment({
      debt: payingDebt,
      amount: Number(payAmount),
      accountId: payAccountId || undefined,
      exchangeRate: usdToVesRate,
      notes: payNotes.trim() || undefined,
    });
    setPayingDebt(null);
    setPayAmount('');
    setPayAccountId('');
    setPayNotes('');
    void syncNow();
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar esta deuda?')) return;
    await deleteDebt(id);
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
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white px-4 py-2 text-xs font-medium text-[#111214] transition-colors"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Nueva deuda
        </button>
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleDebts.map((debt) => {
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
                    <p className="text-xs text-[#A1A6B0] mt-0.5">{debt.description}</p>
                    {debt.dueDate && (
                      <p className="font-mono text-[11px] text-[#6C717C] mt-1">
                        Vence {new Date(debt.dueDate).toLocaleDateString('es-VE')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(debt.id)}
                    className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-rose-400 transition-colors"
                    aria-label="Eliminar deuda"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                  </button>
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
                        setPayingDebt(debt);
                        setPayAmount(String(summary.remaining));
                        setPayAccountId(accounts[0]?.id ?? '');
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
      )}

      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        title={tab === 'I_OWE' ? 'Nueva deuda por pagar' : 'Nuevo préstamo por cobrar'}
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
            <label className="block text-xs text-[#A1A6B0]">Motivo</label>
            <input
              required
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
                type="number"
                step="0.01"
                min="0.01"
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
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
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Fecha límite (opcional)</label>
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
            />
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
        onClose={() => setPayingDebt(null)}
        title={payingDebt ? `Abono — ${payingDebt.personName}` : 'Registrar abono'}
        subtitle="El saldo de la cuenta elegida se actualizará automáticamente"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">
              Monto a abonar ({payingDebt?.currency ?? 'USD'})
            </label>
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Cuenta utilizada</label>
            <select
              value={payAccountId}
              onChange={(e) => setPayAccountId(e.target.value)}
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
            >
              <option value="">No afectar saldo de cuentas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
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

          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Confirmar abono
          </button>
        </form>
      </ModalShell>
    </div>
  );
}
