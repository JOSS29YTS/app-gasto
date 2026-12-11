export type CurrencyCode = 'USD' | 'VES' | 'USDT' | 'EUR';

export interface CurrencyInfo {
  code: CurrencyCode;
  name: string;
  symbol: string;
  decimals: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  USD: { code: 'USD', name: 'Dólar Estadounidense', symbol: '$', decimals: 2 },
  VES: { code: 'VES', name: 'Bolívar Venezolano', symbol: 'Bs.', decimals: 2 },
  USDT: { code: 'USDT', name: 'Tether (USDT)', symbol: 'USDT', decimals: 2 },
  EUR: { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2 },
};

export const CURRENCY_LIST: CurrencyInfo[] = Object.values(CURRENCIES);

export type AccountType = 'BANK' | 'WALLET' | 'CRYPTO' | 'CASH' | 'OTHER';

export interface InstitutionPreset {
  id: string;
  name: string;
  institution: string;
  accountType: AccountType;
  defaultCurrency: CurrencyCode;
  color: string;
  icon: string;
}

export const INSTITUTION_PRESETS: InstitutionPreset[] = [
  {
    id: 'binance',
    name: 'Binance',
    institution: 'Binance',
    accountType: 'CRYPTO',
    defaultCurrency: 'USDT',
    color: '#F0B90B',
    icon: 'bitcoin',
  },
  {
    id: 'zinli',
    name: 'Zinli',
    institution: 'Zinli',
    accountType: 'WALLET',
    defaultCurrency: 'USD',
    color: '#6C3CE9',
    icon: 'wallet',
  },
  {
    id: 'wally',
    name: 'Wally',
    institution: 'Wally Tech',
    accountType: 'WALLET',
    defaultCurrency: 'USD',
    color: '#00C2A8',
    icon: 'wallet',
  },
  {
    id: 'paypal',
    name: 'PayPal',
    institution: 'PayPal',
    accountType: 'WALLET',
    defaultCurrency: 'USD',
    color: '#003087',
    icon: 'globe',
  },
  {
    id: 'bdv',
    name: 'Banco de Venezuela',
    institution: 'Banco de Venezuela',
    accountType: 'BANK',
    defaultCurrency: 'VES',
    color: '#D31145',
    icon: 'landmark',
  },
  {
    id: 'tesoro',
    name: 'Banco del Tesoro',
    institution: 'Banco del Tesoro',
    accountType: 'BANK',
    defaultCurrency: 'VES',
    color: '#0055A4',
    icon: 'landmark',
  },
  {
    id: 'provincial',
    name: 'BBVA Provincial',
    institution: 'BBVA Provincial',
    accountType: 'BANK',
    defaultCurrency: 'VES',
    color: '#004481',
    icon: 'landmark',
  },
  {
    id: 'bnc',
    name: 'BNC',
    institution: 'Banco Nacional de Crédito',
    accountType: 'BANK',
    defaultCurrency: 'VES',
    color: '#006837',
    icon: 'landmark',
  },
  {
    id: 'banesco',
    name: 'Banesco',
    institution: 'Banesco',
    accountType: 'BANK',
    defaultCurrency: 'VES',
    color: '#007940',
    icon: 'landmark',
  },
  {
    id: 'mercantil',
    name: 'Mercantil',
    institution: 'Banco Mercantil',
    accountType: 'BANK',
    defaultCurrency: 'VES',
    color: '#003876',
    icon: 'landmark',
  },
  {
    id: 'cash_usd',
    name: 'Efectivo USD',
    institution: 'Efectivo',
    accountType: 'CASH',
    defaultCurrency: 'USD',
    color: '#16A34A',
    icon: 'banknote',
  },
  {
    id: 'cash_ves',
    name: 'Efectivo Bs.',
    institution: 'Efectivo',
    accountType: 'CASH',
    defaultCurrency: 'VES',
    color: '#0D9488',
    icon: 'banknote',
  },
];

export interface DefaultCategory {
  name: string;
  type: 'EXPENSE' | 'INCOME';
  icon: string;
  color: string;
}

export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  // Gastos
  { name: 'Comida y Mercado', type: 'EXPENSE', icon: 'utensils', color: '#EF4444' },
  { name: 'Transporte', type: 'EXPENSE', icon: 'car', color: '#F97316' },
  { name: 'Servicios y Datos', type: 'EXPENSE', icon: 'wifi', color: '#3B82F6' },
  { name: 'Hogar y Alquiler', type: 'EXPENSE', icon: 'home', color: '#8B5CF6' },
  { name: 'Salud y Farmacia', type: 'EXPENSE', icon: 'heart-pulse', color: '#EC4899' },
  { name: 'Compras y Ropa', type: 'EXPENSE', icon: 'shopping-bag', color: '#F59E0B' },
  { name: 'Entretenimiento', type: 'EXPENSE', icon: 'gamepad-2', color: '#06B6D4' },
  { name: 'Pago de Deuda', type: 'EXPENSE', icon: 'hand-coins', color: '#DC2626' },
  { name: 'Otros Gastos', type: 'EXPENSE', icon: 'circle-ellipsis', color: '#64748B' },
  // Ingresos
  { name: 'Salario / Nómina', type: 'INCOME', icon: 'briefcase', color: '#10B981' },
  { name: 'Freelance / Trabajos', type: 'INCOME', icon: 'laptop', color: '#14B8A6' },
  { name: 'Ventas / Negocio', type: 'INCOME', icon: 'store', color: '#22C55E' },
  { name: 'Cobro de Deuda', type: 'INCOME', icon: 'badge-dollar-sign', color: '#059669' },
  { name: 'Otros Ingresos', type: 'INCOME', icon: 'plus-circle', color: '#6366F1' },
];
