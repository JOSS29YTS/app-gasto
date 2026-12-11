import { useAppStore } from '../store/useAppStore';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';

export interface LiveRatesResponse {
  bcvUsd: number | null;
  bcvEur: number | null;
  binanceUsdt: number | null;
  updatedAt: string;
}

function round2(val: unknown): number | null {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

async function fetchJson<T>(url: string, timeoutMs = 5000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Trae las 3 tasas del día (Dólar BCV, Euro BCV y Binance P2P USDT).
 * Primero intenta a través del backend propio (con caché), y si el backend
 * está apagado o en modo local puro, consulta directamente las APIs públicas.
 */
export async function refreshLiveRates(force = false): Promise<LiveRatesResponse | null> {
  if (!navigator.onLine) return null;

  // 1. Intentar desde nuestro backend Fastify
  const fromApi = await fetchJson<LiveRatesResponse>(
    `${API_URL}/api/v1/rates/live${force ? '?force=1' : ''}`,
    4500
  );

  if (fromApi && (fromApi.bcvUsd || fromApi.bcvEur || fromApi.binanceUsdt)) {
    useAppStore.getState().applyLiveRates(fromApi);
    return fromApi;
  }

  // 2. Fallback directo desde el cliente (funciona sin backend corriendo)
  const [dolares, euro, usdt] = await Promise.all([
    fetchJson<Array<{ fuente?: string; promedio?: number }>>(
      'https://ve.dolarapi.com/v1/dolares'
    ),
    fetchJson<{ promedio?: number }>('https://ve.dolarapi.com/v1/euros/oficial'),
    fetchJson<{
      data?: {
        binance?: { buy_rate?: number; sell_rate?: number };
        bcv?: { rate?: number };
      };
    }>('https://www.usdt.com.ve/api/v1/rates/current'),
  ]);

  const oficial = dolares?.find((d) => d.fuente === 'oficial');
  const paralelo = dolares?.find((d) => d.fuente === 'paralelo');

  const bcvUsd = round2(oficial?.promedio) ?? round2(usdt?.data?.bcv?.rate);
  const bcvEur = round2(euro?.promedio);

  const buy = round2(usdt?.data?.binance?.buy_rate);
  const sell = round2(usdt?.data?.binance?.sell_rate);
  const binanceUsdt =
    (buy && sell ? round2((buy + sell) / 2) : buy ?? sell) ?? round2(paralelo?.promedio);

  if (!bcvUsd && !bcvEur && !binanceUsdt) return null;

  const fallbackResult: LiveRatesResponse = {
    bcvUsd,
    bcvEur,
    binanceUsdt,
    updatedAt: new Date().toISOString(),
  };

  useAppStore.getState().applyLiveRates(fallbackResult);
  return fallbackResult;
}
