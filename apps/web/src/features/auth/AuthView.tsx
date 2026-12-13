import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Wallet,
  Cloud,
  WifiOff,
  ArrowRight,
  ArrowLeft,
  Loader2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  CheckCircle2,
} from 'lucide-react';
import { authApi } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { seedDefaultCategoriesIfNeeded } from '../../db/database';
import { syncNow } from '../../db/syncEngine';
import { EASE_EXACT } from '../../components/MotionPrimitives';

type AuthMode = 'login' | 'register' | 'forgot-request' | 'forgot-verify';

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  onBack?: () => void;
}

export function AuthView({ initialMode = 'login', onBack }: AuthViewProps = {}) {
  const [authMode, setAuthMode] = useState<AuthMode>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isRegister = authMode === 'register';
  const isForgot = authMode === 'forgot-request' || authMode === 'forgot-verify';

  const setSession = useAppStore((s) => s.setSession);
  const enterLocalMode = useAppStore((s) => s.enterLocalMode);

  function switchMode(next: AuthMode) {
    setAuthMode(next);
    setError(null);
    setNotice(null);
    setShowPassword(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = isRegister
        ? await authApi.register({ email, password, fullName })
        : await authApi.login({
            email,
            password,
            deviceInfo: navigator.userAgent.slice(0, 100),
          });

      setSession(res.user, res.accessToken, res.refreshToken);
      await syncNow();
      await seedDefaultCategoriesIfNeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo conectar con el servidor');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestResetCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await authApi.forgotPassword(email);
      setNotice(res.message);
      setResetCode('');
      setNewPassword('');
      setAuthMode('forgot-verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el código');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await authApi.resetPassword({
        email,
        code: resetCode.trim(),
        newPassword,
      });
      setPassword('');
      setResetCode('');
      setNewPassword('');
      setShowPassword(false);
      setAuthMode('login');
      setNotice('Contraseña actualizada. Ya puedes iniciar sesión.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo restablecer la contraseña');
    } finally {
      setLoading(false);
    }
  }

  async function handleLocalMode() {
    await seedDefaultCategoriesIfNeeded();
    enterLocalMode('Cuenta local');
  }

  return (
    <div className="min-h-screen bg-[#111214] grid lg:grid-cols-2">
      {/* Columna izquierda: identidad y vista previa real del producto */}
      <div className="hidden lg:flex flex-col justify-between border-r hairline p-12 bg-[#141518]">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[#1E2024] border hairline flex items-center justify-center text-[#2DD4BF]">
            <Wallet className="h-4 w-4" strokeWidth={1.5} />
          </div>
          <span className="text-sm font-semibold text-[#F4F4F5]">App Gasto</span>
        </div>

        <div className="mx-auto w-full max-w-md space-y-8">
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight text-[#F4F4F5] leading-snug">
              Control exacto de tus cuentas, tarjetas y deudas en USD y Bs.
            </h1>
            <p className="text-sm text-[#A1A6B0] leading-relaxed">
              Registra tus saldos en Binance, Zinli, Wally, PayPal y bancos nacionales incluso sin
              conexión. Tus datos se sincronizan automáticamente al volver a estar en línea.
            </p>
          </div>

          {/* Vista previa calmada del libro contable */}
          <div className="rounded-2xl border hairline bg-[#17181B] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#A1A6B0]">Balance consolidado</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#A1A6B0]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#2DD4BF]" />
                50.00 Bs./$
              </span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-2xl font-medium tabular-nums text-[#F4F4F5]">
                $ 1.480,50
              </span>
              <span className="font-mono text-xs tabular-nums text-[#6C717C]">
                Bs. 74.025,00
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-3 border-t hairline text-xs">
              <div>
                <p className="text-[#6C717C]">Binance</p>
                <p className="font-mono tabular-nums text-[#F4F4F5] mt-0.5">820,00 USDT</p>
              </div>
              <div>
                <p className="text-[#6C717C]">Zinli</p>
                <p className="font-mono tabular-nums text-[#F4F4F5] mt-0.5">$ 340,50</p>
              </div>
              <div>
                <p className="text-[#6C717C]">BDV</p>
                <p className="font-mono tabular-nums text-[#F4F4F5] mt-0.5">Bs. 16.000,00</p>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-[#6C717C]">
          Sincronización multiusuario • Almacenamiento offline IndexedDB
        </p>
      </div>

      {/* Columna derecha: formulario */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE_EXACT }}
          className="w-full max-w-sm space-y-6"
        >
          <div className="space-y-1.5">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 text-xs text-[#6C717C] hover:text-[#F4F4F5] transition-colors mb-3"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Volver al inicio
              </button>
            )}
            <div className="flex items-center gap-2 lg:hidden mb-4">
              <div className="h-8 w-8 rounded-lg bg-[#1E2024] border hairline flex items-center justify-center text-[#2DD4BF]">
                <Wallet className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <span className="text-sm font-semibold text-[#F4F4F5]">App Gasto</span>
            </div>
            <h2 className="text-xl font-semibold text-[#F4F4F5]">
              {authMode === 'register'
                ? 'Crear cuenta'
                : authMode === 'forgot-request'
                  ? 'Recuperar contraseña'
                  : authMode === 'forgot-verify'
                    ? 'Ingresa tu código'
                    : 'Iniciar sesión'}
            </h2>
            <p className="text-xs text-[#A1A6B0]">
              {authMode === 'register'
                ? 'Sincroniza tus finanzas entre web, escritorio y teléfono'
                : authMode === 'forgot-request'
                  ? 'Te enviaremos un código de 6 dígitos a tu correo para crear una nueva contraseña'
                  : authMode === 'forgot-verify'
                    ? `Revisa tu correo (${email}) e ingresa el código de 6 dígitos`
                    : 'Ingresa para sincronizar tus cuentas y movimientos'}
            </p>
          </div>

          {!isForgot && (
            /* Selector modo */
            <div className="relative grid grid-cols-2 rounded-xl bg-[#17181B] border hairline p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`relative z-10 rounded-lg py-2 transition-colors ${
                  !isRegister ? 'text-[#F4F4F5]' : 'text-[#6C717C] hover:text-[#A1A6B0]'
                }`}
              >
                {!isRegister && (
                  <motion.div
                    layoutId="auth-tab"
                    transition={{ duration: 0.2, ease: EASE_EXACT }}
                    className="absolute inset-0 rounded-lg bg-[#24262B] border hairline -z-10"
                  />
                )}
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`relative z-10 rounded-lg py-2 transition-colors ${
                  isRegister ? 'text-[#F4F4F5]' : 'text-[#6C717C] hover:text-[#A1A6B0]'
                }`}
              >
                {isRegister && (
                  <motion.div
                    layoutId="auth-tab"
                    transition={{ duration: 0.2, ease: EASE_EXACT }}
                    className="absolute inset-0 rounded-lg bg-[#24262B] border hairline -z-10"
                  />
                )}
                Crear cuenta
              </button>
            </div>
          )}

          {authMode === 'forgot-request' ? (
            <form onSubmit={handleRequestResetCode} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Correo electrónico</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  className="w-full rounded-[10px] border hairline bg-[#17181B] px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] focus:border-[#2DD4BF]/60 outline-none transition-colors"
                />
              </div>

              {error && (
                <div className="rounded-[10px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <motion.button
                whileTap={{ scale: 0.985 }}
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white disabled:opacity-60 py-2.5 text-sm font-medium text-[#111214] transition-colors"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Mail className="h-4 w-4" strokeWidth={1.5} />
                )}
                Enviar código de 6 dígitos
              </motion.button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                Volver a iniciar sesión
              </button>
            </form>
          ) : authMode === 'forgot-verify' ? (
            <form onSubmit={handleResetPassword} className="space-y-4">
              {notice && (
                <div className="rounded-[10px] border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 px-3.5 py-2.5 text-xs text-[#2DD4BF] flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
                  <span>{notice}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Código de 6 dígitos</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoComplete="one-time-code"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-[10px] border hairline bg-[#17181B] px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.35em] text-[#F4F4F5] placeholder:text-[#6C717C] focus:border-[#2DD4BF]/60 outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Nueva contraseña</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    className="w-full rounded-[10px] border hairline bg-[#17181B] pl-3.5 pr-10 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] focus:border-[#2DD4BF]/60 outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-[#6C717C] hover:text-[#F4F4F5] transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-[10px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <motion.button
                whileTap={{ scale: 0.985 }}
                type="submit"
                disabled={loading || resetCode.length !== 6}
                className="w-full flex items-center justify-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white disabled:opacity-60 py-2.5 text-sm font-medium text-[#111214] transition-colors"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <KeyRound className="h-4 w-4" strokeWidth={1.5} />
                )}
                Cambiar contraseña
              </motion.button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => switchMode('forgot-request')}
                  className="text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
                >
                  Reenviar código
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Iniciar sesión
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {notice && (
                <div className="rounded-[10px] border border-[#2DD4BF]/25 bg-[#2DD4BF]/10 px-3.5 py-2.5 text-xs text-[#2DD4BF] flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" strokeWidth={1.5} />
                  <span>{notice}</span>
                </div>
              )}

              {isRegister && (
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#A1A6B0]">Nombre</label>
                  <input
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alejandro"
                    className="w-full rounded-[10px] border hairline bg-[#17181B] px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] focus:border-[#2DD4BF]/60 outline-none transition-colors"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs text-[#A1A6B0]">Correo electrónico</label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  className="w-full rounded-[10px] border hairline bg-[#17181B] px-3.5 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] focus:border-[#2DD4BF]/60 outline-none transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block text-xs text-[#A1A6B0]">Contraseña</label>
                  {!isRegister && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot-request')}
                      className="text-xs text-[#2DD4BF] hover:text-[#5EEAD4] transition-colors"
                    >
                      ¿Olvidaste tu contraseña?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={isRegister ? 8 : 1}
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isRegister ? 'Mínimo 8 caracteres' : 'Tu contraseña'}
                    className="w-full rounded-[10px] border hairline bg-[#17181B] pl-3.5 pr-10 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#6C717C] focus:border-[#2DD4BF]/60 outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-[#6C717C] hover:text-[#F4F4F5] transition-colors"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-[10px] border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                  {error}
                </div>
              )}

              <motion.button
                whileTap={{ scale: 0.985 }}
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-[10px] bg-[#F4F4F5] hover:bg-white disabled:opacity-60 py-2.5 text-sm font-medium text-[#111214] transition-colors"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Cloud className="h-4 w-4" strokeWidth={1.5} />
                )}
                {isRegister ? 'Crear cuenta y sincronizar' : 'Entrar'}
              </motion.button>
            </form>
          )}

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t hairline" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-[#111214] px-2.5 text-[#6C717C]">o continúa sin servidor</span>
            </div>
          </div>

          <motion.button
            whileTap={{ scale: 0.985 }}
            type="button"
            onClick={handleLocalMode}
            className="w-full flex items-center justify-center gap-2 rounded-[10px] border hairline bg-[#17181B] hover:bg-[#1E2024] py-2.5 text-sm font-medium text-[#A1A6B0] hover:text-[#F4F4F5] transition-colors"
          >
            <WifiOff className="h-4 w-4" strokeWidth={1.5} />
            Usar modo offline local
            <ArrowRight className="h-4 w-4" strokeWidth={1.5} />
          </motion.button>
        </motion.div>
      </div>
    </div>
  );
}
