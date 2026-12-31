import type { Candle, Currency, Timeframe } from '../types';
import { DataError, getJson } from './http';

// Il secondo host e' quello che Binance documenta per i soli dati di mercato pubblici.
const HOSTS = ['https://api.binance.com', 'https://data-api.binance.vision'];

const QUOTES: Record<string, Currency> = { USDT: 'USD', USDC: 'USD', FDUSD: 'USD', EUR: 'EUR' };

/** Valuta di quotazione di una coppia, oppure null se non gestita. */
export function pairQuote(symbol: string): Currency | null {
  const q = Object.keys(QUOTES).find((k) => symbol.endsWith(k) && symbol.length > k.length);
  return q ? QUOTES[q] : null;
}

export async function fetchKlines(symbol: string, interval: Timeframe, limit = 1000): Promise<Candle[]> {
  let lastError: unknown;
  for (const host of HOSTS) {
    try {
      const { status, body } = await getJson(
        `${host}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`,
        'Binance',
      );
      if (status === 451 || status === 403) {
        throw new DataError('Binance non fornisce il servizio dalla tua posizione o rete.');
      }
      if (status === 429 || status === 418) {
        throw new DataError('Binance: troppe richieste, riprova tra qualche minuto.');
      }
      if (status >= 500) throw new DataError(`Binance: errore del server (HTTP ${status}).`, true);
      if (!Array.isArray(body)) {
        const e = body as { code?: number; msg?: string };
        throw new DataError(e.code === -1121 ? `Coppia ${symbol} inesistente su Binance.` : `Binance: ${e.msg ?? 'risposta non valida'}`);
      }
      const candles = (body as unknown[][]).map((r) => ({
        time: Math.floor(Number(r[0]) / 1000),
        open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]),
        volume: Number(r[5]),
      }));
      if (!candles.length || candles.some((c) => !(c.close > 0))) {
        throw new DataError(`Binance: nessun dato valido per ${symbol}.`);
      }
      return candles;
    } catch (e) {
      lastError = e;
      if (!(e instanceof DataError) || !e.retryable) throw e;
    }
  }
  throw lastError;
}

/** Dollari per euro, approssimati con la coppia EURUSDT. */
export async function fetchEurUsd(): Promise<number> {
  const k = await fetchKlines('EURUSDT', '1h', 1);
  return k[0].close;
}
