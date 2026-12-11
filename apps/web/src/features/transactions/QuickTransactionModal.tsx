import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { convertCurrency } from '@app-gasto/shared';
import { db } from '../../db/database';
import { saveTransaction } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from '../../components/MotionPrimitives';

export function QuickTransactionModal() {
  const open = useAppStore((s) => s.quickTxOpen);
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
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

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

  useEffect(() => {
    if (open && accounts.length > 0 && !accountId) {
      setAccountId(accounts[0].id);
    }
  }, [open, accounts, accountId]);

  const selectedOrigin = accounts.find((a) => a.id === accountId);
  const selectedDest = accounts.find((a) => a.id === destinationAccountId);
  const isCrossCurrency =
    type === 'TRANSFER' &&
    selectedOrigin &&
    selectedDest &&
    selectedOrigin.currency !== selectedDest.currency;

  const filteredCategories = categories.filter((c) =>
    type === 'INCOME' ? c.type === 'INCOME' : c.type === 'EXPENSE'
  );

  function handleAmountChange(val: string) {
    setAmount(val);
    if (isCrossCurrency && selectedOrigin && selectedDest && Number(val) > 0) {
      const converted = convertCurrency(
        Number(val),
        selectedOrigin.currency,
        selectedDest.currency,
        usdToVesRate
      );
      setDestinationAmount(String(converted));
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const origin = accounts.find((a) => a.id === accountId);
    if (!origin || !Number(amount) || !description.trim()) return;

    const dest =
      type === 'TRANSFER' ? accounts.find((a) => a.id === destinationAccountId) : undefined;
    if (type === 'TRANSFER' && (!dest || dest.id === origin.id)) return;

    await saveTransaction({
      accountId: origin.id,
      destinationAccountId: dest?.id ?? null,
      cardId: type === 'EXPENSE' && cardId ? cardId : null,
      categoryId: type !== 'TRANSFER' && categoryId ? categoryId : null,
      type,
      amount: Number(amount),
      currency: origin.currency,
      destinationAmount: dest ? Number(destinationAmount) || Number(amount) : null,
      destinationCurrency: dest?.currency ?? null,
      exchangeRate: usdToVesRate,
      feeAmount: 0,
      description: description.trim(),
      notes: null,
      transactionDate: new Date(`${date}T12:00:00`).toISOString(),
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
      title="Registrar movimiento"
      subtitle="Se guarda al instante en tu dispositivo"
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
                    {a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>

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
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="0.00"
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
                  type="number"
                  step="0.01"
                  value={destinationAmount}
                  onChange={(e) => setDestinationAmount(e.target.value)}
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
              <label className="block text-xs text-[#A1A6B0]">Descripción</label>
              <input
                required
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

            <button
              type="submit"
              className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
            >
              Guardar movimiento
            </button>
          </form>
        </>
      )}
    </ModalShell>
  );
}
