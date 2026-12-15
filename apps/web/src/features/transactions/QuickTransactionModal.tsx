import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Split } from 'lucide-react';
import {
  calculateAccountBalance,
  convertCurrency,
  formatCurrency,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import { saveSplitExpense, saveTransaction } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { parseDecimalInput, sanitizeDecimalInput } from '../../lib/numbers';
import { buildTransactionDateIso, toLocalDateInputValue } from '../../lib/dates';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from '../../components/MotionPrimitives';

export function QuickTransactionModal() {
  const open = useAppStore((s) => s.quickTxOpen);
  const editingTx = useAppStore((s) => s.editingTx);
  const setOpen = useAppStore((s) => s.setQuickTxOpen);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);

  const [type, setType] = useState<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  const [accountId, setAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [cardId, setCardId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [destinationAmount, setDestinationAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(() => toLocalDateInputValue());
  const [splitExpense, setSplitExpense] = useState(false);
  const [secondAccountId, setSecondAccountId] = useState('');
  const [secondAmount, setSecondAmount] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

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
  const cards = useLiveQuery(() => db.cards.filter((c) => !c.deletedAt).toArray(), [], []);
  const categories = useLiveQuery(
    () => db.categories.filter((c) => !c.deletedAt).toArray(),
    [],
    []
  );

  // Al abrir para editar, precargar los datos; al abrir para nuevo, resetear limpio
  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (editingTx) {
      setType(editingTx.type);
      setAccountId(editingTx.accountId);
      setDestinationAccountId(editingTx.destinationAccountId ?? '');
      setCardId(editingTx.cardId ?? '');
      setCategoryId(editingTx.categoryId ?? '');
      setAmount(String(editingTx.amount));
      setDestinationAmount(
        editingTx.destinationAmount ? String(editingTx.destinationAmount) : ''
      );
      setDescription(editingTx.description);
      setDate(toLocalDateInputValue(editingTx.transactionDate));
      setSplitExpense(false);
      setSecondAccountId('');
      setSecondAmount('');
    } else {
      setType('EXPENSE');
      setAccountId((prev) => prev || accounts[0]?.id || '');
      setDestinationAccountId('');
      setCardId('');
      setCategoryId('');
      setAmount('');
      setDestinationAmount('');
      setDescription('');
      setDate(toLocalDateInputValue());
      setSplitExpense(false);
      setSecondAccountId(accounts[1]?.id ?? '');
      setSecondAmount('');
    }
  }, [open, editingTx]);

  useEffect(() => {
    if (open && !editingTx && accounts.length > 0 && !accountId) {
      setAccountId(accounts[0].id);
    }
  }, [open, editingTx, accounts, accountId]);

  const txWithoutEditing = editingTx
    ? transactions.filter((t) => t.id !== editingTx.id)
    : transactions;
  const balanceMap = new Map(
    accounts.map((a) => [a.id, calculateAccountBalance(a, txWithoutEditing)])
  );

  const selectedOrigin = accounts.find((a) => a.id === accountId);
  const selectedSecond = accounts.find((a) => a.id === secondAccountId);
  const selectedDest = accounts.find((a) => a.id === destinationAccountId);
  const isCrossCurrency =
    type === 'TRANSFER' &&
    selectedOrigin &&
    selectedDest &&
    selectedOrigin.currency !== selectedDest.currency;

  const filteredCategories = categories
    .filter((c) => (type === 'INCOME' ? c.type === 'INCOME' : c.type === 'EXPENSE'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const originBalance = selectedOrigin ? (balanceMap.get(selectedOrigin.id) ?? 0) : 0;
  const secondBalance = selectedSecond ? (balanceMap.get(selectedSecond.id) ?? 0) : 0;
  const amountNum = parseDecimalInput(amount) || 0;
  const secondAmountNum = parseDecimalInput(secondAmount) || 0;

  const insufficientOrigin =
    (type === 'EXPENSE' || type === 'TRANSFER') &&
    selectedOrigin !== undefined &&
    amountNum > originBalance + 0.001;

  const insufficientSecond =
    type === 'EXPENSE' &&
    splitExpense &&
    !editingTx &&
    selectedSecond !== undefined &&
    secondAmountNum > secondBalance + 0.001;

  const hasInsufficient = insufficientOrigin || insufficientSecond;

  function handleAmountChange(raw: string) {
    const val = sanitizeDecimalInput(raw);
    setAmount(val);
    setFormError(null);
    const parsedVal = parseDecimalInput(val);
    if (isCrossCurrency && selectedOrigin && selectedDest && parsedVal > 0) {
      const converted = convertCurrency(
        parsedVal,
        selectedOrigin.currency,
        selectedDest.currency,
        usdToVesRate
      );
      setDestinationAmount(String(converted));
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const origin = accounts.find((a) => a.id === accountId);
    const parsedAmount = parseDecimalInput(amount);
    if (!origin || !(parsedAmount > 0)) return;

    if (hasInsufficient) {
      setFormError('Saldo insuficiente en la cuenta seleccionada.');
      return;
    }

    const dest =
      type === 'TRANSFER' ? accounts.find((a) => a.id === destinationAccountId) : undefined;
    if (type === 'TRANSFER' && (!dest || dest.id === origin.id)) return;

    const selectedCategory = categories.find((c) => c.id === categoryId);
    const finalDescription =
      description.trim() ||
      (type === 'TRANSFER' && dest
        ? `${origin.name} → ${dest.name}`
        : selectedCategory?.name ?? (type === 'INCOME' ? 'Ingreso' : 'Gasto'));

    if (type === 'EXPENSE' && splitExpense && !editingTx) {
      if (!secondAccountId || secondAccountId === origin.id) {
        setFormError('Selecciona una segunda cuenta diferente.');
        return;
      }
      const parsedSecondAmount = parseDecimalInput(secondAmount);
      if (!(parsedSecondAmount > 0)) {
        setFormError('Ingresa un monto válido para la segunda cuenta.');
        return;
      }
      try {
        await saveSplitExpense({
          splits: [
            { accountId: origin.id, amount: parsedAmount },
            { accountId: secondAccountId, amount: parsedSecondAmount },
          ],
          categoryId: categoryId || null,
          description: finalDescription,
          exchangeRate: usdToVesRate,
          transactionDate: buildTransactionDateIso(date),
        });
        setOpen(false);
        void syncNow();
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'No se pudo guardar el pago dividido.');
      }
      return;
    }

    await saveTransaction({
      id: editingTx?.id,
      accountId: origin.id,
      destinationAccountId: dest?.id ?? null,
      cardId: type === 'EXPENSE' && cardId ? cardId : null,
      categoryId: type !== 'TRANSFER' && categoryId ? categoryId : null,
      type,
      amount: parsedAmount,
      currency: origin.currency,
      destinationAmount: dest
        ? (parseDecimalInput(destinationAmount) > 0 ? parseDecimalInput(destinationAmount) : parsedAmount)
        : null,
      destinationCurrency: dest?.currency ?? null,
      exchangeRate: usdToVesRate,
      feeAmount: editingTx?.feeAmount ?? 0,
      description: finalDescription,
      notes: editingTx?.notes ?? null,
      transactionDate: buildTransactionDateIso(date, editingTx?.transactionDate),
    });

    setOpen(false);
    setAmount('');
    setDestinationAmount('');
    setDescription('');
    setCardId('');
    void syncNow();
  }

  return (
    <ModalShell
      open={open}
      onClose={() => setOpen(false)}
      title={editingTx ? 'Editar movimiento' : 'Registrar movimiento'}
      subtitle={
        editingTx
          ? 'Los saldos de tus cuentas se recalcularán automáticamente'
          : 'Se guarda al instante en tu dispositivo'
      }
    >
      {accounts.length === 0 ? (
        <div className="space-y-4 py-2 text-center">
          <p className="text-sm text-[#A1A6B0]">
            Primero necesitas crear al menos una cuenta (Binance, Zinli, BDV, efectivo) para
            registrar movimientos.
          </p>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setActiveTab('accounts');
            }}
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Ir a crear mi primera cuenta
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 rounded-xl border hairline bg-[#111214] p-1 text-xs font-medium mb-4">
            {(
              [
                ['EXPENSE', 'Gasto'],
                ['INCOME', 'Ingreso'],
                ['TRANSFER', 'Transferencia'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setType(key)}
                className={`rounded-lg py-2 transition-colors ${
                  type === key
                    ? 'bg-[#24262B] text-[#F4F4F5]'
                    : 'text-[#6C717C] hover:text-[#A1A6B0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">
                {type === 'INCOME' ? 'Cuenta destino' : 'Cuenta origen'}
              </label>
              <select
                required
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                <option value="">Selecciona una cuenta</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.currency}) — Disp: {formatCurrency(balanceMap.get(a.id) ?? 0, a.currency)}
                  </option>
                ))}
              </select>
            </div>

            {type === 'EXPENSE' && !editingTx && accounts.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const next = !splitExpense;
                  setSplitExpense(next);
                  setFormError(null);
                  if (next && (!secondAccountId || secondAccountId === accountId)) {
                    setSecondAccountId(accounts.find((a) => a.id !== accountId)?.id ?? '');
                  }
                }}
                className={`w-full flex items-center justify-between rounded-[10px] border px-3.5 py-2 text-xs transition-colors ${
                  splitExpense
                    ? 'border-[#2DD4BF]/40 bg-[#2DD4BF]/10 text-[#2DD4BF]'
                    : 'hairline bg-[#111214] text-[#A1A6B0] hover:text-[#F4F4F5]'
                }`}
              >
                <span className="inline-flex items-center gap-2 font-medium">
                  <Split className="h-3.5 w-3.5" strokeWidth={1.6} />
                  Dividir gasto en 2 cuentas (pago mixto)
                </span>
                <span className="text-[11px]">{splitExpense ? 'Activo' : 'Opcional'}</span>
              </button>
            )}

            {type === 'TRANSFER' && (
              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Cuenta destino</label>
                <select
                  required
                  value={destinationAccountId}
                  onChange={(e) => setDestinationAccountId(e.target.value)}
                  className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                >
                  <option value="">Selecciona cuenta destino</option>
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.currency})
                      </option>
                    ))}
                </select>
              </div>
            )}

            {type === 'EXPENSE' && cards.length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Tarjeta usada (opcional)</label>
                <select
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                >
                  <option value="">Ninguna / Pago directo</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.alias} (•••• {c.lastFour})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">
                  Monto {selectedOrigin ? `(${selectedOrigin.currency})` : ''}
                </label>
                <input
                  required
                  type="text"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Fecha</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                />
              </div>
            </div>

            {isCrossCurrency && selectedDest && (
              <div className="space-y-1.5">
                <label className="block text-xs text-[#2DD4BF]">
                  Monto recibido en {selectedDest.name} ({selectedDest.currency})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={destinationAmount}
                  onChange={(e) => setDestinationAmount(sanitizeDecimalInput(e.target.value))}
                  className="w-full rounded-[10px] border border-[#2DD4BF]/40 bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none"
                />
              </div>
            )}

            {type !== 'TRANSFER' && (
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
            )}

            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Descripción (opcional)</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  type === 'TRANSFER'
                    ? 'Venta USDT Binance P2P a BDV'
                    : 'Mercado, pago de internet, quincena'
                }
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] outline-none focus:border-[#2DD4BF]/60"
              />
            </div>

            {type === 'EXPENSE' && splitExpense && !editingTx && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border hairline bg-[#111214]/60 p-3">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#A1A6B0]">Segunda cuenta</label>
                  <select
                    required
                    value={secondAccountId}
                    onChange={(e) => {
                      setSecondAccountId(e.target.value);
                      setFormError(null);
                    }}
                    className="w-full rounded-[10px] border hairline bg-[#111214] px-2.5 py-2 text-xs text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                  >
                    <option value="">Selecciona cuenta</option>
                    {accounts
                      .filter((a) => a.id !== accountId)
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
                    Monto 2 {selectedSecond ? `(${selectedSecond.currency})` : ''}
                  </label>
                  <input
                    required
                    type="text"
                    inputMode="decimal"
                    value={secondAmount}
                    onChange={(e) => {
                      setSecondAmount(sanitizeDecimalInput(e.target.value));
                      setFormError(null);
                    }}
                    placeholder="0,00"
                    className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                  />
                </div>
              </div>
            )}

            {(hasInsufficient || formError) && (
              <div className="rounded-[10px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {formError ??
                  (insufficientOrigin && selectedOrigin
                    ? `Saldo insuficiente en ${selectedOrigin.name} (disponible: ${formatCurrency(originBalance, selectedOrigin.currency)}).`
                    : selectedSecond
                      ? `Saldo insuficiente en ${selectedSecond.name} (disponible: ${formatCurrency(secondBalance, selectedSecond.currency)}).`
                      : 'Saldo insuficiente.')}
              </div>
            )}

            <button
              type="submit"
              disabled={hasInsufficient}
              className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed py-2.5 text-sm font-medium text-[#111214] transition-colors"
            >
              {editingTx
                ? 'Guardar cambios'
                : splitExpense && type === 'EXPENSE'
                  ? 'Registrar gasto dividido'
                  : 'Guardar movimiento'}
            </button>
          </form>
        </>
      )}
    </ModalShell>
  );
}
