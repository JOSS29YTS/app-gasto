import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CreditCard, Plus, Trash2, Wifi } from 'lucide-react';
import {
  CURRENCY_LIST,
  calculateAccountBalance,
  formatCurrency,
  type CurrencyCode,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import { deleteCard, saveCard } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { parseDecimalInput, sanitizeDecimalInput } from '../../lib/numbers';
import { ModalShell } from '../../components/MotionPrimitives';
import { ConfirmModal } from '../../components/ConfirmModal';

const CARD_FINISHES = [
  { name: 'Obsidiana', hex: '#1E2024' },
  { name: 'Zinli', hex: '#3B2878' },
  { name: 'Wally', hex: '#0F5250' },
  { name: 'Banca Roja', hex: '#7F1D2E' },
  { name: 'Banca Azul', hex: '#173A63' },
  { name: 'Oro Matte', hex: '#6E5519' },
];

const CARD_TYPE_LABELS = {
  DEBIT: 'Débito',
  PREPAID: 'Prepagada',
  CREDIT: 'Crédito',
} as const;

export function CardsView() {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [alias, setAlias] = useState('');
  const [accountId, setAccountId] = useState('');
  const [cardType, setCardType] = useState<'DEBIT' | 'PREPAID' | 'CREDIT'>('PREPAID');
  const [brand, setBrand] = useState<'VISA' | 'MASTERCARD' | 'MAESTRO' | 'AMEX' | 'OTHER'>('VISA');
  const [lastFour, setLastFour] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [creditLimit, setCreditLimit] = useState('');
  const [expiryMonthYear, setExpiryMonthYear] = useState('');
  const [color, setColor] = useState(CARD_FINISHES[0].hex);

  const cards = useLiveQuery(() => db.cards.filter((c) => !c.deletedAt).toArray(), [], []);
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

  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!alias.trim() || !/^\d{4}$/.test(lastFour)) return;
    await saveCard({
      alias: alias.trim(),
      accountId: accountId || null,
      cardType,
      brand,
      lastFour,
      currency,
      creditLimit:
        cardType === 'CREDIT' && parseDecimalInput(creditLimit) > 0
          ? parseDecimalInput(creditLimit)
          : null,
      billingDay: null,
      dueDay: null,
      expiryMonthYear: expiryMonthYear.trim() || null,
      color,
      isActive: true,
    });
    setShowModal(false);
    setAlias('');
    setLastFour('');
    setCreditLimit('');
    setExpiryMonthYear('');
    void syncNow();
  }

  function handleDelete(id: string) {
    setDeletingId(id);
  }

  async function confirmDelete() {
    if (!deletingId) return;
    await deleteCard(deletingId);
    setDeletingId(null);
    void syncNow();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#F4F4F5]">Tarjetas</h2>
          <p className="text-xs text-[#A1A6B0] mt-1">
            Controla el gasto mensual y el disponible de tus tarjetas sin guardar datos sensibles
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white px-4 py-2 text-xs font-medium text-[#111214] transition-colors"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Nueva tarjeta
        </button>
      </div>

      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed hairline bg-[#17181B] p-12 text-center space-y-3">
          <CreditCard className="h-7 w-7 mx-auto text-[#6C717C]" strokeWidth={1.5} />
          <p className="text-sm text-[#A1A6B0]">
            Registra tus tarjetas de Zinli, Wally, débito bancario o crédito
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {cards.map((card) => {
            const linkedAccount = card.accountId ? accountMap.get(card.accountId) : undefined;
            const linkedBalance = linkedAccount
              ? calculateAccountBalance(linkedAccount, transactions)
              : null;

            const monthSpent = transactions
              .filter(
                (t) =>
                  t.cardId === card.id &&
                  t.type === 'EXPENSE' &&
                  t.transactionDate >= monthStart
              )
              .reduce((sum, t) => sum + t.amount + (t.feeAmount ?? 0), 0);

            return (
              <div key={card.id} className="space-y-3">
                {/* Momento visual: Tarjeta física con chip EMV y acabado satinado */}
                <div
                  className="rounded-2xl p-5 text-[#F4F4F5] border border-white/10 relative overflow-hidden aspect-[1.586/1] flex flex-col justify-between shadow-lg"
                  style={{
                    background: `linear-gradient(145deg, ${card.color} 0%, #121316 120%)`,
                  }}
                >
                  {/* Brillo sutil superior de material físico */}
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
                  />

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-white/65">{CARD_TYPE_LABELS[card.cardType]}</p>
                      <h3 className="text-sm font-semibold text-white mt-0.5">{card.alias}</h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs tracking-wider text-white/85">
                        {card.brand}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(card.id)}
                        className="rounded-md p-1 text-white/50 hover:text-white transition-colors"
                        aria-label="Eliminar tarjeta"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    </div>
                  </div>

                  {/* Chip EMV + Contactless */}
                  <div className="flex items-center gap-3 my-1">
                    <div className="h-7 w-10 rounded-md border border-amber-200/30 bg-gradient-to-br from-amber-200/40 via-amber-100/20 to-amber-300/30 relative overflow-hidden">
                      <div className="absolute inset-x-0 top-1/2 h-px bg-amber-100/30" />
                      <div className="absolute inset-y-0 left-1/3 w-px bg-amber-100/30" />
                      <div className="absolute inset-y-0 right-1/3 w-px bg-amber-100/30" />
                    </div>
                    <Wifi className="h-4 w-4 rotate-90 text-white/45" strokeWidth={1.5} />
                  </div>

                  <div className="space-y-3">
                    <p className="font-mono text-base tracking-[0.22em] tabular-nums text-white/95">
                      •••• •••• •••• {card.lastFour}
                    </p>
                    <div className="flex items-end justify-between text-xs">
                      <div>
                        <p className="text-[11px] text-white/50">Cuenta</p>
                        <p className="text-white/90">
                          {linkedAccount ? linkedAccount.name : 'Independiente'}
                        </p>
                      </div>
                      {card.expiryMonthYear && (
                        <div className="text-right">
                          <p className="text-[11px] text-white/50">Vence</p>
                          <p className="font-mono tabular-nums text-white/90">
                            {card.expiryMonthYear}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Resumen de consumo debajo */}
                <div className="rounded-xl border hairline bg-[#17181B] px-4 py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="text-[#6C717C]">Gastado este mes</p>
                    <p className="font-mono text-sm tabular-nums text-[#F4F4F5] mt-0.5">
                      {formatCurrency(monthSpent, card.currency)}
                    </p>
                  </div>
                  <div className="text-right">
                    {card.cardType === 'CREDIT' && card.creditLimit ? (
                      <>
                        <p className="text-[#6C717C]">Límite</p>
                        <p className="font-mono text-sm tabular-nums text-[#2DD4BF] mt-0.5">
                          {formatCurrency(card.creditLimit, card.currency)}
                        </p>
                      </>
                    ) : linkedBalance !== null && linkedAccount ? (
                      <>
                        <p className="text-[#6C717C]">Disponible</p>
                        <p className="font-mono text-sm tabular-nums text-[#2DD4BF] mt-0.5">
                          {formatCurrency(linkedBalance, linkedAccount.currency)}
                        </p>
                      </>
                    ) : (
                      <span className="text-[#6C717C]">Sin cuenta</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Registrar tarjeta"
        subtitle="Solo guardamos alias y últimos 4 dígitos"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Alias de la tarjeta</label>
            <input
              required
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              placeholder="Zinli virtual, Wally Visa, BDV débito"
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] outline-none focus:border-[#2DD4BF]/60"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Cuenta asociada</label>
            <select
              value={accountId}
              onChange={(e) => {
                const id = e.target.value;
                setAccountId(id);
                const acc = accounts.find((a) => a.id === id);
                if (acc) setCurrency(acc.currency);
              }}
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
            >
              <option value="">Sin cuenta vinculada</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.currency})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Tipo</label>
              <select
                value={cardType}
                onChange={(e) => setCardType(e.target.value as 'DEBIT' | 'PREPAID' | 'CREDIT')}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                <option value="PREPAID">Prepagada</option>
                <option value="DEBIT">Débito</option>
                <option value="CREDIT">Crédito</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Red</label>
              <select
                value={brand}
                onChange={(e) =>
                  setBrand(
                    e.target.value as 'VISA' | 'MASTERCARD' | 'MAESTRO' | 'AMEX' | 'OTHER'
                  )
                }
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                <option value="VISA">Visa</option>
                <option value="MASTERCARD">Mastercard</option>
                <option value="MAESTRO">Maestro</option>
                <option value="AMEX">Amex</option>
                <option value="OTHER">Otra</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Últimos 4</label>
              <input
                required
                maxLength={4}
                pattern="\d{4}"
                value={lastFour}
                onChange={(e) => setLastFour(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4821"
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
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Vence</label>
              <input
                value={expiryMonthYear}
                onChange={(e) => setExpiryMonthYear(e.target.value)}
                placeholder="08/28"
                maxLength={7}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              />
            </div>
          </div>

          {cardType === 'CREDIT' && (
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Límite de crédito</label>
              <input
                type="text"
                inputMode="decimal"
                value={creditLimit}
                onChange={(e) => setCreditLimit(sanitizeDecimalInput(e.target.value))}
                placeholder="500,00"
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              />
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs text-[#A1A6B0]">Acabado</label>
            <div className="flex gap-2.5">
              {CARD_FINISHES.map((finish) => (
                <button
                  key={finish.hex}
                  type="button"
                  title={finish.name}
                  onClick={() => setColor(finish.hex)}
                  className={`h-7 w-7 rounded-full border-2 transition-colors ${
                    color === finish.hex ? 'border-[#2DD4BF]' : 'border-white/15'
                  }`}
                  style={{ backgroundColor: finish.hex }}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Guardar tarjeta
          </button>
        </form>
      </ModalShell>

      <ConfirmModal
        open={Boolean(deletingId)}
        title="¿Eliminar esta tarjeta?"
        description="La tarjeta dejará de mostrarse en tu panel y el cambio se sincronizará con tus dispositivos."
        confirmLabel="Eliminar tarjeta"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}
