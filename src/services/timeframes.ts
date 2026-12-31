import type { Candle, Timeframe } from '../types';

export const TF_SECONDS: Record<Timeframe, number> = { '1h': 3600, '4h': 14400, '1d': 86400 };
export const TF_LABEL: Record<Timeframe, string> = { '1h': '1 ora', '4h': '4 ore', '1d': '1 giorno' };

export function tfLabel(seconds: number): string {
  const known = (Object.keys(TF_SECONDS) as Timeframe[]).find((k) => TF_SECONDS[k] === seconds);
  if (known) return TF_LABEL[known];
  if (seconds >= 86400) return `${Math.round(seconds / 86400)} giorni`;
  return seconds >= 3600 ? `${Math.round(seconds / 3600)} ore` : `${Math.round(seconds / 60)} minuti`;
}

/** Separa l'ultima candela se e' ancora in formazione. */
export function splitLive(all: Candle[], tfSeconds: number, now = Date.now()) {
  const last = all[all.length - 1];
  const forming = last !== undefined && (last.time + tfSeconds) * 1000 > now;
  return { candles: forming ? all.slice(0, -1) : all, live: forming ? last : null };
}
