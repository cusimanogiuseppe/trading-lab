import type { Candle, SimTrade } from '../types';
import type { Indicators } from './indicators';
import { computeSize } from './risk-manager';
import { evaluateAt, MIN_CANDLES, targets, type StrategyConfig } from './strategy-engine';
import { closeAtMarket, createTrade, fill, marketFill, stepTrade, unrealized, type Costs } from './trade-simulator';

export interface BacktestConfig extends StrategyConfig, Costs {
  riskPct: number;
  maxLeverage: number;
  capital: number;
  /** Numero di candele finali su cui operare */
  bars: number;
}

export interface BacktestResult {
  trades: SimTrade[];
  equity: { time: number; value: number }[];
  bars: number;
  winRate: number | null;
  /** null senza trade; Infinity senza perdite */
  profitFactor: number | null;
  maxDrawdownPct: number;
  returnPct: number;
  buyHoldPct: number;
  fees: number;
}

/**
 * Il segnale nasce alla chiusura della candela i; l'ordine puo' essere eseguito
 * solo dalla candela i+1. Una posizione alla volta, capitale reinvestito.
 */
export function runBacktest(
  candles: Candle[], ind: Indicators, cfg: BacktestConfig,
): BacktestResult | null {
  const start = Math.max(MIN_CANDLES - 1, candles.length - cfg.bars);
  if (candles.length - start < 20) return null;
  const trades: SimTrade[] = [];
  const equity: BacktestResult['equity'] = [];
  let base = cfg.capital;
  let active: SimTrade | null = null;
  let order: ReturnType<typeof evaluateAt>['plan'] = null;

  const size = (entry: number, stop: number, orderType: 'market' | 'limit') =>
    computeSize({ ...cfg, equity: base, entry, stop, orderType, step: 0 }).qty;

  for (let i = start; i < candles.length; i++) {
    const k = candles[i];
    if (order) {
      const dir = order.side === 'LONG' ? 1 : -1;
      if (order.orderType === 'market') {
        if ((k.open - order.stop) * dir > 0) {
          const qty = size(k.open, order.stop, 'market');
          const price = marketFill(order.side, k.open, cfg);
          const plan = { ...order, entry: price, ...targets(order.side, price, order.stop) };
          if (qty > 0) active = fill(createTrade(plan, qty, k.time), price, k.time, cfg);
        }
      } else {
        const qty = size(order.entry, order.stop, 'limit');
        if (qty > 0) active = createTrade(order, qty, k.time);
      }
      order = null;
    }
    if (active) {
      active = stepTrade(active, k, cfg);
      if (active.status === 'open' && i === candles.length - 1) {
        active = closeAtMarket(active, k.close, k.time, 'Fine dati', cfg);
      }
      if (active.status === 'closed') {
        base += active.realized;
        trades.push(active);
        active = null;
      } else if (active.status === 'expired') {
        active = null;
      }
    }
    equity.push({
      time: k.time,
      value: base + (active ? active.realized + unrealized(active, k.close) : 0),
    });
    if (!active && i < candles.length - 1) order = evaluateAt(candles, ind, i, cfg).plan;
  }

  const wins = trades.filter((t) => t.realized > 0);
  const gross = wins.reduce((s, t) => s + t.realized, 0);
  const lost = -trades.filter((t) => t.realized <= 0).reduce((s, t) => s + t.realized, 0);
  let peak = cfg.capital;
  let dd = 0;
  for (const p of equity) {
    peak = Math.max(peak, p.value);
    dd = Math.max(dd, (peak - p.value) / peak);
  }
  return {
    trades, equity,
    bars: candles.length - start,
    winRate: trades.length ? (100 * wins.length) / trades.length : null,
    profitFactor: trades.length ? (lost > 0 ? gross / lost : Infinity) : null,
    maxDrawdownPct: 100 * dd,
    returnPct: 100 * (base / cfg.capital - 1),
    buyHoldPct: 100 * (candles[candles.length - 1].close / candles[start].close - 1),
    fees: trades.reduce((s, t) => s + t.fees, 0),
  };
}
