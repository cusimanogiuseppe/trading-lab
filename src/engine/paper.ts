import type { Candle, Dataset, PaperTrade } from '../types';
import { stepTrade } from './trade-simulator';

/**
 * Aggiorna un trade simulato con le nuove candele chiuse e, se c'e', col prezzo live.
 * Non mescola mai fonti diverse: un trade aperto su dati demo non vede prezzi reali.
 */
export function advancePaperTrade(trade: PaperTrade, data: Dataset): PaperTrade {
  if (trade.status === 'closed' || trade.status === 'expired') return trade;
  if (data.source !== trade.source || data.tfSeconds !== trade.tfSeconds) return trade;
  const costs = { feePct: trade.feePct, slippagePct: trade.slippagePct };
  let t = trade;
  const fresh = data.candles.filter((c) => c.time > trade.lastCandle);
  // Se la prima candela disponibile e' gia' successiva, ne mancano alcune in mezzo.
  if (fresh.length && fresh.length === data.candles.length) t = { ...t, gap: true };
  for (const c of fresh) {
    const next = stepTrade(t, c, costs);
    t = { ...next, lastCandle: c.time };
    if (t.status === 'closed' || t.status === 'expired') return t;
  }
  if (data.isLive && data.live && data.live.time >= t.lastCandle) {
    const p = data.lastPrice;
    const tick: Candle = { time: data.live.time, open: p, high: p, low: p, close: p, volume: null };
    const next = stepTrade(t, tick, costs);
    // Conta solo se e' successo qualcosa: un tick non consuma la validita' dell'ordine.
    if (next.status !== t.status || next.exits.length !== t.exits.length) {
      t = { ...next, lastCandle: data.live.time };
    }
  }
  return t;
}
