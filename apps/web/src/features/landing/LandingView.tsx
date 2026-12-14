import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Banknote,
  CalendarClock,
  CircleDollarSign,
  Coins,
  Download,
  Landmark,
  Monitor,
  Smartphone,
  Split,
  WifiOff,
} from 'lucide-react';
import { EASE_EXACT } from '../../components/MotionPrimitives';

interface LandingViewProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  onStartOffline: () => void;
}

type DemoRateKey = 'BCV' | 'BINANCE' | 'EURO';
type DemoRangeKey = '7D' | 'MONTH' | 'YEAR';

const DEMO_RATES: Record<DemoRateKey, { label: string; rate: number }> = {
  BCV: { label: 'BCV', rate: 50.0 },
  BINANCE: { label: 'Binance', rate: 55.0 },
  EURO: { label: 'Euro', rate: 54.0 },
};

const DEMO_SERIES: Record<
  DemoRangeKey,
  { label: string; income: number; expense: number }[]
> = {
  '7D': [
    { label: 'Lun', income: 68, expense: 34 },
    { label: 'Mar', income: 88, expense: 48 },
    { label: 'Mié', income: 72, expense: 28 },
    { label: 'Jue', income: 56, expense: 42 },
    { label: 'Vie', income: 48, expense: 76 },
    { label: 'Sáb', income: 64, expense: 32 },
    { label: 'Dom', income: 52, expense: 24 },
  ],
  MONTH: [
    { label: '1–7', income: 78, expense: 44 },
    { label: '8–14', income: 62, expense: 52 },
    { label: '15–21', income: 92, expense: 38 },
    { label: '22–28', income: 54, expense: 64 },
    { label: '29–31', income: 40, expense: 22 },
  ],
  YEAR: [
    { label: 'Ene', income: 58, expense: 40 },
    { label: 'Mar', income: 70, expense: 48 },
    { label: 'May', income: 64, expense: 42 },
    { label: 'Jul', income: 82, expense: 55 },
    { label: 'Sep', income: 74, expense: 46 },
    { label: 'Nov', income: 90, expense: 52 },
    { label: 'Dic', income: 86, expense: 60 },
  ],
};

function formatVeNumber(value: number): string {
  return new Intl.NumberFormat('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function LandingView({ onOpenAuth, onStartOffline }: LandingViewProps) {
  const [demoRate, setDemoRate] = useState<DemoRateKey>('BINANCE');
  const [demoRange, setDemoRange] = useState<DemoRangeKey>('7D');

  // Ocultar sección de descargas si el usuario ya abrió Kambio desde el .exe, .apk o PWA instalada
  const isInstalledApp =
    typeof window !== 'undefined' &&
    (Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) ||
      Boolean((window as unknown as { __TAURI__?: unknown }).__TAURI__) ||
      Boolean(
        (
          window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
        ).Capacitor?.isNativePlatform?.()
      ) ||
      Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone));

  const totalUsd = 1480.5;
  const activeRate = DEMO_RATES[demoRate].rate;
  const totalVes = totalUsd * activeRate;
  const bars = DEMO_SERIES[demoRange];

  return (
    <div className="min-h-screen bg-[#111214] text-[#F4F4F5] flex flex-col selection:bg-[#2DD4BF]/25 selection:text-[#F4F4F5]">
      {/* Navbar minimalista */}
      <header className="sticky top-0 z-30 border-b hairline bg-[#111214]/85 backdrop-blur-md safe-top">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="Kambio"
              className="h-8 w-8 rounded-lg border hairline object-cover"
            />
            <span className="text-sm font-semibold tracking-tight text-[#F4F4F5]">Kambio</span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-xs text-[#A1A6B0]">
            <a href="#funciones" className="hover:text-[#F4F4F5] transition-colors">
              Funciones
            </a>
            <a href="#multi-tasa" className="hover:text-[#F4F4F5] transition-colors">
              Multi-tasa
            </a>
            {!isInstalledApp && (
              <a href="#descargar" className="hover:text-[#F4F4F5] transition-colors">
                Descargar
              </a>
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-3 py-1.5 text-xs font-medium text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="rounded-[10px] bg-[#F4F4F5] hover:bg-white px-3.5 py-1.5 text-xs font-medium text-[#111214] transition-colors"
            >
              Empezar gratis
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden min-h-[calc(100svh-3.5rem)] flex flex-col justify-center">
          {/* Iluminación ambiental muy sutil */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[420px]"
            style={{
              background:
                'radial-gradient(640px 260px at 50% 0%, rgba(45, 212, 191, 0.07), transparent 70%)',
            }}
          />

          <div className="relative w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE_EXACT }}
              className="text-center max-w-2xl mx-auto space-y-3.5"
            >
              <div className="inline-flex items-center gap-2 rounded-full border hairline bg-[#17181B] px-3.5 py-1 text-[11px] text-[#A1A6B0]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2DD4BF]" />
                Multi-moneda · Offline-first · Sincronización en tiempo real
              </div>

              <h1 className="text-3xl sm:text-[42px] font-semibold tracking-tight text-[#F4F4F5] leading-[1.1]">
                Control exacto de tus finanzas en USD, USDT y Bs.
              </h1>

              <p className="text-sm sm:text-[15px] text-[#A1A6B0] leading-relaxed max-w-xl mx-auto">
                Organiza tus saldos en Binance, Zinli, Wally, PayPal y bancos nacionales. Registra
                gastos mixtos, deudas y pagos fijos incluso sin conexión.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="rounded-full bg-[#F4F4F5] hover:bg-white px-5 py-2 text-sm font-medium text-[#111214] transition-colors"
                >
                  Crear cuenta gratis
                </motion.button>
                <motion.button
                  whileTap={{ scale: 0.98 }}
                  type="button"
                  onClick={onStartOffline}
                  className="inline-flex items-center gap-2 rounded-full border hairline bg-[#17181B] hover:bg-[#1E2024] px-5 py-2 text-sm font-medium text-[#F4F4F5] transition-colors"
                >
                  Probar modo offline
                  <ArrowRight className="h-4 w-4 text-[#A1A6B0]" strokeWidth={1.6} />
                </motion.button>
              </div>
            </motion.div>

            {/* Vista previa interactiva del Dashboard */}
            <motion.div
              id="multi-tasa"
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.08, ease: EASE_EXACT }}
              className="mt-7 sm:mt-8 scroll-mt-20 rounded-2xl border hairline bg-[#17181B] p-5 sm:p-6 shadow-[0_24px_80px_rgba(0,0,0,0.55)] space-y-5"
            >
              {/* Encabezado interactivo del preview */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[#A1A6B0]">Saldo total consolidado</p>
                  <p className="mt-0.5 font-mono text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight text-[#F4F4F5]">
                    $ {formatVeNumber(totalUsd)}
                  </p>
                  <p className="mt-0.5 font-mono text-xs tabular-nums text-[#6C717C]">
                    Bs. {formatVeNumber(totalVes)} · Tasa {DEMO_RATES[demoRate].label}{' '}
                    {activeRate.toFixed(2)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Selector de tasa interactivo */}
                  <div className="inline-flex rounded-lg border hairline bg-[#111214] p-0.5 text-[11px] font-medium">
                    {(['BCV', 'BINANCE', 'EURO'] as const).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDemoRate(key)}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          demoRate === key
                            ? 'bg-[#24262B] text-[#F4F4F5]'
                            : 'text-[#6C717C] hover:text-[#A1A6B0]'
                        }`}
                      >
                        {DEMO_RATES[key].label}
                      </button>
                    ))}
                  </div>

                  {/* Selector de periodo interactivo */}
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
                        onClick={() => setDemoRange(key)}
                        className={`rounded-md px-2.5 py-1 transition-colors ${
                          demoRange === key
                            ? 'bg-[#24262B] text-[#F4F4F5]'
                            : 'text-[#6C717C] hover:text-[#A1A6B0]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Gráfico de barras interactivo */}
              <div className="pt-1">
                <div className="relative h-36 sm:h-44 flex items-end justify-between gap-2 sm:gap-4 px-2 sm:px-6 border-b hairline">
                  {/* Líneas guía horizontales sutiles */}
                  <div className="pointer-events-none absolute inset-x-0 top-1/4 border-t border-white/[0.04]" />
                  <div className="pointer-events-none absolute inset-x-0 top-2/4 border-t border-white/[0.04]" />
                  <div className="pointer-events-none absolute inset-x-0 top-3/4 border-t border-white/[0.04]" />

                  {bars.map((item) => (
                    <div
                      key={`${demoRange}-${item.label}`}
                      className="relative z-10 flex-1 flex flex-col items-center justify-end h-full"
                    >
                      <div className="flex items-end justify-center gap-1.5 h-full w-full pb-2">
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${item.income}%` }}
                          transition={{ duration: 0.35, ease: EASE_EXACT }}
                          className="w-3 sm:w-5 rounded-t-[5px] bg-[#2DD4BF]"
                        />
                        <motion.div
                          initial={{ height: 0 }}
                          animate={{ height: `${item.expense}%` }}
                          transition={{ duration: 0.35, delay: 0.04, ease: EASE_EXACT }}
                          className="w-3 sm:w-5 rounded-t-[5px] bg-[#3F434D]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-2 sm:gap-4 px-2 sm:px-6 pt-2">
                  {bars.map((item) => (
                    <span
                      key={item.label}
                      className="flex-1 text-center font-mono text-[11px] text-[#6C717C]"
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>

              {/* 3 tarjetas de cuentas estilo Opción B */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div
                  className="relative overflow-hidden rounded-xl border hairline bg-[#111214]/90 p-4 space-y-2"
                  style={{
                    backgroundImage:
                      'radial-gradient(160px circle at 0% 0%, rgba(245, 158, 11, 0.08), transparent 65%)',
                  }}
                >
                  <div className="absolute inset-x-0 top-0 h-[2px] bg-[#F59E0B]/80" />
                  <div className="flex items-center gap-2">
                    <Coins className="h-3.5 w-3.5 text-[#F59E0B]" strokeWidth={1.6} />
                    <span className="text-xs font-medium text-[#A1A6B0]">Binance</span>
                  </div>
                  <p className="font-mono text-base sm:text-lg font-medium tabular-nums text-[#F4F4F5]">
                    820,50 USDT
                  </p>
                  <p className="text-[11px] text-[#6C717C]">Equivalencia 1 USDT = $ 1,00</p>
                </div>

                <div
                  className="relative overflow-hidden rounded-xl border hairline bg-[#111214]/90 p-4 space-y-2"
                  style={{
                    backgroundImage:
                      'radial-gradient(160px circle at 0% 0%, rgba(225, 29, 72, 0.08), transparent 65%)',
                  }}
                >
                  <div className="absolute inset-x-0 top-0 h-[2px] bg-[#E11D48]/80" />
                  <div className="flex items-center gap-2">
                    <Landmark className="h-3.5 w-3.5 text-[#E11D48]" strokeWidth={1.6} />
                    <span className="text-xs font-medium text-[#A1A6B0]">Banco de Venezuela</span>
                  </div>
                  <p className="font-mono text-base sm:text-lg font-medium tabular-nums text-[#F4F4F5]">
                    Bs. 33.000,00
                  </p>
                  <p className="text-[11px] text-[#6C717C]">
                    $ {formatVeNumber(33000 / activeRate)} · Tasa {DEMO_RATES[demoRate].label}
                  </p>
                </div>

                <div
                  className="relative overflow-hidden rounded-xl border hairline bg-[#111214]/90 p-4 space-y-2"
                  style={{
                    backgroundImage:
                      'radial-gradient(160px circle at 0% 0%, rgba(16, 185, 129, 0.08), transparent 65%)',
                  }}
                >
                  <div className="absolute inset-x-0 top-0 h-[2px] bg-[#10B981]/80" />
                  <div className="flex items-center gap-2">
                    <Banknote className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={1.6} />
                    <span className="text-xs font-medium text-[#A1A6B0]">Efectivo USD</span>
                  </div>
                  <p className="font-mono text-base sm:text-lg font-medium tabular-nums text-[#F4F4F5]">
                    $ 330,00
                  </p>
                  <p className="text-[11px] text-[#6C717C]">Caja física disponible</p>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Bento de 4 funciones clave */}
        <section id="funciones" className="scroll-mt-14 border-t hairline py-16 sm:py-20">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="text-center max-w-xl mx-auto space-y-2">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F4F5]">
                Diseñada para cómo realmente manejas tu dinero
              </h2>
              <p className="text-sm text-[#A1A6B0]">
                Herramientas pensadas para economías multi-moneda sin hojas de cálculo complicadas.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border hairline bg-[#17181B] p-6 space-y-3">
                <div className="h-9 w-9 rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 flex items-center justify-center text-[#2DD4BF]">
                  <CircleDollarSign className="h-4 w-4" strokeWidth={1.6} />
                </div>
                <h3 className="text-base font-medium text-[#F4F4F5]">Multi-moneda real</h3>
                <p className="text-xs sm:text-sm text-[#A1A6B0] leading-relaxed">
                  Lleva USD, USDT (1:1), bolívares y euros juntos con tasa BCV, Binance o
                  personalizada. Convierte al instante sin calculadora.
                </p>
              </div>

              <div className="rounded-2xl border hairline bg-[#17181B] p-6 space-y-3">
                <div className="h-9 w-9 rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 flex items-center justify-center text-[#2DD4BF]">
                  <Split className="h-4 w-4" strokeWidth={1.6} />
                </div>
                <h3 className="text-base font-medium text-[#F4F4F5]">Pagos mixtos en 2 cuentas</h3>
                <p className="text-xs sm:text-sm text-[#A1A6B0] leading-relaxed">
                  ¿Pagaste mitad en bolívares y mitad en USDT o efectivo? Divide el gasto en un solo
                  paso con validación de saldo disponible.
                </p>
              </div>

              <div className="rounded-2xl border hairline bg-[#17181B] p-6 space-y-3">
                <div className="h-9 w-9 rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 flex items-center justify-center text-[#2DD4BF]">
                  <CalendarClock className="h-4 w-4" strokeWidth={1.6} />
                </div>
                <h3 className="text-base font-medium text-[#F4F4F5]">Deudas y gastos fijos</h3>
                <p className="text-xs sm:text-sm text-[#A1A6B0] leading-relaxed">
                  Controla cuotas, préstamos y servicios mensuales con abonos en cualquier moneda,
                  alertas de vencimiento y reversión automática si borras un pago.
                </p>
              </div>

              <div
                id="offline"
                className="scroll-mt-20 rounded-2xl border hairline bg-[#17181B] p-6 space-y-3"
              >
                <div className="h-9 w-9 rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 flex items-center justify-center text-[#2DD4BF]">
                  <WifiOff className="h-4 w-4" strokeWidth={1.6} />
                </div>
                <h3 className="text-base font-medium text-[#F4F4F5]">Funciona sin internet</h3>
                <p className="text-xs sm:text-sm text-[#A1A6B0] leading-relaxed">
                  Guardado instantáneo en tu dispositivo (IndexedDB) y sincronización automática con
                  tu cuenta en la nube apenas vuelve la conexión.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Descargar en tus dispositivos (solo visible en navegador web) */}
        {!isInstalledApp && (
        <section id="descargar" className="border-t hairline py-16 sm:py-20">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="text-center max-w-xl mx-auto space-y-2">
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F4F5]">
                Lleva Kambio en todos tus dispositivos
              </h2>
              <p className="text-sm text-[#A1A6B0]">
                Instálala en Windows, Android o iPhone y mantén tus cuentas sincronizadas con el
                mismo correo.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Windows */}
              <div className="rounded-2xl border hairline bg-[#17181B] p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="h-10 w-10 rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 flex items-center justify-center text-[#2DD4BF]">
                    <Monitor className="h-5 w-5" strokeWidth={1.6} />
                  </div>
                  <div>
                    <h3 className="text-base font-medium text-[#F4F4F5]">Windows</h3>
                    <p className="text-xs text-[#A1A6B0] mt-1 leading-relaxed">
                      App nativa de escritorio ultraligera (1.8 MB). Corre rápido y consume casi
                      cero RAM.
                    </p>
                  </div>
                </div>
                <a
                  href="https://github.com/JOSS29YTS/app-gasto/releases/latest/download/Kambio_1.0.0_x64-setup.exe"
                  className="inline-flex items-center justify-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 px-4 text-xs font-medium text-[#111214] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Descargar .exe (v1.0.0)
                </a>
              </div>

              {/* Android */}
              <div className="rounded-2xl border hairline bg-[#17181B] p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="h-10 w-10 rounded-xl border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 flex items-center justify-center text-[#2DD4BF]">
                    <Smartphone className="h-5 w-5" strokeWidth={1.6} />
                  </div>
                  <div>
                    <h3 className="text-base font-medium text-[#F4F4F5]">Android</h3>
                    <p className="text-xs text-[#A1A6B0] mt-1 leading-relaxed">
                      Instalador APK directo (8.5 MB) con almacenamiento offline y sincronización
                      en tiempo real.
                    </p>
                  </div>
                </div>
                <a
                  href="https://github.com/JOSS29YTS/app-gasto/releases/latest/download/Kambio-Android.apk"
                  className="inline-flex items-center justify-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white py-2.5 px-4 text-xs font-medium text-[#111214] transition-colors"
                >
                  <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Descargar .apk (v1.0.0)
                </a>
              </div>

              {/* iOS Safari */}
              <div className="rounded-2xl border hairline bg-[#17181B] p-6 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="h-10 w-10 rounded-xl border border-white/10 bg-[#1E2024] flex items-center justify-center text-[#F4F4F5]">
                    <Smartphone className="h-5 w-5" strokeWidth={1.6} />
                  </div>
                  <div>
                    <h3 className="text-base font-medium text-[#F4F4F5]">iPhone y iPad</h3>
                    <p className="text-xs text-[#A1A6B0] mt-1 leading-relaxed">
                      Ábrela en <strong className="text-[#F4F4F5]">Safari</strong>, pulsa{' '}
                      <strong className="text-[#F4F4F5]">Compartir</strong> y elige{' '}
                      <strong className="text-[#F4F4F5]">Agregar a pantalla de inicio</strong>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register')}
                  className="inline-flex items-center justify-center gap-2 rounded-[10px] border hairline bg-[#111214] hover:bg-[#1E2024] py-2.5 px-4 text-xs font-medium text-[#F4F4F5] transition-colors"
                >
                  Empezar en Safari
                  <ArrowRight className="h-3.5 w-3.5 text-[#A1A6B0]" strokeWidth={1.6} />
                </button>
              </div>
            </div>
          </div>
        </section>
        )}

        {/* CTA final */}
        <section className="border-t hairline py-16 sm:py-20">
          <div className="max-w-xl mx-auto px-4 sm:px-6 text-center space-y-5">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F4F4F5]">
              Empieza a ordenar tus cuentas hoy
            </h2>
            <p className="text-sm text-[#A1A6B0]">
              Crea tu cuenta gratis en segundos o pruébala localmente sin registro.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={() => onOpenAuth('register')}
                className="rounded-full bg-[#F4F4F5] hover:bg-white px-6 py-2.5 text-sm font-medium text-[#111214] transition-colors"
              >
                Crear cuenta gratis
              </motion.button>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="rounded-full border hairline bg-[#17181B] hover:bg-[#1E2024] px-5 py-2.5 text-sm font-medium text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
              >
                Ya tengo cuenta
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer minimalista */}
      <footer className="border-t hairline py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[#6C717C]">
          <div className="flex items-center gap-2">
            <img
              src="/logo.png"
              alt="Kambio"
              className="h-6 w-6 rounded-md border hairline object-cover"
            />
            <span className="font-medium text-[#A1A6B0]">Kambio</span>
            <span>· © {new Date().getFullYear()}</span>
          </div>
          <div className="flex items-center gap-5">
            <a href="#funciones" className="hover:text-[#F4F4F5] transition-colors">
              Funciones
            </a>
            {!isInstalledApp && (
              <a href="#descargar" className="hover:text-[#F4F4F5] transition-colors">
                Descargar
              </a>
            )}
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-[#F4F4F5] transition-colors"
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={onStartOffline}
              className="hover:text-[#F4F4F5] transition-colors"
            >
              Modo offline
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
