import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, RefreshCw } from 'lucide-react';
import { useAppStore, type RateKey } from '../store/useAppStore';
import { refreshLiveRates } from '../lib/ratesService';
import { saveExchangeRate } from '../db/repository';
import { syncNow } from '../db/syncEngine';
import { parseDecimalInput, sanitizeDecimalInput } from '../lib/numbers';
import { EASE_EXACT } from './MotionPrimitives';

const RATE_META: Record<
  RateKey,
  { short: string; label: string; unit: string; subtitle: string; dotColor: string }
> = {
  BCV_USD: {
    short: 'BCV $',
    label: 'Dólar BCV',
    unit: 'Bs./$',
    subtitle: 'Tasa oficial del día',
    dotColor: '#2DD4BF',
  },
  BINANCE_USDT: {
    short: 'Binance',
    label: 'Binance P2P',
    unit: 'Bs./USDT',
    subtitle: 'Referencia USDT P2P',
    dotColor: '#F0B90B',
  },
  BCV_EUR: {
    short: 'BCV €',
    label: 'Euro BCV',
    unit: 'Bs./€',
    subtitle: 'Tasa oficial Euro',
    dotColor: '#60A5FA',
  },
  CUSTOM: {
    short: 'Manual',
    label: 'Tasa personalizada',
    unit: 'Bs.',
    subtitle: 'Definida manualmente',
    dotColor: '#A1A6B0',
  },
};

export function RateSelector() {
  const rates = useAppStore((s) => s.rates);
  const activeRateKey = useAppStore((s) => s.activeRateKey);
  const ratesUpdatedAt = useAppStore((s) => s.ratesUpdatedAt);
  const setActiveRateKey = useAppStore((s) => s.setActiveRateKey);
  const setCustomRate = useAppStore((s) => s.setCustomRate);

  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [manualInput, setManualInput] = useState(String(rates.CUSTOM));
  const containerRef = useRef<HTMLDivElement>(null);

  // Actualización automática al montar la app
  useEffect(() => {
    void refreshLiveRates(false);
  }, []);

  // Cerrar popover al hacer clic fuera
  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    window.addEventListener('mousedown', onClickOutside);
    return () => window.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  const activeMeta = RATE_META[activeRateKey];
  const activeValue = rates[activeRateKey];

  const brechaPct =
    rates.BCV_USD > 0 && rates.BINANCE_USDT > 0
      ? (((rates.BINANCE_USDT - rates.BCV_USD) / rates.BCV_USD) * 100).toFixed(1)
      : null;

  async function handleRefresh() {
    setRefreshing(true);
    await refreshLiveRates(true);
    setRefreshing(false);
  }

  async function handleSelectRate(key: RateKey) {
    setActiveRateKey(key);
    await saveExchangeRate(rates[key], key);
    void syncNow();
    setOpen(false);
  }

  async function handleSaveManual(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseDecimalInput(manualInput);
    if (parsed > 0) {
      setCustomRate(parsed, true);
      await saveExchangeRate(parsed, 'CUSTOM');
      void syncNow();
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      {/* Pill firma en la barra superior */}
      <button
        type="button"
        onClick={() => {
          setManualInput(String(rates.CUSTOM));
          setOpen((v) => !v);
        }}
        className="inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 rounded-[10px] border border-white/15 bg-[#1B1D22] hover:bg-[#24272E] px-2.5 sm:px-3 py-1.5 text-xs transition-colors"
        title="Cambiar o actualizar tasa del día"
      >
        <span
          className="h-2 w-2 rounded-full shrink-0"
          style={{ backgroundColor: activeMeta.dotColor }}
        />
        <span className="text-[#D4D7DD] font-medium whitespace-nowrap">{activeMeta.short}</span>
        <span className="font-mono font-semibold tabular-nums text-white">
          {activeValue.toFixed(2)}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#A1A6B0] transition-transform ${open ? 'rotate-180' : ''}`}
          strokeWidth={1.75}
        />
      </button>

      {/* Popover estilo Al Cambio — centrado en móvil, anclado a la derecha en PC */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.985 }}
            transition={{ duration: 0.16, ease: EASE_EXACT }}
            className="fixed inset-x-3 top-[calc(3.5rem+env(safe-area-inset-top))] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[340px] rounded-2xl border hairline-strong bg-[#17181B] p-4 shadow-[0_16px_48px_rgba(0,0,0,0.65)] z-50 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-[#F4F4F5]">Tasas del día</p>
                <p className="text-[11px] text-[#6C717C]">
                  {ratesUpdatedAt
                    ? `Actualizado ${new Date(ratesUpdatedAt).toLocaleTimeString('es-VE', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`
                    : 'Toca para actualizar en vivo'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-1.5 rounded-lg border hairline bg-[#1E2024] hover:bg-[#24262B] px-2.5 py-1.5 text-[11px] text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
              >
                <RefreshCw
                  className={`h-3 w-3 ${refreshing ? 'animate-spin text-[#2DD4BF]' : ''}`}
                  strokeWidth={1.5}
                />
                Actualizar
              </button>
            </div>

            {/* Las 3 tasas principales intercambiables con 1 clic */}
            <div className="space-y-1.5">
              {(['BCV_USD', 'BINANCE_USDT', 'BCV_EUR'] as const).map((key) => {
                const meta = RATE_META[key];
                const isSelected = activeRateKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => void handleSelectRate(key)}
                    className={`w-full flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#24262B] border-white/[0.14]'
                        : 'bg-[#111214]/60 border-white/[0.06] hover:bg-[#1E2024]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: meta.dotColor }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-[#F4F4F5]">{meta.label}</span>
                          {key === 'BINANCE_USDT' && brechaPct && Number(brechaPct) > 0 && (
                            <span className="font-mono text-[10px] text-[#F0B90B]">
                              +{brechaPct}%
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#6C717C]">{meta.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 pl-2">
                      <div className="text-right">
                        <p className="font-mono text-xs font-medium tabular-nums text-[#F4F4F5]">
                          {rates[key].toFixed(2)}
                        </p>
                        <p className="font-mono text-[10px] text-[#6C717C]">{meta.unit}</p>
                      </div>
                      <span
                        className={`h-4 w-4 rounded-full flex items-center justify-center ${
                          isSelected ? 'text-[#2DD4BF]' : 'text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Tasa manual editable */}
            <form
              onSubmit={handleSaveManual}
              className="pt-2.5 border-t hairline space-y-2"
            >
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-[#A1A6B0]">Tasa manual</label>
                {activeRateKey === 'CUSTOM' && (
                  <span className="text-[10px] text-[#2DD4BF]">Activa</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="decimal"
                  value={manualInput}
                  onChange={(e) => setManualInput(sanitizeDecimalInput(e.target.value))}
                  placeholder="Ej. 950,00"
                  className="flex-1 rounded-[10px] border hairline bg-[#111214] px-3 py-1.5 font-mono text-xs tabular-nums text-[#F4F4F5] outline-none focus:border-[#2DD4BF]/60"
                />
                <button
                  type="submit"
                  className="rounded-[10px] bg-[#F4F4F5] hover:bg-white px-3 py-1.5 text-xs font-medium text-[#111214] transition-colors"
                >
                  Usar
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
