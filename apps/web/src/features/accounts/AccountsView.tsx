import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowUpRight,
  Banknote,
  CircleDollarSign,
  Coins,
  Landmark,
  Pencil,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CURRENCY_LIST,
  INSTITUTION_PRESETS,
  calculateAccountBalance,
  convertCurrency,
  formatCurrency,
  type AccountDTO,
  type AccountType,
  type CurrencyCode,
  type InstitutionPreset,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import { deleteAccount, saveAccount } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { parseDecimalInput, sanitizeDecimalInput } from '../../lib/numbers';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from '../../components/MotionPrimitives';
import { ConfirmModal } from '../../components/ConfirmModal';

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  BANK: 'Banco',
  WALLET: 'Billetera',
  CRYPTO: 'Crypto',
  CASH: 'Efectivo',
  OTHER: 'Otro',
};

const ACCOUNT_GROUPS: { type: AccountType; label: string }[] = [
  { type: 'WALLET', label: 'Billeteras' },
  { type: 'BANK', label: 'Bancos' },
  { type: 'CRYPTO', label: 'Crypto / USDT' },
  { type: 'CASH', label: 'Efectivo' },
  { type: 'OTHER', label: 'Otras' },
];

function AccountTypeIcon({
  type,
  className = 'h-4 w-4',
}: {
  type: AccountType;
  className?: string;
}) {
  switch (type) {
    case 'BANK':
      return <Landmark className={className} strokeWidth={1.6} />;
    case 'WALLET':
      return <Wallet className={className} strokeWidth={1.6} />;
    case 'CRYPTO':
      return <Coins className={className} strokeWidth={1.6} />;
    case 'CASH':
      return <Banknote className={className} strokeWidth={1.6} />;
    default:
      return <CircleDollarSign className={className} strokeWidth={1.6} />;
  }
}

export function AccountsView() {
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);
  const openAccountTransactions = useAppStore((s) => s.openAccountTransactions);
  const [showModal, setShowModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountDTO | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [activeGroup, setActiveGroup] = useState<'ALL' | AccountType>('ALL');

  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('BANK');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [initialBalance, setInitialBalance] = useState('0');
  const [color, setColor] = useState('#2DD4BF');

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

  function openCreateModal() {
    setEditingAccount(null);
    setName('');
    setInstitution('');
    setAccountType('BANK');
    setCurrency('USD');
    setInitialBalance('0');
    setColor('#2DD4BF');
    setShowModal(true);
  }

  function openEditModal(acc: AccountDTO) {
    setEditingAccount(acc);
    setName(acc.name);
    setInstitution(acc.institution);
    setAccountType(acc.accountType);
    setCurrency(acc.currency);
    setInitialBalance(String(acc.initialBalance));
    setColor(acc.color);
    setShowModal(true);
  }

  function applyPreset(preset: InstitutionPreset) {
    setEditingAccount(null);
    setName(preset.name);
    setInstitution(preset.institution);
    setAccountType(preset.accountType);
    setCurrency(preset.defaultCurrency);
    setInitialBalance('0');
    setColor(preset.color);
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await saveAccount({
      id: editingAccount?.id,
      name: name.trim(),
      institution: institution.trim() || name.trim(),
      accountType,
      currency,
      initialBalance: parseDecimalInput(initialBalance) || 0,
      color,
      icon: editingAccount?.icon ?? 'wallet',
      isArchived: false,
    });
    setShowModal(false);
    setEditingAccount(null);
    setName('');
    setInstitution('');
    setInitialBalance('0');
    void syncNow();
  }

  function handleDelete(id: string) {
    setDeletingId(id);
  }

  async function confirmDelete() {
    if (!deletingId) return;
    await deleteAccount(deletingId);
    setDeletingId(null);
    void syncNow();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#F4F4F5]">
            Cuentas y billeteras
          </h2>
          <p className="text-xs text-[#A1A6B0] mt-1">
            Bancos nacionales, Binance, Zinli, Wally, PayPal y efectivo
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white px-4 py-2 text-xs font-medium text-[#111214] transition-colors"
        >
          <Plus className="h-4 w-4" strokeWidth={1.5} />
          Nueva cuenta
        </button>
      </div>

      {/* Plantillas rápidas */}
      <div className="rounded-2xl border hairline bg-[#17181B] p-4 space-y-3">
        <p className="text-xs text-[#6C717C]">Agregar plataforma frecuente</p>
        <div className="flex flex-wrap gap-2">
          {INSTITUTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className="inline-flex items-center gap-2 rounded-[10px] border hairline bg-[#1E2024] hover:bg-[#24262B] px-3 py-1.5 text-xs text-[#F4F4F5] transition-colors"
            >
              <span
                className="h-2 w-2 rounded-full shrink-0"
                style={{ backgroundColor: preset.color }}
              />
              {preset.name}
              <span className="font-mono text-[11px] text-[#6C717C]">
                {preset.defaultCurrency}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Filtros y lista de cuentas agrupadas */}
      {(() => {
        const now = new Date();
        const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

        const enriched = accounts.map((acc) => {
          const balance = calculateAccountBalance(acc, transactions);
          const inUsd = convertCurrency(balance, acc.currency, 'USD', usdToVesRate);
          const inVes = convertCurrency(balance, acc.currency, 'VES', usdToVesRate);
          const spentThisMonth = transactions
            .filter(
              (t) =>
                t.accountId === acc.id && t.type === 'EXPENSE' && t.transactionDate >= monthStart
            )
            .reduce((sum, t) => sum + t.amount + (t.feeAmount ?? 0), 0);
          return { acc, balance, inUsd, inVes, spentThisMonth };
        });

        const groupedSections = ACCOUNT_GROUPS.map((group) => {
          const items = enriched
            .filter((item) => item.acc.accountType === group.type)
            .sort((a, b) => b.inUsd - a.inUsd || a.acc.name.localeCompare(b.acc.name));
          const totalUsd = items.reduce((sum, item) => sum + item.inUsd, 0);
          return { ...group, items, totalUsd };
        }).filter((g) => g.items.length > 0);

        const visibleSections =
          activeGroup === 'ALL'
            ? groupedSections
            : groupedSections.filter((g) => g.type === activeGroup);

        if (enriched.length === 0) {
          return (
            <div className="rounded-2xl border border-dashed hairline bg-[#17181B] p-12 text-center space-y-2">
              <Wallet className="h-7 w-7 mx-auto text-[#6C717C]" strokeWidth={1.5} />
              <p className="text-sm text-[#A1A6B0]">Aún no tienes cuentas registradas</p>
              <p className="text-xs text-[#6C717C]">
                Usa una plataforma frecuente arriba o pulsa «Nueva cuenta»
              </p>
            </div>
          );
        }

        return (
          <div className="space-y-6">
            {groupedSections.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveGroup('ALL')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                    activeGroup === 'ALL'
                      ? 'bg-[#24262B] text-[#F4F4F5] hairline'
                      : 'border-transparent text-[#6C717C] hover:text-[#A1A6B0]'
                  }`}
                >
                  Todas ({enriched.length})
                </button>
                {groupedSections.map((group) => (
                  <button
                    key={group.type}
                    type="button"
                    onClick={() => setActiveGroup(group.type)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors border ${
                      activeGroup === group.type
                        ? 'bg-[#24262B] text-[#F4F4F5] hairline'
                        : 'border-transparent text-[#6C717C] hover:text-[#A1A6B0]'
                    }`}
                  >
                    <AccountTypeIcon type={group.type} className="h-3.5 w-3.5" />
                    {group.label} ({group.items.length})
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-7">
              {visibleSections.map((section) => (
                <section key={section.type} className="space-y-3">
                  <div className="flex items-center justify-between gap-3 px-0.5">
                    <div className="flex items-center gap-2">
                      <AccountTypeIcon
                        type={section.type}
                        className="h-4 w-4 text-[#A1A6B0]"
                      />
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[#A1A6B0]">
                        {section.label}
                      </h3>
                      <span className="rounded-md bg-[#1E2024] border hairline px-1.5 py-0.5 font-mono text-[10px] text-[#6C717C]">
                        {section.items.length}
                      </span>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#6C717C]">
                      Subtotal:{' '}
                      <span className="text-[#A1A6B0]">
                        {formatCurrency(section.totalUsd, 'USD')}
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {section.items.map(({ acc, balance, inUsd, inVes, spentThisMonth }) => {
                      const hasBalance = balance > 0;
                      return (
                        <div
                          key={acc.id}
                          className="relative overflow-hidden rounded-2xl border hairline bg-[#17181B] p-5 space-y-5 flex flex-col justify-between transition-colors hover:border-white/15"
                        >
                          {/* Acento superior y brillo ambiental muy sutil */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                            style={{
                              backgroundColor: acc.color,
                              opacity: hasBalance ? 0.8 : 0.35,
                            }}
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0"
                            style={{
                              background: `radial-gradient(200px circle at 0% 0%, ${acc.color}12, transparent 62%)`,
                            }}
                          />

                          <div className="relative flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: `${acc.color}1A`,
                                  border: `1px solid ${acc.color}38`,
                                  color: acc.color,
                                }}
                              >
                                <AccountTypeIcon type={acc.accountType} className="h-4 w-4" />
                              </div>
                              <div className="min-w-0">
                                <h4 className="text-sm font-medium text-[#F4F4F5] truncate">
                                  {acc.name}
                                </h4>
                                <div className="mt-0.5 flex items-center gap-1.5">
                                  <span className="text-xs text-[#6C717C] truncate">
                                    {ACCOUNT_TYPE_LABELS[acc.accountType]}
                                  </span>
                                  <span className="inline-flex items-center rounded-md border hairline bg-[#111214]/80 px-1.5 py-0.5 font-mono text-[10px] leading-none text-[#A1A6B0]">
                                    {acc.currency}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditModal(acc)}
                                className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-[#F4F4F5] transition-colors"
                                aria-label="Editar cuenta"
                              >
                                <Pencil className="h-4 w-4" strokeWidth={1.5} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(acc.id)}
                                className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-rose-400 transition-colors"
                                aria-label="Eliminar cuenta"
                              >
                                <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                              </button>
                            </div>
                          </div>

                          <div className="relative">
                            <p className="text-xs text-[#A1A6B0]">Saldo disponible</p>
                            <p
                              className={`mt-1 font-mono text-2xl font-medium tabular-nums ${
                                balance < 0
                                  ? 'text-rose-400'
                                  : hasBalance
                                    ? 'text-[#F4F4F5]'
                                    : 'text-[#7A7F8A]'
                              }`}
                            >
                              {formatCurrency(balance, acc.currency)}
                            </p>
                            <p className="font-mono text-xs tabular-nums text-[#6C717C] mt-0.5">
                              {acc.currency === 'VES'
                                ? formatCurrency(inUsd, 'USD')
                                : formatCurrency(inVes, 'VES')}
                            </p>
                          </div>

                          <div className="relative pt-3 border-t hairline flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[#6C717C]">Gastado este mes</span>
                              <span className="font-mono tabular-nums text-[#A1A6B0]">
                                {formatCurrency(spentThisMonth, acc.currency)}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => openAccountTransactions(acc.id)}
                              className="inline-flex items-center gap-0.5 text-[11px] text-[#6C717C] hover:text-[#2DD4BF] transition-colors shrink-0"
                            >
                              Movimientos
                              <ArrowUpRight className="h-3 w-3" strokeWidth={1.75} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        );
      })()}

      <ModalShell
        open={showModal}
        onClose={() => {
          setShowModal(false);
          setEditingAccount(null);
        }}
        title={editingAccount ? `Editar — ${editingAccount.name}` : 'Registrar cuenta'}
        subtitle={
          editingAccount
            ? 'Actualiza el nombre, tipo, moneda, saldo inicial o color'
            : 'Añade un banco, billetera digital o efectivo'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#A1A6B0]">Nombre de la cuenta</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Zinli principal, BDV ahorro, Binance"
              className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] outline-none focus:border-[#2DD4BF]/60"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Tipo</label>
              <select
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType)}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 text-sm text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              >
                <option value="BANK">Banco</option>
                <option value="WALLET">Billetera</option>
                <option value="CRYPTO">Crypto</option>
                <option value="CASH">Efectivo</option>
                <option value="OTHER">Otro</option>
              </select>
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
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Saldo inicial</label>
              <input
                type="text"
                inputMode="decimal"
                value={initialBalance}
                onChange={(e) => setInitialBalance(sanitizeDecimalInput(e.target.value, true))}
                className="w-full rounded-[10px] border hairline bg-[#111214] px-3 py-2 font-mono text-sm tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A6B0]">Identificador de color</label>
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-[38px] w-full rounded-[10px] border hairline bg-[#111214] p-1"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            Guardar cuenta
          </button>
        </form>
      </ModalShell>

      <ConfirmModal
        open={Boolean(deletingId)}
        title="¿Eliminar esta cuenta?"
        description="Se eliminará de tus cuentas activas y este cambio se sincronizará en tus dispositivos."
        confirmLabel="Eliminar cuenta"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
}
