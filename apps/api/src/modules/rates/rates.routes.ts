import type { FastifyInstance } from 'fastify';

interface LiveRatesPayload {
  bcvUsd: number | null;
  bcvEur: number | null;
  binanceUsdt: number | null;
  updatedAt: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const FORCE_COOLDOWN_MS = 30 * 1000;
let cachedRates: { data: LiveRatesPayload; fetchedAt: number } | null = null;

function round2(val: unknown): number | null {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100) / 100;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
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

async function fetchLiveRates(): Promise<LiveRatesPayload> {
  const [dolares, euro, usdt] = await Promise.all([
    fetchJsonWithTimeout<Array<{ fuente?: string; promedio?: number }>>(
      'https://ve.dolarapi.com/v1/dolares'
    ),
    fetchJsonWithTimeout<{ promedio?: number }>('https://ve.dolarapi.com/v1/euros/oficial'),
    fetchJsonWithTimeout<{
      data?: {
        binance?: { buy_rate?: number; sell_rate?: number };
        bcv?: { rate?: number };
      };
    }>('https://www.usdt.com.ve/api/v1/rates/current'),
  ]);

  const oficialObj = dolares?.find((d) => d.fuente === 'oficial');
  const paraleloObj = dolares?.find((d) => d.fuente === 'paralelo');

  const bcvUsd = round2(oficialObj?.promedio) ?? round2(usdt?.data?.bcv?.rate);
  const bcvEur = round2(euro?.promedio);

  const binanceBuy = round2(usdt?.data?.binance?.buy_rate);
  const binanceSell = round2(usdt?.data?.binance?.sell_rate);
  const binanceAvg =
    binanceBuy && binanceSell ? round2((binanceBuy + binanceSell) / 2) : binanceBuy ?? binanceSell;
  const binanceUsdt = binanceAvg ?? round2(paraleloObj?.promedio);

  return {
    bcvUsd,
    bcvEur,
    binanceUsdt,
    updatedAt: new Date().toISOString(),
  };
}

export async function ratesRoutes(app: FastifyInstance) {
  app.get(
    '/api/v1/rates/live',
    {
      config: {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
        },
      },
    },
    async (request, reply) => {
      const { force } = request.query as { force?: string };
      const now = Date.now();

      const cacheAge = cachedRates ? now - cachedRates.fetchedAt : Infinity;
      const canForce = force === '1' && cacheAge >= FORCE_COOLDOWN_MS;

      if (!canForce && cachedRates && cacheAge < CACHE_TTL_MS) {
        return reply.send(cachedRates.data);
      }

      const data = await fetchLiveRates();
      if (data.bcvUsd || data.bcvEur || data.binanceUsdt) {
        cachedRates = { data, fetchedAt: now };
      }

      return reply.send(cachedRates?.data ?? data);
    }
  );
}
