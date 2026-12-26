import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCircle2, Download, Loader2, Upload } from 'lucide-react';
import {
  syncPushPayloadSchema,
  type AccountDTO,
  type CardDTO,
  type CategoryDTO,
  type DebtDTO,
  type DebtPaymentDTO,
  type ExchangeRateDTO,
  type RecurringItemDTO,
  type TransactionDTO,
} from '@app-gasto/shared';
import { db, type SyncEntityType } from '../db/database';
import { syncNow } from '../db/syncEngine';
import { toLocalDateInputValue } from '../lib/dates';
import { ModalShell } from './MotionPrimitives';

interface BackupPayload {
  app: 'kambio' | 'app-gasto';
  version: 1;
  exportedAt: string;
  data: {
    accounts: AccountDTO[];
    cards: CardDTO[];
    categories: CategoryDTO[];
    transactions: TransactionDTO[];
    debts: DebtDTO[];
    debtPayments: DebtPaymentDTO[];
    recurringItems: RecurringItemDTO[];
    exchangeRates: ExchangeRateDTO[];
  };
}

interface BackupModalProps {
  open: boolean;
  onClose: () => void;
}

export function BackupModal({ open, onClose }: BackupModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const counts = useLiveQuery(
    async () => {
      const [accounts, transactions, debts, recurring] = await Promise.all([
        db.accounts.filter((a) => !a.deletedAt && !a.isArchived).count(),
        db.transactions.filter((t) => !t.deletedAt).count(),
        db.debts.filter((d) => !d.deletedAt).count(),
        db.recurringItems.filter((r) => !r.deletedAt && r.isActive).count(),
      ]);
      return { accounts, transactions, debts, recurring };
    },
    [],
    { accounts: 0, transactions: 0, debts: 0, recurring: 0 }
  );

  async function handleExport() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const [
        accounts,
        cards,
        categories,
        transactions,
        debts,
        debtPayments,
        recurringItems,
        exchangeRates,
      ] = await Promise.all([
        db.accounts.filter((x) => !x.deletedAt).toArray(),
        db.cards.filter((x) => !x.deletedAt).toArray(),
        db.categories.filter((x) => !x.deletedAt).toArray(),
        db.transactions.filter((x) => !x.deletedAt).toArray(),
        db.debts.filter((x) => !x.deletedAt).toArray(),
        db.debtPayments.filter((x) => !x.deletedAt).toArray(),
        db.recurringItems.filter((x) => !x.deletedAt).toArray(),
        db.exchangeRates.toArray(),
      ]);

      const payload: BackupPayload = {
        app: 'kambio',
        version: 1,
        exportedAt: new Date().toISOString(),
        data: {
          accounts,
          cards,
          categories,
          transactions,
          debts,
          debtPayments,
          recurringItems,
          exchangeRates,
        },
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kambio-respaldo-${toLocalDateInputValue()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setNotice(
        `Respaldo descargado (${accounts.length} cuentas, ${transactions.length} movimientos, ${debts.length} deudas).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el respaldo.');
    } finally {
      setBusy(false);
    }
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as Partial<BackupPayload>;

      if (
        (parsed.app !== 'kambio' && parsed.app !== 'app-gasto') ||
        !parsed.data ||
        typeof parsed.data !== 'object'
      ) {
        throw new Error('Este archivo no es un respaldo válido de Kambio.');
      }

      const validated = syncPushPayloadSchema.safeParse(parsed.data);
      if (!validated.success) {
        const firstIssue = validated.error.issues[0]?.message ?? 'Datos de respaldo inválidos.';
        throw new Error(`El archivo de respaldo contiene datos inválidos: ${firstIssue}`);
      }

      const d = validated.data;
      const now = new Date().toISOString();
      const outboxItems: { key: string; entityType: SyncEntityType; entityId: string; updatedAt: string }[] = [];

      const queueAll = (entityType: SyncEntityType, rows?: { id: string }[]) => {
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          if (row && typeof row.id === 'string') {
            outboxItems.push({
              key: `${entityType}:${row.id}`,
              entityType,
              entityId: row.id,
              updatedAt: now,
            });
          }
        }
      };

      await db.transaction(
        'rw',
        [
          db.accounts,
          db.cards,
          db.categories,
          db.transactions,
          db.debts,
          db.debtPayments,
          db.recurringItems,
          db.exchangeRates,
          db.syncOutbox,
        ],
        async () => {
          if (Array.isArray(d.categories) && d.categories.length) {
            await db.categories.bulkPut(d.categories);
            queueAll('categories', d.categories);
          }
          if (Array.isArray(d.accounts) && d.accounts.length) {
            await db.accounts.bulkPut(d.accounts);
            queueAll('accounts', d.accounts);
          }
          if (Array.isArray(d.cards) && d.cards.length) {
            await db.cards.bulkPut(d.cards);
            queueAll('cards', d.cards);
          }
          if (Array.isArray(d.transactions) && d.transactions.length) {
            await db.transactions.bulkPut(d.transactions);
            queueAll('transactions', d.transactions);
          }
          if (Array.isArray(d.debts) && d.debts.length) {
            await db.debts.bulkPut(d.debts);
            queueAll('debts', d.debts);
          }
          if (Array.isArray(d.debtPayments) && d.debtPayments.length) {
            await db.debtPayments.bulkPut(d.debtPayments);
            queueAll('debtPayments', d.debtPayments);
          }
          if (Array.isArray(d.recurringItems) && d.recurringItems.length) {
            await db.recurringItems.bulkPut(d.recurringItems);
            queueAll('recurringItems', d.recurringItems);
          }
          if (Array.isArray(d.exchangeRates) && d.exchangeRates.length) {
            await db.exchangeRates.bulkPut(d.exchangeRates);
            queueAll('exchangeRates', d.exchangeRates);
          }
          if (outboxItems.length) {
            await db.syncOutbox.bulkPut(outboxItems);
          }
        }
      );

      void syncNow();
      setNotice(
        `Respaldo restaurado (${d.accounts?.length ?? 0} cuentas, ${d.transactions?.length ?? 0} movimientos, ${d.debts?.length ?? 0} deudas).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el archivo de respaldo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <ModalShell
      open={open}
      onClose={() => {
        setNotice(null);
        setError(null);
        onClose();
      }}
      title="Respaldo de datos"
      subtitle="Exporta o restaura tus finanzas en formato JSON en cualquier momento"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl border hairline bg-[#111214] p-3 text-center">
          <div>
            <p className="font-mono text-base font-medium tabular-nums text-[#F4F4F5]">
              {counts.accounts}
            </p>
            <p className="text-[11px] text-[#6C717C]">Cuentas</p>
          </div>
          <div>
            <p className="font-mono text-base font-medium tabular-nums text-[#F4F4F5]">
              {counts.transactions}
            </p>
            <p className="text-[11px] text-[#6C717C]">Movimientos</p>
          </div>
          <div>
            <p className="font-mono text-base font-medium tabular-nums text-[#F4F4F5]">
              {counts.debts}
            </p>
            <p className="text-[11px] text-[#6C717C]">Deudas</p>
          </div>
          <div>
            <p className="font-mono text-base font-medium tabular-nums text-[#F4F4F5]">
              {counts.recurring}
            </p>
            <p className="text-[11px] text-[#6C717C]">Recurrentes</p>
          </div>
        </div>

        {notice && (
          <div className="rounded-[10px] border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 px-3.5 py-2.5 text-xs text-[#2DD4BF] flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
            <span>{notice}</span>
          </div>
        )}

        {error && (
          <div className="rounded-[10px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white disabled:opacity-60 py-2.5 text-sm font-medium text-[#111214] transition-colors"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.6} />
            ) : (
              <Download className="h-4 w-4" strokeWidth={1.6} />
            )}
            Descargar respaldo (.json)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-[10px] border hairline bg-[#111214] hover:bg-[#1E2024] disabled:opacity-60 py-2.5 text-sm font-medium text-[#F4F4F5] transition-colors"
          >
            <Upload className="h-4 w-4 text-[#2DD4BF]" strokeWidth={1.6} />
            Importar respaldo (.json)
          </button>
        </div>

        <p className="text-[11px] text-[#6C717C] leading-relaxed">
          Guarda el archivo en tu teléfono, PC o Google Drive. Al importar, los registros se combinan
          y se sincronizan automáticamente con tu cuenta en la nube.
        </p>
      </div>
    </ModalShell>
  );
}
