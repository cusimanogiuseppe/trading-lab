import type { Candle, Timeframe } from '../types';
import { DataError, getJson } from './http';

const INTERVAL: Record<Timeframe, string> = { '1h': '1h', '4h': '4h', '1d': '1day' };
const PER_MINUTE = 8; // limite del piano gratuito
const sent: number[] = [];
let queue: Promise<void> = Promise.resolve();

/** Mette in coda le richieste per restare entro 8 al minuto. */
function slot(): Promise<void> {
  queue = queue.then(async () => {
    while (sent.length && Date.now() - sent[0] > 61000) sent.shift();
    if (sent.length >= PER_MINUTE) {
      await new Promise((r) => setTimeout(r, 61000 - (Date.now() - sent[0])));
      sent.shift();
    }
    sent.push(Date.now());
  });
  return queue;
}

/** XAUUSD -> XAU/USD; i titoli restano invariati. */
export const toTwelveSymbol = (s: string) => (/^(XAU|XAG|EUR|GBP)USD$/.test(s) ? `${s.slice(0, 3)}/USD` : s);

export function parseTwelve(body: unknown): Candle[] {
  const b = body as { status?: string; message?: string; code?: number; values?: Record<string, string>[] };
  if (b.status === 'error' || !Array.isArray(b.values)) {
    if (b.code === 401) throw new DataError('Twelve Data: API key non valida. Controllala nelle Impostazioni.');
    if (b.code === 429) throw new DataError('Twelve Data: limite di richieste raggiunto, riprova più tardi.');
    throw new DataError(`Twelve Data: ${b.message ?? 'risposta non valida'}`);
  }
  return b.values
    .map((v) => ({
      time: Date.parse(v.datetime.length === 10 ? `${v.datetime}T00:00:00Z` : `${v.datetime.replace(' ', 'T')}Z`) / 1000,
      open: Number(v.open), high: Number(v.high), low: Number(v.low), close: Number(v.close),
      volume: v.volume === undefined || v.volume === '' ? null : Number(v.volume),
    }))
    .filter((c) => Number.isFinite(c.time) && c.close > 0)
    .sort((a, b2) => a.time - b2.time);
}

export async function fetchTwelve(symbol: string, tf: Timeframe, key: string): Promise<Candle[]> {
  await slot();
  const q = new URLSearchParams({
    symbol: toTwelveSymbol(symbol), interval: INTERVAL[tf], outputsize: '1000', timezone: 'UTC', apikey: key,
  });
  const { body } = await getJson(`https://api.twelvedata.com/time_series?${q}`, 'Twelve Data');
  const candles = parseTwelve(body);
  if (!candles.length) throw new DataError(`Twelve Data: nessun dato per ${symbol}.`);
  return candles;
}
