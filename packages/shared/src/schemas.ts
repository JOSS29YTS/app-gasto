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

// Auth
export const registerSchema = z.object({
  email: z.string().email('Correo inválido').toLowerCase().trim(),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
  fullName: z.string().min(2, 'Ingresa tu nombre').max(80).trim(),
  primaryCurrency: CurrencyEnum.default('USD'),
  secondaryCurrency: CurrencyEnum.default('VES'),
});

export const loginSchema = z.object({
  email: z.string().email('Correo inválido').toLowerCase().trim(),
  password: z.string().min(1, 'Ingresa tu contraseña'),
  deviceInfo: z.string().max(120).optional(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Correo inválido').toLowerCase().trim(),
});

export const resetPasswordSchema = z.object({
  email: z.string().email('Correo inválido').toLowerCase().trim(),
  code: z.string().trim().regex(/^\d{6}$/, 'El código debe tener 6 dígitos'),
  newPassword: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

// Entities (Sync-ready with client UUIDs and soft deletes)
export const accountSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(80),
  institution: z.string().min(1).max(80),
  accountType: AccountTypeEnum,
  currency: CurrencyEnum,
  initialBalance: z.number().finite(),
  color: z.string().min(3).max(20).default('#3B82F6'),
  icon: z.string().min(1).max(40).default('wallet'),
  isArchived: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const cardSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid().nullable().optional(),
  alias: z.string().min(1).max(80),
  cardType: CardTypeEnum,
  brand: CardBrandEnum.default('VISA'),
  lastFour: z.string().regex(/^\d{4}$/, 'Deben ser 4 dígitos'),
  currency: CurrencyEnum,
  creditLimit: z.number().nonnegative().nullable().optional(),
  billingDay: z.number().int().min(1).max(31).nullable().optional(),
  dueDay: z.number().int().min(1).max(31).nullable().optional(),
  expiryMonthYear: z.string().max(7).nullable().optional(),
  color: z.string().min(3).max(20).default('#1E293B'),
  isActive: z.boolean().default(true),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const categorySchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(60),
  type: CategoryTypeEnum,
  icon: z.string().min(1).max(40).default('tag'),
  color: z.string().min(3).max(20).default('#64748B'),
  isDefault: z.boolean().default(false),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const transactionSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid(),
  destinationAccountId: z.string().uuid().nullable().optional(),
  cardId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  type: TransactionTypeEnum,
  amount: z.number().positive(),
  currency: CurrencyEnum,
  destinationAmount: z.number().positive().nullable().optional(),
  destinationCurrency: CurrencyEnum.nullable().optional(),
  exchangeRate: z.number().positive().nullable().optional(),
  feeAmount: z.number().nonnegative().default(0),
  description: z.string().min(1).max(160),
  notes: z.string().max(500).nullable().optional(),
  transactionDate: z.string().datetime(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const debtSchema = z.object({
  id: z.string().uuid(),
  categoryId: z.string().uuid().nullable().optional(),
  direction: DebtDirectionEnum,
  personName: z.string().min(1).max(100),
  description: z.string().min(1).max(200),
  totalAmount: z.number().positive(),
  currency: CurrencyEnum,
  status: DebtStatusEnum.default('OPEN'),
  startDate: z.string().datetime(),
  dueDate: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const debtPaymentSchema = z.object({
  id: z.string().uuid(),
  debtId: z.string().uuid(),
  transactionId: z.string().uuid().nullable().optional(),
  amount: z.number().positive(),
  exchangeRate: z.number().positive().nullable().optional(),
  paymentDate: z.string().datetime(),
  notes: z.string().max(300).nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

export const exchangeRateSchema = z.object({
  id: z.string().uuid(),
  baseCurrency: CurrencyEnum,
  quoteCurrency: CurrencyEnum,
  rate: z.number().positive(),
  source: z.string().min(1).max(40).default('MANUAL'),
  effectiveAt: z.string().datetime(),
  createdAt: z.string().datetime(),
});

export const recurringItemSchema = z.object({
  id: z.string().uuid(),
  accountId: z.string().uuid().nullable().optional(),
  cardId: z.string().uuid().nullable().optional(),
  categoryId: z.string().uuid().nullable().optional(),
  type: CategoryTypeEnum, // EXPENSE | INCOME
  title: z.string().min(1).max(120),
  amount: z.number().positive(),
  currency: CurrencyEnum,
  frequency: RecurringFrequencyEnum.default('MONTHLY'),
  nextDueDate: z.string().datetime(),
  lastPaidAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(300).nullable().optional(),
  isActive: z.boolean().default(true),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
});

// Sync protocol
export const syncPushPayloadSchema = z.object({
  accounts: z.array(accountSchema).default([]),
  cards: z.array(cardSchema).default([]),
  categories: z.array(categorySchema).default([]),
  transactions: z.array(transactionSchema).default([]),
  debts: z.array(debtSchema).default([]),
  debtPayments: z.array(debtPaymentSchema).default([]),
  exchangeRates: z.array(exchangeRateSchema).default([]),
  recurringItems: z.array(recurringItemSchema).default([]),
});

export const syncPullResponseSchema = syncPushPayloadSchema.extend({
  serverTime: z.string().datetime(),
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
