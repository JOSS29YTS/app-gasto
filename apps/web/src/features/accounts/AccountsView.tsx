import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Trash2 } from 'lucide-react';
import {
  CURRENCY_LIST,
  INSTITUTION_PRESETS,
  calculateAccountBalance,
  convertCurrency,
  formatCurrency,
  type AccountType,
  type CurrencyCode,
  type InstitutionPreset,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import { deleteAccount, saveAccount } from '../../db/repository';
import { syncNow } from '../../db/syncEngine';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from '../../components/MotionPrimitives';

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  BANK: 'Banco',
  WALLET: 'Billetera',
  CRYPTO: 'Crypto',
  CASH: 'Efectivo',
  OTHER: 'Otro',
};

export function AccountsView() {
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);
  const [showModal, setShowModal] = useState(false);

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

  function applyPreset(preset: InstitutionPreset) {
    setName(preset.name);
    setInstitution(preset.institution);
    setAccountType(preset.accountType);
    setCurrency(preset.defaultCurrency);
    setColor(preset.color);
    setShowModal(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await saveAccount({
      name: name.trim(),
      institution: institution.trim() || name.trim(),
      accountType,
      currency,
      initialBalance: Number(initialBalance) || 0,
      color,
      icon: 'wallet',
      isArchived: false,
    });
    setShowModal(false);
    setName('');
    setInstitution('');
    setInitialBalance('0');
    void syncNow();
  }

  async function handleDelete(id: string) {
    if (!confirm('¿Eliminar esta cuenta?')) return;
    await deleteAccount(id);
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
          onClick={() => setShowModal(true)}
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

      {/* Lista de cuentas */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {accounts.map((acc) => {
          const balance = calculateAccountBalance(acc, transactions);
          const inUsd = convertCurrency(balance, acc.currency, 'USD', usdToVesRate);
          const inVes = convertCurrency(balance, acc.currency, 'VES', usdToVesRate);
          const spent = transactions
            .filter((t) => t.accountId === acc.id && t.type === 'EXPENSE')
            .reduce((sum, t) => sum + t.amount + (t.feeAmount ?? 0), 0);

          return (
            <div
              key={acc.id}
              className="rounded-2xl border hairline bg-[#17181B] p-5 space-y-5 flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="h-3 w-3 rounded-full shrink-0"
                    style={{ backgroundColor: acc.color }}
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium text-[#F4F4F5] truncate">{acc.name}</h3>
                    <p className="text-xs text-[#6C717C] truncate">
                      {ACCOUNT_TYPE_LABELS[acc.accountType]} • {acc.currency}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(acc.id)}
                  className="rounded-lg p-1.5 text-[#6C717C] hover:bg-[#24262B] hover:text-rose-400 transition-colors"
                  aria-label="Eliminar cuenta"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>

              <div>
                <p className="text-xs text-[#A1A6B0]">Saldo disponible</p>
                <p className="mt-1 font-mono text-2xl font-medium tabular-nums text-[#F4F4F5]">
                  {formatCurrency(balance, acc.currency)}
                </p>
                <p className="font-mono text-xs tabular-nums text-[#6C717C] mt-0.5">
                  {acc.currency === 'VES'
                    ? formatCurrency(inUsd, 'USD')
                    : formatCurrency(inVes, 'VES')}
                </p>
              </div>

              <div className="pt-3 border-t hairline flex items-center justify-between text-xs">
                <span className="text-[#6C717C]">Total gastado</span>
                <span className="font-mono tabular-nums text-[#A1A6B0]">
                  {formatCurrency(spent, acc.currency)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <ModalShell
        open={showModal}
        onClose={() => setShowModal(false)}
        title="Registrar cuenta"
        subtitle="Añade un banco, billetera digital o efectivo"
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
                type="number"
                step="0.01"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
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
    </div>
  );
}
