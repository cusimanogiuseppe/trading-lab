import type { Asset, Candle, Dataset, Source, Timeframe } from '../types';
import { fetchKlines } from './binance';
import { demoCandles } from './demo';
import { loadCsv, read, write } from './storage';
import { splitLive, TF_SECONDS } from './timeframes';
import { fetchTwelve } from './twelvedata';

const MIN_REFRESH_MS = 15 * 60e3;
const DAILY_BUDGET = 700; // il piano gratuito ne concede 800: resta margine per gli aggiornamenti manuali

/**
 * Ogni quanto aggiornare da soli gli strumenti Twelve Data: 15 minuti, o di piu' se sono
 * tanti, cosi' anche con l'app aperta 24 ore non si supera il limite giornaliero.
 */
export function stockRefreshMs(count: number): number {
  return Math.max(MIN_REFRESH_MS, Math.ceil((count * 86400e3) / DAILY_BUDGET));
}

function dataset(all: Candle[], source: Source, tfSeconds: number, fetchedAt = Date.now()): Dataset {
  const canBeLive = source === 'binance' || source === 'twelvedata';
  const { candles, live } = canBeLive ? splitLive(all, tfSeconds) : { candles: all, live: null };
  const last = live ?? candles[candles.length - 1];
  return { candles, live, lastPrice: last.close, isLive: live !== null, source, tfSeconds, fetchedAt };
}

/** Quale fonte verra' usata: CSV caricato, poi API key, poi demo. Le crypto usano solo Binance. */
export function sourceFor(asset: Asset, twelveKey: string): Source {
  if (asset.market === 'crypto') return 'binance';
  if (loadCsv(asset.id)) return 'csv';
  return twelveKey ? 'twelvedata' : 'demo';
}

/**
 * Carica i dati di uno strumento. Se una fonte reale fallisce l'errore risale:
 * non viene MAI sostituita con dati demo.
 */
export async function loadDataset(asset: Asset, tf: Timeframe, twelveKey: string, force = false): Promise<Dataset> {
  const source = sourceFor(asset, twelveKey);
  const tfSeconds = TF_SECONDS[tf];
  if (source === 'binance') return dataset(await fetchKlines(asset.symbol, tf), source, tfSeconds);
  if (source === 'csv') {
    const csv = loadCsv(asset.id)!;
    return dataset(csv.candles, source, csv.tfSeconds);
  }
  if (source === 'demo') return dataset(demoCandles(asset.symbol, tfSeconds), source, tfSeconds);

  const cacheKey = `cache.${asset.symbol}.${tf}`;
  const cached = read<{ at: number; candles: Candle[] } | null>(cacheKey, null);
  if (!force && cached && Date.now() - cached.at < MIN_REFRESH_MS) {
    return dataset(cached.candles, source, tfSeconds, cached.at);
  }
  const candles = await fetchTwelve(asset.symbol, tf, twelveKey);
  write(cacheKey, { at: Date.now(), candles });
  return dataset(candles, source, tfSeconds);
}
