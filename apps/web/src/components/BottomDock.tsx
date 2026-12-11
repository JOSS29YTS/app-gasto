import { useEffect } from 'react';
import { LayoutGroup, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  CreditCard,
  HandCoins,
  Landmark,
  LayoutDashboard,
  Plus,
} from 'lucide-react';
import { useAppStore, type NavTab } from '../store/useAppStore';
import { EASE_EXACT } from './MotionPrimitives';

const DOCK_ITEMS: {
  id: NavTab;
  label: string;
  mobileLabel: string;
  shortcut: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'Inicio', mobileLabel: 'Inicio', shortcut: '1', icon: LayoutDashboard },
  { id: 'accounts', label: 'Cuentas', mobileLabel: 'Cuentas', shortcut: '2', icon: Landmark },
  { id: 'cards', label: 'Tarjetas', mobileLabel: 'Tarjetas', shortcut: '3', icon: CreditCard },
  {
    id: 'transactions',
    label: 'Movimientos',
    mobileLabel: 'Mov.',
    shortcut: '4',
    icon: ArrowLeftRight,
  },
  { id: 'debts', label: 'Deudas', mobileLabel: 'Deudas', shortcut: '5', icon: HandCoins },
];

export function BottomDock() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const setQuickTxOpen = useAppStore((s) => s.setQuickTxOpen);

  // Atajos de teclado en PC: teclas 1-5 cambian de vista, tecla N abre nuevo movimiento
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const found = DOCK_ITEMS.find((item) => item.shortcut === e.key);
      if (found) {
        e.preventDefault();
        setActiveTab(found.id);
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickTxOpen(true);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTab, setQuickTxOpen]);

  return (
    <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none flex justify-center px-3 pb-3 sm:pb-5 safe-bottom">
      <LayoutGroup id="floating-bottom-dock">
        <nav
          aria-label="Navegación principal"
          className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 rounded-[20px] border border-white/[0.09] bg-[#17181B]/92 backdrop-blur-md p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.55)] max-w-full"
        >
          {/* Grupo de vistas */}
          <div className="flex items-center gap-0.5 sm:gap-1">
            {DOCK_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`group relative flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-2 rounded-[14px] px-2.5 sm:px-3.5 py-2 sm:py-2.5 min-w-[54px] sm:min-w-0 transition-colors ${
                    active ? 'text-[#F4F4F5]' : 'text-[#8E929B] hover:text-[#F4F4F5]'
                  }`}
                >
                  {active && (
                    <motion.div
                      layoutId="dock-active-surface"
                      transition={{ duration: 0.22, ease: EASE_EXACT }}
                      className="absolute inset-0 rounded-[14px] bg-[#24262B] border border-white/[0.08]"
                    />
                  )}

                  {/* Indicador sutil menta en el borde inferior del ítem activo */}
                  {active && (
                    <motion.span
                      layoutId="dock-active-bar"
                      transition={{ duration: 0.22, ease: EASE_EXACT }}
                      className="absolute bottom-1 left-1/2 -translate-x-1/2 h-[2px] w-4 rounded-full bg-[#2DD4BF]"
                    />
                  )}

                  <Icon
                    className={`relative z-10 h-4 w-4 shrink-0 transition-colors ${
                      active ? 'text-[#2DD4BF]' : 'text-[#6C717C] group-hover:text-[#A1A6B0]'
                    }`}
                    strokeWidth={1.5}
                  />

                  {/* Etiqueta compacta en móvil, completa en PC */}
                  <span className="relative z-10 text-[10px] sm:text-xs font-medium leading-none sm:hidden">
                    {item.mobileLabel}
                  </span>
                  <span className="relative z-10 hidden sm:inline text-xs font-medium">
                    {item.label}
                  </span>

                  {/* Keycap sutil solo en escritorio */}
                  <kbd className="relative z-10 hidden lg:inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded bg-white/[0.05] border border-white/[0.06] font-mono text-[10px] text-[#6C717C]">
                    {item.shortcut}
                  </kbd>
                </button>
              );
            })}
          </div>

          {/* Separador hairline vertical */}
          <div className="h-7 w-px bg-white/[0.08] mx-0.5 sm:mx-1 shrink-0" />

          {/* Botón de acción rápida integrado al dock (nunca tapa tarjetas) */}
          <motion.button
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={() => setQuickTxOpen(true)}
            title="Nuevo movimiento (tecla N)"
            aria-label="Registrar nuevo movimiento"
            className="flex items-center justify-center gap-1.5 rounded-[14px] bg-[#F4F4F5] hover:bg-white text-[#111214] h-10 px-3 sm:px-3.5 text-xs font-medium transition-colors shrink-0"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            <span className="hidden md:inline">Nuevo</span>
            <kbd className="hidden lg:inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded bg-black/10 font-mono text-[10px] text-[#111214]/70">
              N
            </kbd>
          </motion.button>
        </nav>
      </LayoutGroup>
    </div>
  );
}
