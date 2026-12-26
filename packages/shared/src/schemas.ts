import { z } from 'zod';

export const CurrencyEnum = z.enum(['USD', 'VES', 'USDT', 'EUR']);
export const AccountTypeEnum = z.enum(['BANK', 'WALLET', 'CRYPTO', 'CASH', 'OTHER']);
export const CardTypeEnum = z.enum(['DEBIT', 'PREPAID', 'CREDIT']);
export const CardBrandEnum = z.enum(['VISA', 'MASTERCARD', 'MAESTRO', 'AMEX', 'OTHER']);
export const CategoryTypeEnum = z.enum(['EXPENSE', 'INCOME']);
export const TransactionTypeEnum = z.enum(['EXPENSE', 'INCOME', 'TRANSFER']);
export const DebtDirectionEnum = z.enum(['I_OWE', 'OWED_TO_ME']);
export const DebtStatusEnum = z.enum(['OPEN', 'PARTIAL', 'PAID']);
export const RecurringFrequencyEnum = z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'YEARLY']);

const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1970 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Valida una fecha ISO 8601 completa rechazando fechas imposibles de calendario
 * como 2024-02-31T00:00:00.000Z o 2025-02-29T12:00:00Z.
 */
export function isValidStrictIsoDatetime(value: string): boolean {
  const match = ISO_DATETIME_REGEX.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (!isValidCalendarDate(year, month, day)) return false;
  return !Number.isNaN(Date.parse(value));
}

/**
 * Valida tanto ISO datetime como YYYY-MM-DD estricto (usado en query params como ?since=).
 */
export function isValidStrictIsoDateOrDatetime(value: string): boolean {
  if (isValidStrictIsoDatetime(value)) return true;
  const match = ISO_DATE_ONLY_REGEX.exec(value);
  if (!match) return false;
  return isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

export const strictIsoDatetimeSchema = z
  .string()
  .refine(isValidStrictIsoDatetime, { message: 'Fecha ISO 8601 inválida o inexistente en calendario' });

export const strictIsoDateOrDatetimeSchema = z
  .string()
  .refine(isValidStrictIsoDateOrDatetime, {
    message: 'Fecha inválida o inexistente en calendario',
  });

const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Color hexadecimal inválido');

const MAX_MONEY_AMOUNT = 999_999_999_999;
const MAX_EXCHANGE_RATE = 1_000_000_000;
const MAX_SYNC_BATCH = 500;

const positiveMoneySchema = z.number().finite().positive().max(MAX_MONEY_AMOUNT);
const nonNegativeMoneySchema = z.number().finite().min(0).max(MAX_MONEY_AMOUNT);
const signedMoneySchema = z.number().finite().min(-MAX_MONEY_AMOUNT).max(MAX_MONEY_AMOUNT);
const positiveRateSchema = z.number().finite().positive().max(MAX_EXCHANGE_RATE);

// Auth
export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo inválido').max(254),
  password: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .max(128, 'La contraseña no puede superar los 128 caracteres'),
  fullName: z.string().trim().min(2, 'Ingresa tu nombre').max(80),
  primaryCurrency: CurrencyEnum.default('USD'),
  secondaryCurrency: CurrencyEnum.default('VES'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo inválido').max(254),
  password: z.string().min(1, 'Ingresa tu contraseña').max(128),
  deviceInfo: z.string().max(120).optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10).max(512),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo inválido').max(254),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Correo inválido').max(254),
  code: z.string().trim().regex(/^\d{6}$/, 'El código debe tener 6 dígitos'),
  newPassword: z
    .string()
    .min(8, 'La contraseña debe tener al menos 8 caracteres')
    .max(128, 'La contraseña no puede superar los 128 caracteres'),
});

// Entities (Sync-ready with client UUIDs and soft deletes)
export const accountSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  institution: z.string().trim().min(1).max(80),
  accountType: AccountTypeEnum,
  currency: CurrencyEnum,
  initialBalance: signedMoneySchema,
  color: hexColorSchema.default('#3B82F6'),
  icon: z.string().trim().min(1).max(40).default('wallet'),
  isArchived: z.boolean().default(false),
  createdAt: strictIsoDatetimeSchema,
  updatedAt: strictIsoDatetimeSchema,
  deletedAt: strictIsoDatetimeSchema.nullable().optional(),
});

export const cardSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid().nullable().optional(),
  alias: z.string().trim().min(1).max(80),
  cardType: CardTypeEnum,
  brand: CardBrandEnum.default('VISA'),
  lastFour: z.string().regex(/^\d{4}$/, 'Deben ser 4 dígitos'),
  currency: CurrencyEnum,
  creditLimit: nonNegativeMoneySchema.nullable().optional(),
  billingDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  expiryMonthYear: z
    .string()
    .regex(/^(0[1-9]|1[0-2])\/(\d{2}|\d{4})$/, 'Formato de vencimiento inválido (MM/AA)')
    .nullable()
    .optional(),
  color: hexColorSchema.default('#1E293B'),
  isActive: z.boolean().default(true),
  createdAt: strictIsoDatetimeSchema,
  updatedAt: strictIsoDatetimeSchema,
  deletedAt: strictIsoDatetimeSchema.nullable().optional(),
});

export const categorySchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  type: CategoryTypeEnum,
  icon: z.string().trim().min(1).max(40).default('tag'),
  color: hexColorSchema.default('#64748B'),
  isDefault: z.boolean().default(false),
  createdAt: strictIsoDatetimeSchema,
  updatedAt: strictIsoDatetimeSchema,
  deletedAt: strictIsoDatetimeSchema.nullable().optional(),
});

export const transactionSchema = z
  .object({
    id: z.string().uuid(),
    accountId: z.string().uuid(),
    destinationAccountId: z.string().uuid().nullable().optional(),
    cardId: z.string().uuid().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    type: TransactionTypeEnum,
    amount: positiveMoneySchema,
    currency: CurrencyEnum,
    destinationAmount: positiveMoneySchema.nullable().optional(),
    destinationCurrency: CurrencyEnum.nullable().optional(),
    exchangeRate: positiveRateSchema.nullable().optional(),
    feeAmount: nonNegativeMoneySchema.default(0),
    description: z.string().trim().min(1).max(160),
    notes: z.string().max(500).nullable().optional(),
    transactionDate: strictIsoDatetimeSchema,
    createdAt: strictIsoDatetimeSchema,
    updatedAt: strictIsoDatetimeSchema,
    deletedAt: strictIsoDatetimeSchema.nullable().optional(),
  })
  .refine(
    (t) =>
      Boolean(t.deletedAt) ||
      t.type !== 'TRANSFER' ||
      (Boolean(t.destinationAccountId) && t.destinationAccountId !== t.accountId),
    {
      message: 'Una transferencia requiere una cuenta destino distinta a la cuenta origen',
      path: ['destinationAccountId'],
    }
  );

export const debtSchema = z.object({
  id: z.string().uuid(),
  categoryId: z.string().uuid().nullable().optional(),
  direction: DebtDirectionEnum,
  personName: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(200),
  totalAmount: positiveMoneySchema,
  currency: CurrencyEnum,
  status: DebtStatusEnum.default('OPEN'),
  startDate: strictIsoDatetimeSchema,
  dueDate: strictIsoDatetimeSchema.nullable().optional(),
  createdAt: strictIsoDatetimeSchema,
  updatedAt: strictIsoDatetimeSchema,
  deletedAt: strictIsoDatetimeSchema.nullable().optional(),
});

export const debtPaymentSchema = z.object({
  id: z.string().uuid(),
  debtId: z.string().uuid(),
  transactionId: z.string().uuid().nullable().optional(),
  amount: positiveMoneySchema,
  exchangeRate: positiveRateSchema.nullable().optional(),
  paymentDate: strictIsoDatetimeSchema,
  notes: z.string().max(300).nullable().optional(),
  createdAt: strictIsoDatetimeSchema,
  updatedAt: strictIsoDatetimeSchema,
  deletedAt: strictIsoDatetimeSchema.nullable().optional(),
});

export const exchangeRateSchema = z
  .object({
    id: z.string().uuid(),
    baseCurrency: CurrencyEnum,
    quoteCurrency: CurrencyEnum,
    rate: positiveRateSchema,
    source: z.string().trim().min(1).max(40).default('MANUAL'),
    effectiveAt: strictIsoDatetimeSchema,
    createdAt: strictIsoDatetimeSchema,
  })
  .refine((r) => r.baseCurrency !== r.quoteCurrency, {
    message: 'La moneda base y la cotizada deben ser distintas',
    path: ['quoteCurrency'],
  });

export const recurringItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid().nullable().optional(),
  cardId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  type: CategoryTypeEnum, // EXPENSE | INCOME
  title: z.string().trim().min(1).max(120),
  amount: positiveMoneySchema,
  currency: CurrencyEnum,
  frequency: RecurringFrequencyEnum.default('MONTHLY'),
  nextDueDate: strictIsoDatetimeSchema,
  lastPaidAt: strictIsoDatetimeSchema.nullable().optional(),
  notes: z.string().max(300).nullable().optional(),
  isActive: z.boolean().default(true),
  createdAt: strictIsoDatetimeSchema,
  updatedAt: strictIsoDatetimeSchema,
  deletedAt: strictIsoDatetimeSchema.nullable().optional(),
});

// Sync protocol
export const syncPushPayloadSchema = z.object({
  accounts: z.array(accountSchema).max(MAX_SYNC_BATCH).default([]),
  cards: z.array(cardSchema).max(MAX_SYNC_BATCH).default([]),
  categories: z.array(categorySchema).max(MAX_SYNC_BATCH).default([]),
  transactions: z.array(transactionSchema).max(MAX_SYNC_BATCH).default([]),
  debts: z.array(debtSchema).max(MAX_SYNC_BATCH).default([]),
  debtPayments: z.array(debtPaymentSchema).max(MAX_SYNC_BATCH).default([]),
  exchangeRates: z.array(exchangeRateSchema).max(MAX_SYNC_BATCH).default([]),
  recurringItems: z.array(recurringItemSchema).max(MAX_SYNC_BATCH).default([]),
});

export const syncPullResponseSchema = syncPushPayloadSchema.extend({
  serverTime: strictIsoDatetimeSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type AccountDTO = z.infer<typeof accountSchema>;
export type CardDTO = z.infer<typeof cardSchema>;
export type CategoryDTO = z.infer<typeof categorySchema>;
export type TransactionDTO = z.infer<typeof transactionSchema>;
export type DebtDTO = z.infer<typeof debtSchema>;
export type DebtPaymentDTO = z.infer<typeof debtPaymentSchema>;
export type ExchangeRateDTO = z.infer<typeof exchangeRateSchema>;
export type RecurringItemDTO = z.infer<typeof recurringItemSchema>;
export type SyncPushPayload = z.infer<typeof syncPushPayloadSchema>;
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;
