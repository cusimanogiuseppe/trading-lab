import type { Dataset, Settings, Signal, TradePlan } from '../types';
import { computeIndicators, type Indicators } from './indicators';
import { evaluateAt, planAtPrice } from './strategy-engine';

export interface Analysis {
  ind: Indicators;
  signal: Signal;
  /** Piano aggiornato al prezzo corrente; null se non c'e' un setup utilizzabile */
  plan: TradePlan | null;
  stopPassed: boolean;
}

const indicatorCache = new WeakMap<Dataset['candles'], Indicators>();

export function indicatorsFor(data: Dataset): Indicators {
  let ind = indicatorCache.get(data.candles);
  if (!ind) {
    ind = computeIndicators(data.candles);
    indicatorCache.set(data.candles, ind);
  }
  return ind;
}

export function analyze(data: Dataset, settings: Settings): Analysis {
  const ind = indicatorsFor(data);
  const signal = evaluateAt(data.candles, ind, data.candles.length - 1, settings);
  const plan = signal.plan ? planAtPrice(signal.plan, data.lastPrice) : null;
  return { ind, signal, plan, stopPassed: signal.plan !== null && plan === null };
}
