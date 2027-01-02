import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { TransactionDTO } from '@app-gasto/shared';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  primaryCurrency: string;
  secondaryCurrency: string;
}

export type NavTab = 'dashboard' | 'accounts' | 'cards' | 'transactions' | 'debts';
export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';
export type RateKey = 'BCV_USD' | 'BINANCE_USDT' | 'BCV_EUR' | 'CUSTOM';

export interface SavedRates {
  BCV_USD: number;
  BINANCE_USDT: number;
  BCV_EUR: number;
  CUSTOM: number;
}

interface AppState {
  mode: 'guest' | 'local' | 'cloud';
  user: AuthUser | null;
  accessToken: string | null;
  refreshToken: string | null;

  // Sistema multi-tasa estilo "Al Cambio"
  rates: SavedRates;
  activeRateKey: RateKey;
  ratesUpdatedAt: string | null;
  usdToVesRate: number;

  activeTab: NavTab;
  txAccountFilter: string;
  quickTxOpen: boolean;
  editingTx: TransactionDTO | null;
  syncStatus: SyncStatus;
  lastSyncAt: string | null;
  syncError: string | null;

  setSession: (user: AuthUser, accessToken: string, refreshToken: string) => void;
  setAccessToken: (accessToken: string) => void;
  setRefreshToken: (refreshToken: string | null) => void;
  enterLocalMode: (name?: string) => void;
  logout: () => void;

  setUsdToVesRate: (rate: number) => void;
  setActiveRateKey: (key: RateKey) => void;
  setCustomRate: (rate: number, activate?: boolean) => void;
  applyLiveRates: (payload: {
    bcvUsd: number | null;
    bcvEur: number | null;
    binanceUsdt: number | null;
    updatedAt: string;
  }) => void;

  setActiveTab: (tab: NavTab) => void;
  setTxAccountFilter: (accountId: string) => void;
  openAccountTransactions: (accountId: string) => void;
  setQuickTxOpen: (open: boolean) => void;
  openEditTx: (tx: TransactionDTO) => void;
  setSyncState: (status: SyncStatus, error?: string | null, lastSyncAt?: string) => void;
}

function shouldPersistRefreshToken(): boolean {
  if (typeof window === 'undefined') return false;

  // Apps nativas (Capacitor / Tauri)
  if ('Capacitor' in window || '__TAURI_INTERNALS__' in window) {
    return true;
  }

  // PWA instalada en pantalla de inicio (especialmente iOS Safari standalone)
  const nav = navigator as Navigator & { standalone?: boolean };
  if (
    nav.standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  ) {
    return true;
  }

  // Si la API está en otro dominio (ej. vercel.app -> onrender.com),
  // Safari/WebKit (iOS y macOS), Brave y Firefox bloquean cookies de terceros (ITP).
  const apiUrl = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';
  try {
    const apiHost = new URL(apiUrl, window.location.origin).hostname;
    if (apiHost !== window.location.hostname) {
      return true;
    }
  } catch {
    return true;
  }

  return false;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      mode: 'guest',
      user: null,
      accessToken: null,
      refreshToken: null,

      rates: {
        BCV_USD: 50,
        BINANCE_USDT: 55,
        BCV_EUR: 54,
        CUSTOM: 50,
      },
      activeRateKey: 'BCV_USD',
      ratesUpdatedAt: null,
      usdToVesRate: 50,

      activeTab: 'dashboard',
      txAccountFilter: 'ALL',
      quickTxOpen: false,
      editingTx: null,
      syncStatus: 'idle',
      lastSyncAt: null,
      syncError: null,

      setSession: (user, accessToken, refreshToken) =>
        set({
          mode: 'cloud',
          user,
          accessToken,
          refreshToken,
          syncError: null,
        }),

      setAccessToken: (accessToken) => set({ accessToken }),
      setRefreshToken: (refreshToken) => set({ refreshToken }),

      enterLocalMode: (name = 'Cuenta local') =>
        set({
          mode: 'local',
          user: {
            id: 'local-user',
            email: 'local@dispositivo',
            fullName: name,
            primaryCurrency: 'USD',
            secondaryCurrency: 'VES',
          },
          accessToken: null,
          refreshToken: null,
          syncStatus: 'offline',
        }),

      logout: () =>
        set({
          mode: 'guest',
          user: null,
          accessToken: null,
          refreshToken: null,
          lastSyncAt: null,
          syncStatus: 'idle',
          syncError: null,
          quickTxOpen: false,
        }),

      setUsdToVesRate: (rate) =>
        set((state) => ({
          usdToVesRate: rate > 0 ? rate : state.usdToVesRate,
        })),

      setActiveRateKey: (key) =>
        set((state) => ({
          activeRateKey: key,
          usdToVesRate: state.rates[key] > 0 ? state.rates[key] : state.usdToVesRate,
        })),

      setCustomRate: (rate, activate = true) =>
        set((state) => {
          if (!(rate > 0)) return state;
          const nextRates = { ...state.rates, CUSTOM: rate };
          return {
            rates: nextRates,
            activeRateKey: activate ? 'CUSTOM' : state.activeRateKey,
            usdToVesRate: activate ? rate : state.usdToVesRate,
          };
        }),

      applyLiveRates: (payload) =>
        set((state) => {
          const nextRates: SavedRates = {
            BCV_USD: payload.bcvUsd ?? state.rates.BCV_USD,
            BCV_EUR: payload.bcvEur ?? state.rates.BCV_EUR,
            BINANCE_USDT: payload.binanceUsdt ?? state.rates.BINANCE_USDT,
            CUSTOM: state.rates.CUSTOM,
          };
          const activeVal = nextRates[state.activeRateKey];
          return {
            rates: nextRates,
            ratesUpdatedAt: payload.updatedAt,
            usdToVesRate: activeVal > 0 ? activeVal : state.usdToVesRate,
          };
        }),

      setActiveTab: (activeTab) => set({ activeTab }),
      setTxAccountFilter: (txAccountFilter) => set({ txAccountFilter }),
      openAccountTransactions: (accountId) =>
        set({ txAccountFilter: accountId, activeTab: 'transactions' }),
      setQuickTxOpen: (quickTxOpen) =>
        set((state) => ({ quickTxOpen, editingTx: quickTxOpen ? state.editingTx : null })),
      openEditTx: (editingTx) => set({ editingTx, quickTxOpen: true }),
      setSyncState: (syncStatus, syncError = null, lastSyncAt) =>
        set((state) => ({
          syncStatus,
          syncError,
          lastSyncAt: lastSyncAt ?? state.lastSyncAt,
        })),
    }),
    {
      name: 'app-gasto-session-v1',
      partialize: (state) => {
        const isNativeShell =
          typeof window !== 'undefined' &&
          ('Capacitor' in window || '__TAURI_INTERNALS__' in window);
        const persistRefresh = shouldPersistRefreshToken();
        return {
          mode: state.mode,
          user: state.user,
          // El accessToken solo se persiste en apps nativas (en web/PWA vive en memoria).
          // El refreshToken se persiste como respaldo en apps nativas, PWA instalada (iOS)
          // o cuando la API está en otro dominio (donde Safari/WebKit bloquea cookies cross-site).
          accessToken: isNativeShell ? state.accessToken : null,
          refreshToken: persistRefresh ? state.refreshToken : null,
          rates: state.rates,
          activeRateKey: state.activeRateKey,
          ratesUpdatedAt: state.ratesUpdatedAt,
          usdToVesRate: state.usdToVesRate,
          lastSyncAt: state.lastSyncAt,
        };
      },
    }
  )
);
