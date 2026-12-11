import { CURRENCIES, type CurrencyCode } from './constants.js';
import type { AccountDTO, DebtDTO, DebtPaymentDTO, TransactionDTO } from './schemas.js';

export function roundMoney(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function formatCurrency(amount: number, currency: CurrencyCode): string {
  const info = CURRENCIES[currency];
  const formatted = new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
  }).format(roundMoney(amount, info.decimals));

  if (currency === 'USDT') {
    return `${formatted} USDT`;
  }
  return `${info.symbol} ${formatted}`;
}

export function calculateAccountBalance(
  account: Pick<AccountDTO, 'id' | 'initialBalance'>,
  transactions: TransactionDTO[]
): number {
  let balance = account.initialBalance;

  for (const tx of transactions) {
    if (tx.deletedAt) continue;

    if (tx.accountId === account.id) {
      if (tx.type === 'INCOME') {
        balance += tx.amount;
      } else if (tx.type === 'EXPENSE') {
        balance -= tx.amount + (tx.feeAmount ?? 0);
      } else if (tx.type === 'TRANSFER') {
        balance -= tx.amount + (tx.feeAmount ?? 0);
      }
    }

    if (tx.type === 'TRANSFER' && tx.destinationAccountId === account.id) {
      balance += tx.destinationAmount ?? tx.amount;
    }
  }

  return roundMoney(balance);
}

export function calculateDebtSummary(
  debt: Pick<DebtDTO, 'id' | 'totalAmount'>,
  payments: DebtPaymentDTO[]
): { paid: number; remaining: number; progress: number } {
  const paid = payments
    .filter((p) => p.debtId === debt.id && !p.deletedAt)
    .reduce((acc, p) => acc + p.amount, 0);

  const roundedPaid = roundMoney(paid);
  const remaining = roundMoney(Math.max(0, debt.totalAmount - roundedPaid));
  const progress =
    debt.totalAmount > 0 ? Math.min(100, Math.round((roundedPaid / debt.totalAmount) * 100)) : 100;

  return { paid: roundedPaid, remaining, progress };
}

/**
 * Convierte cualquier moneda soportada a USD o VES usando la tasa USD->VES
 * (USDT se trata 1:1 con USD por defecto, EUR = 1.08 USD por defecto si no se pasa tasa).
 */
export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  usdToVesRate: number,
  eurToUsdRate = 1.08
): number {
  if (from === to) return roundMoney(amount);
  const safeRate = usdToVesRate > 0 ? usdToVesRate : 1;

  // Paso 1: llevar a USD
  let inUsd = amount;
  if (from === 'VES') {
    inUsd = amount / safeRate;
  } else if (from === 'EUR') {
    inUsd = amount * eurToUsdRate;
  } else if (from === 'USDT' || from === 'USD') {
    inUsd = amount;
  }

  // Paso 2: llevar de USD a destino
  if (to === 'USD' || to === 'USDT') {
    return roundMoney(inUsd);
  }
  if (to === 'VES') {
    return roundMoney(inUsd * safeRate);
  }
  if (to === 'EUR') {
    return roundMoney(inUsd / eurToUsdRate);
  }
  return roundMoney(inUsd);
}

export function computeNextDueDate(
  currentIso: string,
  frequency: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'YEARLY'
): string {
  const next = new Date(currentIso);
  if (Number.isNaN(next.getTime())) {
    return new Date().toISOString();
  }
  if (frequency === 'WEEKLY') {
    next.setDate(next.getDate() + 7);
  } else if (frequency === 'BIWEEKLY') {
    next.setDate(next.getDate() + 14);
  } else if (frequency === 'MONTHLY') {
    next.setMonth(next.getMonth() + 1);
  } else if (frequency === 'YEARLY') {
    next.setFullYear(next.getFullYear() + 1);
  }
  return next.toISOString();
}
