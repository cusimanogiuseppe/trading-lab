import type { Candle, SimTrade, TradeExit, TradePlan } from '../types';

export interface Costs { feePct: number; slippagePct: number }

/** Candele di validita' di un ordine limite non eseguito. */
export const LIMIT_VALID_BARS = 3;
/** Quota della posizione chiusa al TP1. */
export const TP1_FRACTION = 0.5;

export function createTrade(plan: TradePlan, qty: number, time: number): SimTrade {
  return {
    side: plan.side, status: 'pending', orderType: plan.orderType,
    createdAt: time, openedAt: null, closedAt: null,
    entry: plan.entry, qty, remaining: qty,
    initialStop: plan.stop, stop: plan.stop, tp1: plan.tp1, tp2: plan.tp2,
    tp1Done: false, barsPending: 0, realized: 0, fees: 0, exits: [],
  };
}

const direction = (t: SimTrade) => (t.side === 'LONG' ? 1 : -1);

/** Prezzo di un ordine a mercato in ingresso, slippage incluso. */
export const marketFill = (side: SimTrade['side'], price: number, c: Costs) =>
  price * (1 + ((side === 'LONG' ? 1 : -1) * c.slippagePct) / 100);

export function fill<T extends SimTrade>(t: T, price: number, time: number, c: Costs): T {
  const fee = (price * t.qty * c.feePct) / 100;
  return { ...t, status: 'open', entry: price, openedAt: time, fees: t.fees + fee, realized: t.realized - fee };
}

export function exitTrade<T extends SimTrade>(
  t: T, qty: number, price: number, time: number, reason: TradeExit['reason'], c: Costs,
): T {
  const fee = (price * qty * c.feePct) / 100;
  const remaining = t.remaining - qty;
  const done = remaining <= t.qty * 1e-9;
  return {
    ...t,
    remaining: done ? 0 : remaining,
    fees: t.fees + fee,
    realized: t.realized + (price - t.entry) * direction(t) * qty - fee,
    status: done ? 'closed' : t.status,
    closedAt: done ? time : null,
    exits: [...t.exits, { time, price, qty, reason }],
  };
}

export function closeAtMarket<T extends SimTrade>(
  t: T, price: number, time: number, reason: TradeExit['reason'], c: Costs,
): T {
  const p = price * (1 - (direction(t) * c.slippagePct) / 100);
  return exitTrade(t, t.remaining, p, time, reason, c);
}

export const unrealized = (t: SimTrade, price: number) =>
  t.status === 'open' ? (price - t.entry) * direction(t) * t.remaining : 0;

/** Risultato in multipli del rischio iniziale (prezzo di ingresso - stop). */
export function rMultiple(t: SimTrade, openPnl = 0): number {
  const risk = Math.abs(t.entry - t.initialStop) * t.qty;
  return risk > 0 ? (t.realized + openPnl) / risk : 0;
}

/**
 * Avanza il trade di una candela. Usata sia dal backtest sia dal paper trading.
 * Dentro la candela l'ordine dei prezzi e' ignoto, quindi vale sempre l'ipotesi peggiore:
 *  - se stop e target sono entrambi nella candela, scatta prima lo stop;
 *  - nella candela in cui si esegue un ordine limite, i target non contano;
 *  - con un gap oltre lo stop si esce al prezzo di apertura, non allo stop.
 */
export function stepTrade<T extends SimTrade>(trade: T, k: Candle, c: Costs): T {
  let t = trade;
  if (t.status === 'closed' || t.status === 'expired') return t;
  const dir = direction(t);
  const adverse = dir === 1 ? k.low : k.high;
  const favorable = dir === 1 ? k.high : k.low;
  let reference = k.open;
  let justFilled = false;

  if (t.status === 'pending') {
    if ((adverse - t.entry) * dir > 0) {
      const bars = t.barsPending + 1;
      return bars >= LIMIT_VALID_BARS
        ? { ...t, barsPending: bars, status: 'expired', closedAt: k.time }
        : { ...t, barsPending: bars };
    }
    const price = dir === 1 ? Math.min(k.open, t.entry) : Math.max(k.open, t.entry);
    t = fill(t, price, k.time, c);
    reference = price;
    justFilled = true;
  }

  if ((adverse - t.stop) * dir <= 0) {
    const gapped = (reference - t.stop) * dir < 0;
    return closeAtMarket(t, gapped ? reference : t.stop, k.time, t.tp1Done ? 'Breakeven' : 'Stop loss', c);
  }
  if (justFilled) return t;

  if (!t.tp1Done && (favorable - t.tp1) * dir >= 0) {
    t = exitTrade(t, t.qty * TP1_FRACTION, t.tp1, k.time, 'TP1', c);
    t = { ...t, tp1Done: true, stop: t.entry };
  }
  if (t.tp1Done && (favorable - t.tp2) * dir >= 0) {
    t = exitTrade(t, t.remaining, t.tp2, k.time, 'TP2', c);
  }
  return t;
}
