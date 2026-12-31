import type { Asset, Candle, PaperTrade, Settings } from '../types';

const PREFIX = 'trading-lab.v1.';

export const DEFAULT_SETTINGS: Settings = {
  currency: 'EUR', initialCapital: 10000, riskPct: 1, maxLeverage: 1, fractionalStocks: false,
  stopMode: 'atr', atrMult: 2, swingLookback: 10, minScore: 70, allowShort: true,
  feePct: 0.1, slippagePct: 0.05, timeframe: '1d',
  eurUsd: null, eurUsdManual: false, twelveDataKey: '',
};

const crypto = (symbol: string, name: string): Asset => ({ id: `crypto:${symbol}`, symbol, name, market: 'crypto', quote: 'USD' });
const stock = (symbol: string, name: string): Asset => ({ id: `stocks:${symbol}`, symbol, name, market: 'stocks', quote: 'USD' });

export const DEFAULT_WATCHLIST: Asset[] = [
  crypto('BTCUSDT', 'Bitcoin'), crypto('ETHUSDT', 'Ethereum'), crypto('SOLUSDT', 'Solana'),
  stock('QQQ', 'ETF Nasdaq 100'), stock('SPY', 'ETF S&P 500'), stock('NVDA', 'Nvidia'), stock('XAUUSD', 'Oro spot'),
];

export function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

/** false se il browser rifiuta il salvataggio (spazio finito o storage bloccato). */
export function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function remove(key: string) {
  try { localStorage.removeItem(PREFIX + key); } catch { /* storage bloccato */ }
}

export interface StoredCsv { fileName: string; tfSeconds: number; rows: (number | null)[][] }

const MAX_CSV_ROWS = 3000;

export function saveCsv(assetId: string, fileName: string, tfSeconds: number, candles: Candle[]): boolean {
  const rows = candles.slice(-MAX_CSV_ROWS).map((c) => [c.time, c.open, c.high, c.low, c.close, c.volume]);
  return write(`csv.${assetId}`, { fileName, tfSeconds, rows } satisfies StoredCsv);
}

export function loadCsv(assetId: string): { fileName: string; tfSeconds: number; candles: Candle[] } | null {
  const s = read<StoredCsv | null>(`csv.${assetId}`, null);
  if (!s) return null;
  return {
    fileName: s.fileName, tfSeconds: s.tfSeconds,
    candles: s.rows.map((r) => ({ time: r[0]!, open: r[1]!, high: r[2]!, low: r[3]!, close: r[4]!, volume: r[5] })),
  };
}

export interface Backup { app: 'trading-lab'; version: 1; settings: Partial<Settings>; watchlist: Asset[]; trades: PaperTrade[] }

/** Il backup non contiene mai la API key. */
export function makeBackup(settings: Settings, watchlist: Asset[], trades: PaperTrade[]): Backup {
  const { twelveDataKey: _omit, ...safe } = settings;
  return { app: 'trading-lab', version: 1, settings: safe, watchlist, trades };
}

export function parseBackup(text: string): Backup {
  const b = JSON.parse(text) as Backup;
  if (b?.app !== 'trading-lab' || b.version !== 1 || !Array.isArray(b.watchlist) || !Array.isArray(b.trades)) {
    throw new Error('Il file non è un backup di Trading Lab.');
  }
  return b;
}
