import { lazy, Suspense, useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Cloud, CloudOff, Download, LogOut, RefreshCw } from 'lucide-react';
import { db, clearLocalUserData, deduplicateLocalCategories, seedDefaultCategoriesIfNeeded } from './db/database';
import { syncNow } from './db/syncEngine';
import { authApi } from './lib/api';
import { useAppStore } from './store/useAppStore';
import { PageTransition } from './components/MotionPrimitives';
import { BottomDock } from './components/BottomDock';
import { BackupModal } from './components/BackupModal';
import { RateSelector } from './components/RateSelector';
import { AuthView } from './features/auth/AuthView';
import { LandingView } from './features/landing/LandingView';
import { DashboardView } from './features/dashboard/DashboardView';
import { QuickTransactionModal } from './features/transactions/QuickTransactionModal';

// Code-splitting por vista para arranque rápido en móvil/PWA
const AccountsView = lazy(() =>
  import('./features/accounts/AccountsView').then((m) => ({ default: m.AccountsView }))
);
const CardsView = lazy(() =>
  import('./features/cards/CardsView').then((m) => ({ default: m.CardsView }))
);
const TransactionsView = lazy(() =>
  import('./features/transactions/TransactionsView').then((m) => ({ default: m.TransactionsView }))
);
const DebtsView = lazy(() =>
  import('./features/debts/DebtsView').then((m) => ({ default: m.DebtsView }))
);

function ViewFallback() {
  return (
    <div className="py-16 flex items-center justify-center text-xs text-[#6C717C]">
      Cargando vista...
    </div>
  );
}

export function App() {
  const mode = useAppStore((s) => s.mode);
  const user = useAppStore((s) => s.user);
  const refreshToken = useAppStore((s) => s.refreshToken);
  const activeTab = useAppStore((s) => s.activeTab);
  const syncStatus = useAppStore((s) => s.syncStatus);
  const logout = useAppStore((s) => s.logout);
  const enterLocalMode = useAppStore((s) => s.enterLocalMode);
  const [guestScreen, setGuestScreen] = useState<'landing' | 'login' | 'register'>('landing');
  const [backupOpen, setBackupOpen] = useState(false);

  const pendingSyncCount = useLiveQuery(() => db.syncOutbox.count(), [], 0);

  useEffect(() => {
    if (mode === 'guest') return;
    if (mode === 'local') {
      void deduplicateLocalCategories().then(() => seedDefaultCategoriesIfNeeded());
      return;
    }
    if (mode === 'cloud') {
      void syncNow().then((synced) => {
        if (synced) void seedDefaultCategoriesIfNeeded();
      });
      const onOnline = () => void syncNow();
      window.addEventListener('online', onOnline);
      const interval = window.setInterval(() => void syncNow(), 60_000);
      return () => {
        window.removeEventListener('online', onOnline);
        window.clearInterval(interval);
      };
    }
  }, [mode]);

  if (mode === 'guest') {
    if (guestScreen === 'landing') {
      return (
        <LandingView
          onOpenAuth={(screen) => setGuestScreen(screen)}
          onStartOffline={async () => {
            await seedDefaultCategoriesIfNeeded();
            enterLocalMode('Cuenta local');
          }}
        />
      );
    }
    return <AuthView initialMode={guestScreen} onBack={() => setGuestScreen('landing')} />;
  }

  async function handleLogout() {
    if (mode === 'cloud' && refreshToken) {
      await authApi.logout(refreshToken).catch(() => {});
    }
    if (mode === 'cloud') {
      await clearLocalUserData();
    }
    setGuestScreen('landing');
    logout();
  }

  return (
    <div className="min-h-screen bg-[#111214] text-[#F4F4F5] flex flex-col">
      {/* Barra superior limpia (sin sidebar lateral) */}
      <header className="sticky top-0 z-30 border-b hairline bg-[#111214] safe-top">
        <div className="max-w-[1380px] mx-auto px-3 sm:px-6 h-12 flex items-center justify-between gap-2 sm:gap-3">
          {/* Marca + usuario */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <img
              src="/logo.png"
              alt="Kambio"
              className="h-8 w-8 rounded-lg border hairline object-cover shrink-0"
            />
            <div className="min-w-0">
              <span className="text-[13px] sm:text-sm font-semibold text-[#F4F4F5] block leading-tight whitespace-nowrap truncate">
                Kambio
              </span>
              <span className="hidden sm:block text-[11px] text-[#6C717C] truncate sm:max-w-[220px]">
                {user?.fullName ?? 'Usuario'}
              </span>
            </div>
          </div>

          {/* Instrumentos: selector multi-tasa, sync y cerrar sesión */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <RateSelector />

            {mode === 'cloud' ? (
              <button
                type="button"
                onClick={() => void syncNow()}
                className="inline-flex items-center gap-1.5 rounded-[10px] border hairline bg-[#17181B] hover:bg-[#1E2024] px-2 sm:px-3 py-1.5 text-xs text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
                title="Sincronizar ahora"
              >
                {syncStatus === 'syncing' ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#2DD4BF]" strokeWidth={1.5} />
                ) : syncStatus === 'offline' || syncStatus === 'error' ? (
                  <CloudOff className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.5} />
                ) : (
                  <Cloud className="h-3.5 w-3.5 text-[#2DD4BF]" strokeWidth={1.5} />
                )}
                <span className="hidden sm:inline">
                  {syncStatus === 'syncing'
                    ? 'Sincronizando'
                    : pendingSyncCount > 0
                      ? `${pendingSyncCount} pendiente`
                      : 'Sincronizado'}
                </span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-[10px] border hairline bg-[#17181B] px-2 sm:px-3 py-1.5 text-xs text-[#A1A6B0]">
                <CloudOff className="h-3.5 w-3.5 text-[#6C717C]" strokeWidth={1.5} />
                <span className="hidden sm:inline">Local</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setBackupOpen(true)}
              className="rounded-[10px] border hairline bg-[#17181B] hover:bg-[#1E2024] p-1.5 sm:p-2 text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
              title="Respaldo de datos (Exportar / Importar)"
              aria-label="Respaldo de datos"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="rounded-[10px] border hairline bg-[#17181B] hover:bg-[#1E2024] p-1.5 sm:p-2 text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>

      {/* Lienzo principal amplio para PC (sin scroll ni espacio muerto en Inicio) y fluido para móvil */}
      <main
        className={`flex-1 px-4 sm:px-6 pt-4 sm:pt-5 pb-24 max-w-[1380px] w-full mx-auto ${
          activeTab === 'dashboard' ? 'lg:h-[calc(100vh-3rem)] lg:overflow-hidden lg:pb-[88px]' : ''
        }`}
      >
        <PageTransition
          pageKey={activeTab}
          className={activeTab === 'dashboard' ? 'lg:h-full' : undefined}
        >
          <Suspense fallback={<ViewFallback />}>
            {activeTab === 'dashboard' && <DashboardView />}
            {activeTab === 'accounts' && <AccountsView />}
            {activeTab === 'cards' && <CardsView />}
            {activeTab === 'transactions' && <TransactionsView />}
            {activeTab === 'debts' && <DebtsView />}
          </Suspense>
        </PageTransition>
      </main>

      {/* Dock flotante inferior único (PC + Móvil) */}
      <BottomDock />

      {/* Modal global de nuevo movimiento */}
      <QuickTransactionModal />
      <BackupModal open={backupOpen} onClose={() => setBackupOpen(false)} />
    </div>
  );
}
