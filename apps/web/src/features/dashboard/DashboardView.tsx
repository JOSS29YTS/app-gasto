import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Landmark,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  calculateAccountBalance,
  calculateDebtSummary,
  convertCurrency,
  formatCurrency,
} from '@app-gasto/shared';
import { db } from '../../db/database';
import { toLocalDateInputValue } from '../../lib/dates';
import { useAppStore } from '../../store/useAppStore';

type ChartRange = '7D' | 'MONTH' | 'YEAR';

export function DashboardView() {
  const usdToVesRate = useAppStore((s) => s.usdToVesRate);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const [chartRange, setChartRange] = useState<ChartRange>('7D');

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
  const debts = useLiveQuery(() => db.debts.filter((d) => !d.deletedAt).toArray(), [], []);
  const debtPayments = useLiveQuery(
    () => db.debtPayments.filter((p) => !p.deletedAt).toArray(),
    [],
    []
  );

  // Saldos consolidados
  const accountBalances = accounts.map((acc) => {
    const balance = calculateAccountBalance(acc, transactions);
    const inUsd = convertCurrency(balance, acc.currency, 'USD', usdToVesRate);
    return { ...acc, balance, inUsd };
  });

  const totalUsd = accountBalances.reduce((sum, a) => sum + a.inUsd, 0);
  const totalVes = convertCurrency(totalUsd, 'USD', 'VES', usdToVesRate);
  const topFundedAccounts = [...accountBalances]
    .filter((a) => a.balance > 0)
    .sort((a, b) => b.inUsd - a.inUsd);

  // Mes actual
  const now = new Date();
  const monthLabel = now.toLocaleDateString('es-VE', { month: 'long', year: 'numeric' });
  const capitalizedMonth = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const monthTx = transactions.filter((t) => t.transactionDate >= monthStart);

  const monthIncomeUsd = monthTx
    .filter((t) => t.type === 'INCOME')
    .reduce(
      (sum, t) =>
        sum + convertCurrency(t.amount, t.currency, 'USD', t.exchangeRate ?? usdToVesRate),
      0
    );

  const monthExpenseUsd = monthTx
    .filter((t) => t.type === 'EXPENSE')
    .reduce(
      (sum, t) =>
        sum +
        convertCurrency(
          t.amount + (t.feeAmount ?? 0),
          t.currency,
          'USD',
          t.exchangeRate ?? usdToVesRate
        ),
      0
    );

  const monthNetUsd = monthIncomeUsd - monthExpenseUsd;

  // Deudas pendientes
  let totalIOweUsd = 0;
  let totalOwedToMeUsd = 0;
  for (const debt of debts) {
    const { remaining } = calculateDebtSummary(debt, debtPayments);
    if (remaining <= 0) continue;
    const remUsd = convertCurrency(remaining, debt.currency, 'USD', usdToVesRate);
    if (debt.direction === 'I_OWE') totalIOweUsd += remUsd;
    else totalOwedToMeUsd += remUsd;
  }

  // Gráfico principal: últimos 7 días / mes actual (por semanas) / año actual (por meses)
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const chartData = (() => {
    if (chartRange === '7D') {
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(currentYear, currentMonth, now.getDate() - (6 - i));
        const key = toLocalDateInputValue(d);
        const label = d.toLocaleDateString('es-VE', { weekday: 'short', day: 'numeric' });
        let gastos = 0;
        let ingresos = 0;
        for (const tx of transactions) {
          if (toLocalDateInputValue(tx.transactionDate) !== key) continue;
          const valUsd = convertCurrency(
            tx.amount,
            tx.currency,
            'USD',
            tx.exchangeRate ?? usdToVesRate
          );
          if (tx.type === 'EXPENSE') gastos += valUsd;
          if (tx.type === 'INCOME') ingresos += valUsd;
        }
        return {
          label,
          gastos: Number(gastos.toFixed(2)),
          ingresos: Number(ingresos.toFixed(2)),
        };
      });
    }

    if (chartRange === 'MONTH') {
      const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
      const buckets: { label: string; startDay: number; endDay: number }[] = [
        { label: '1–7', startDay: 1, endDay: 7 },
        { label: '8–14', startDay: 8, endDay: 14 },
        { label: '15–21', startDay: 15, endDay: 21 },
        { label: '22–28', startDay: 22, endDay: 28 },
      ];
      if (daysInMonth > 28) {
        buckets.push({ label: `29–${daysInMonth}`, startDay: 29, endDay: daysInMonth });
      }
      return buckets.map((b) => {
        let gastos = 0;
        let ingresos = 0;
        for (const tx of transactions) {
          const td = new Date(tx.transactionDate);
          if (td.getFullYear() !== currentYear || td.getMonth() !== currentMonth) continue;
          const dayNum = td.getDate();
          if (dayNum < b.startDay || dayNum > b.endDay) continue;
          const valUsd = convertCurrency(
            tx.amount,
            tx.currency,
            'USD',
            tx.exchangeRate ?? usdToVesRate
          );
          if (tx.type === 'EXPENSE') gastos += valUsd;
          if (tx.type === 'INCOME') ingresos += valUsd;
        }
        return {
          label: b.label,
          gastos: Number(gastos.toFixed(2)),
          ingresos: Number(ingresos.toFixed(2)),
        };
      });
    }

    // YEAR: 12 meses del año actual
    const monthNames = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return monthNames.map((mLabel, mIdx) => {
      let gastos = 0;
      let ingresos = 0;
      for (const tx of transactions) {
        const td = new Date(tx.transactionDate);
        if (td.getFullYear() !== currentYear || td.getMonth() !== mIdx) continue;
        const valUsd = convertCurrency(
          tx.amount,
          tx.currency,
          'USD',
          tx.exchangeRate ?? usdToVesRate
        );
        if (tx.type === 'EXPENSE') gastos += valUsd;
        if (tx.type === 'INCOME') ingresos += valUsd;
      }
      return {
        label: mLabel,
        gastos: Number(gastos.toFixed(2)),
        ingresos: Number(ingresos.toFixed(2)),
      };
    });
  })();

  const chartTitle =
    chartRange === '7D'
      ? 'Actividad de los últimos 7 días'
      : chartRange === 'MONTH'
        ? `Actividad de ${capitalizedMonth}`
        : `Actividad del año ${currentYear}`;
  const chartSubtitle =
    chartRange === '7D'
      ? 'Comparativa diaria en USD'
      : chartRange === 'MONTH'
        ? 'Comparativa por semana en USD'
        : 'Comparativa mensual en USD';

  // Ranking categorías del mes
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const expenseByCat = new Map<string, { name: string; value: number; color: string }>();
  for (const tx of monthTx) {
    if (tx.type !== 'EXPENSE') continue;
    const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
    const key = cat?.id ?? 'uncategorized';
    const current = expenseByCat.get(key) ?? {
      name: cat?.name ?? 'Sin categoría',
      value: 0,
      color: cat?.color ?? '#6C717C',
    };
    current.value += convertCurrency(tx.amount, tx.currency, 'USD', tx.exchangeRate ?? usdToVesRate);
    expenseByCat.set(key, current);
  }
  const rankedCategories = Array.from(expenseByCat.values())
    .map((d) => ({
      ...d,
      value: Number(d.value.toFixed(2)),
      share: monthExpenseUsd > 0 ? Math.round((d.value / monthExpenseUsd) * 100) : 0,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 4);

  const recentTx = [...transactions]
    .sort(
      (a, b) =>
        b.transactionDate.localeCompare(a.transactionDate) ||
        b.createdAt.localeCompare(a.createdAt)
    )
    .slice(0, 4);

  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  return (
    <div className="flex flex-col gap-3.5 lg:h-full">
      {/* Cabecera compacta en una sola línea */}
      <div className="shrink-0 flex items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[#F4F4F5]">
            Resumen financiero
          </h2>
          <span className="text-xs text-[#6C717C]">{capitalizedMonth}</span>
        </div>
        <span
          className={`hidden sm:inline font-mono text-xs tabular-nums ${
            monthNetUsd >= 0 ? 'text-[#2DD4BF]' : 'text-rose-400'
          }`}
        >
          {monthNetUsd >= 0 ? '+' : ''}
          {formatCurrency(monthNetUsd, 'USD')} balance neto del mes
        </span>
      </div>

      {/* Fila 1: Todo el KPI strip en UNA sola fila en PC (Balance + 4 métricas) */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-12 gap-3">
        <div className="col-span-2 lg:col-span-4 rounded-2xl border hairline bg-[#17181B] px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#A1A6B0]">Balance disponible</p>
            <p className="mt-1 font-mono text-2xl sm:text-3xl font-medium tracking-tight tabular-nums text-[#F4F4F5]">
              {formatCurrency(totalUsd, 'USD')}
            </p>
            <p className="font-mono text-xs tabular-nums text-[#6C717C] mt-0.5">
              {formatCurrency(totalVes, 'VES')}
            </p>
          </div>
          <div className="text-right">
            <span className="inline-block rounded-lg bg-[#1E2024] border hairline px-2.5 py-1 font-mono text-[11px] tabular-nums text-[#A1A6B0]">
              {accounts.length} {accounts.length === 1 ? 'cuenta' : 'cuentas'}
            </span>
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl border hairline bg-[#17181B] px-4 py-4 flex flex-col justify-between">
          <p className="text-xs text-[#A1A6B0]">Ingresos del mes</p>
          <p className="mt-2 font-mono text-lg sm:text-xl font-medium tabular-nums text-[#F4F4F5]">
            {formatCurrency(monthIncomeUsd, 'USD')}
          </p>
          <p className="mt-1 text-[11px] text-[#2DD4BF]">Entradas</p>
        </div>

        <div className="lg:col-span-2 rounded-2xl border hairline bg-[#17181B] px-4 py-4 flex flex-col justify-between">
          <p className="text-xs text-[#A1A6B0]">Gastos del mes</p>
          <p className="mt-2 font-mono text-lg sm:text-xl font-medium tabular-nums text-[#F4F4F5]">
            {formatCurrency(monthExpenseUsd, 'USD')}
          </p>
          <p className="mt-1 text-[11px] text-rose-400">Salidas</p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('debts')}
          className="text-left lg:col-span-2 rounded-2xl border hairline bg-[#17181B] hover:bg-[#1E2024] px-4 py-4 flex flex-col justify-between transition-colors"
        >
          <p className="text-xs text-[#A1A6B0]">Por pagar</p>
          <p className="mt-2 font-mono text-lg sm:text-xl font-medium tabular-nums text-[#F4F4F5]">
            {formatCurrency(totalIOweUsd, 'USD')}
          </p>
          <p className="mt-1 text-[11px] text-amber-400/90">Deudas</p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('debts')}
          className="text-left lg:col-span-2 rounded-2xl border hairline bg-[#17181B] hover:bg-[#1E2024] px-4 py-4 flex flex-col justify-between transition-colors"
        >
          <p className="text-xs text-[#A1A6B0]">Por cobrar</p>
          <p className="mt-2 font-mono text-lg sm:text-xl font-medium tabular-nums text-[#F4F4F5]">
            {formatCurrency(totalOwedToMeUsd, 'USD')}
          </p>
          <p className="mt-1 text-[11px] text-[#A1A6B0]">Préstamos</p>
        </button>
      </div>

      {/* Fila 2: Cockpit principal que llena exactamente el alto disponible en PC */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 lg:grid-rows-2 gap-3">
        {/* Gráfico principal (7 cols) */}
        <div className="lg:col-span-7 rounded-2xl border hairline bg-[#17181B] p-4 sm:p-5 flex flex-col min-h-0">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-medium text-[#F4F4F5]">{chartTitle}</h3>
              <p className="text-[11px] text-[#6C717C]">{chartSubtitle}</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="inline-flex rounded-lg border hairline bg-[#111214] p-0.5 text-[11px] font-medium">
                {(
                  [
                    ['7D', '7 días'],
                    ['MONTH', 'Mes'],
                    ['YEAR', 'Año'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setChartRange(key)}
                    className={`rounded-md px-2.5 py-1 transition-colors ${
                      chartRange === key
                        ? 'bg-[#24262B] text-[#F4F4F5]'
                        : 'text-[#6C717C] hover:text-[#A1A6B0]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="hidden sm:flex items-center gap-3 text-[11px] text-[#A1A6B0]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#2DD4BF]" />
                  Ingresos
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#3F434D]" />
                  Gastos
                </span>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-[160px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barGap={4}>
                <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={12}
                  tick={{ fill: '#6C717C', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={42}
                  tickFormatter={(v: number) => `$${v}`}
                  tick={{ fill: '#6C717C', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                  formatter={(value: number, name: string) => [
                    formatCurrency(value, 'USD'),
                    name === 'ingresos' ? 'Ingresos' : 'Gastos',
                  ]}
                  contentStyle={{
                    backgroundColor: '#1E2024',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Bar dataKey="ingresos" fill="#2DD4BF" radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Bar dataKey="gastos" fill="#3F434D" radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Categorías del mes (5 cols) */}
        <div className="lg:col-span-5 rounded-2xl border hairline bg-[#17181B] p-4 sm:p-5 flex flex-col min-h-0">
          <div className="mb-3">
            <h3 className="text-sm font-medium text-[#F4F4F5]">Gastos por categoría</h3>
            <p className="text-[11px] text-[#6C717C]">Distribución del mes actual</p>
          </div>

          {rankedCategories.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#6C717C] text-center py-6">
              Registra gastos este mes para ver el desglose por categoría
            </div>
          ) : (
            <div className="space-y-3 my-auto">
              {rankedCategories.map((cat) => (
                <div key={cat.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[#F4F4F5] truncate">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#A1A6B0] shrink-0 pl-2">
                      {formatCurrency(cat.value, 'USD')}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#24262B] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${cat.share}%`, backgroundColor: cat.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Cuentas y billeteras (5 cols) */}
        <div className="lg:col-span-5 rounded-2xl border hairline bg-[#17181B] p-4 sm:p-5 flex flex-col min-h-0">
          <div className="shrink-0 flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-[#F4F4F5]">Cuentas y billeteras</h3>
            <button
              type="button"
              onClick={() => setActiveTab('accounts')}
              className="text-xs text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
            >
              Ver todas
            </button>
          </div>

          {accountBalances.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2.5 rounded-xl border border-dashed hairline px-4 py-4 text-center">
              <Landmark className="h-5 w-5 text-[#6C717C]" strokeWidth={1.5} />
              <p className="text-xs text-[#A1A6B0]">
                Agrega Binance, Zinli, Wally o tus bancos
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('accounts')}
                className="rounded-lg bg-[#24262B] hover:bg-[#2C2F36] px-3.5 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors"
              >
                Agregar cuenta
              </button>
            </div>
          ) : topFundedAccounts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed hairline px-4 py-4 text-center">
              <p className="text-xs text-[#A1A6B0]">Todas tus cuentas están en $ 0,00</p>
              <button
                type="button"
                onClick={() => setActiveTab('accounts')}
                className="text-xs text-[#2DD4BF] hover:text-[#5EEAD4] transition-colors"
              >
                Ver cuentas
              </button>
            </div>
          ) : (
            <div className="flex-1 min-h-0 divide-y divide-white/[0.06] overflow-y-auto pr-1">
              {topFundedAccounts.slice(0, 5).map((acc) => (
                <div
                  key={acc.id}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: acc.color }}
                    />
                    <span className="text-xs sm:text-sm text-[#F4F4F5] truncate">{acc.name}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="block font-mono text-xs sm:text-sm tabular-nums text-[#F4F4F5]">
                      {formatCurrency(acc.balance, acc.currency)}
                    </span>
                    {acc.currency === 'VES' && (
                      <span className="block font-mono text-[10px] tabular-nums text-[#6C717C]">
                        {formatCurrency(acc.inUsd, 'USD')}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Últimos movimientos (7 cols) */}
        <div className="lg:col-span-7 rounded-2xl border hairline bg-[#17181B] p-4 sm:p-5 flex flex-col min-h-0">
          <div className="shrink-0 flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-[#F4F4F5]">Últimos movimientos</h3>
            <button
              type="button"
              onClick={() => setActiveTab('transactions')}
              className="text-xs text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
            >
              Ver historial
            </button>
          </div>

          {recentTx.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-4 text-xs text-[#6C717C]">
              Aún no hay movimientos registrados — presiona N o + Nuevo en el dock
            </div>
          ) : (
            <div className="flex-1 min-h-0 divide-y divide-white/[0.06] overflow-y-auto pr-1">
              {recentTx.map((tx) => {
                const acc = accountMap.get(tx.accountId);
                const isIncome = tx.type === 'INCOME';
                const isTransfer = tx.type === 'TRANSFER';
                return (
                  <div
                    key={tx.id}
                    className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="h-7 w-7 rounded-lg bg-[#1E2024] border hairline flex items-center justify-center shrink-0 text-[#A1A6B0]">
                        {isIncome ? (
                          <ArrowDownLeft className="h-3.5 w-3.5 text-[#2DD4BF]" strokeWidth={1.5} />
                        ) : isTransfer ? (
                          <ArrowLeftRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm text-[#F4F4F5] truncate">
                          {tx.description}
                        </p>
                        <p className="text-[11px] text-[#6C717C] truncate">
                          {acc?.name ?? 'Cuenta'} •{' '}
                          {new Date(tx.transactionDate).toLocaleDateString('es-VE')}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-xs sm:text-sm tabular-nums shrink-0 pl-2 ${
                        isIncome ? 'text-[#2DD4BF]' : 'text-[#F4F4F5]'
                      }`}
                    >
                      {isIncome ? '+' : isTransfer ? '' : '-'}
                      {formatCurrency(tx.amount, tx.currency)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
