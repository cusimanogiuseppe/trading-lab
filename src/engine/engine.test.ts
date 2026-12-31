import { describe, expect, it } from 'vitest';
import { demoCandles } from '../services/demo';
import { DEFAULT_SETTINGS } from '../services/storage';
import type { Candle, Dataset, PaperTrade, TradePlan } from '../types';
import { runBacktest } from './backtest';
import { atr, computeIndicators, ema, relativeVolume, rsi } from './indicators';
import { advancePaperTrade } from './paper';
import { computeSize, fxRate } from './risk-manager';
import { evaluateAt, planAtPrice } from './strategy-engine';
import { createTrade, fill, rMultiple, stepTrade } from './trade-simulator';

const NOW = Date.UTC(2026, 11, 31);
const k = (time: number, open: number, high: number, low: number, close: number, volume: number | null = 1): Candle =>
  ({ time, open, high, low, close, volume });
const free = { feePct: 0, slippagePct: 0 };
const longPlan: TradePlan = { side: 'LONG', orderType: 'market', entry: 100, stop: 90, tp1: 115, tp2: 125, stopNote: '' };
const open = (plan = longPlan, qty = 10, c = free) => fill(createTrade(plan, qty, 0), plan.entry, 0, c);

describe('indicatori', () => {
  it('EMA: valori calcolati a mano', () => {
    expect(ema([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });
  it('RSI: esempio classico di Wilder a 14 periodi', () => {
    const v = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.0];
    const r = rsi(v);
    expect(r[14]).toBeCloseTo(70.46, 1);
    expect(r[15]).toBeCloseTo(66.25, 1);
  });
  it('RSI: solo rialzi = 100, prezzo fermo = 50', () => {
    expect(rsi(Array.from({ length: 20 }, (_, i) => i + 1)).at(-1)).toBe(100);
    expect(rsi(new Array(20).fill(5)).at(-1)).toBe(50);
  });
  it('ATR: considera i gap', () => {
    expect(atr([k(0, 10, 11, 9, 10), k(1, 15, 16, 14, 15), k(2, 15, 16, 14, 15)], 2)[2]).toBe((6 + 2) / 2);
  });
  it('volume relativo: esclude la candela corrente dalla media', () => {
    const c = [...Array.from({ length: 20 }, (_, i) => k(i, 1, 1, 1, 1, 10)), k(20, 1, 1, 1, 1, 30)];
    expect(relativeVolume(c)[20]).toBe(3);
    expect(relativeVolume(c.map((x) => ({ ...x, volume: null })))[20]).toBeNull();
  });
});

describe('risk manager', () => {
  const base = { equity: 10000, riskPct: 1, entry: 100, stop: 95, orderType: 'limit' as const, feePct: 0, slippagePct: 0, maxLeverage: 1, step: 1 };
  it('rischia esattamente il budget', () => {
    expect(computeSize(base)).toMatchObject({ qty: 20, notional: 2000, maxLoss: 100, cappedByCapital: false });
  });
  it('include i costi senza mai superare il budget', () => {
    const r = computeSize({ ...base, orderType: 'market', feePct: 0.1, slippagePct: 0.05 });
    expect(r.qty).toBe(18);
    expect(r.maxLoss).toBeLessThanOrEqual(100);
  });
  it('si ferma al capitale disponibile', () => {
    const r = computeSize({ ...base, stop: 99.9 });
    expect(r.qty).toBe(100);
    expect(r.cappedByCapital).toBe(true);
  });
  it('cambio sconosciuto = null, mai un valore inventato', () => {
    expect(fxRate('USD', 'EUR', null)).toBeNull();
    expect(fxRate('USD', 'EUR', 1.25)).toBe(0.8);
    expect(fxRate('EUR', 'EUR', null)).toBe(1);
  });
});

describe('simulatore di trade', () => {
  it('stop loss = -1R', () => {
    const t = stepTrade(open(), k(1, 99, 100, 89, 95), free);
    expect(t.status).toBe('closed');
    expect(t.realized).toBe(-100);
    expect(rMultiple(t)).toBe(-1);
  });
  it('stop e target nella stessa candela: vince lo stop', () => {
    expect(stepTrade(open(), k(1, 100, 130, 85, 120), free).exits[0].reason).toBe('Stop loss');
  });
  it('gap oltre lo stop: esce in apertura e perde di piu', () => {
    expect(stepTrade(open(), k(1, 80, 85, 78, 84), free).realized).toBe(-200);
  });
  it('TP1 chiude meta e porta lo stop a breakeven', () => {
    let t = stepTrade(open(), k(1, 101, 116, 100, 112), free);
    expect(t).toMatchObject({ remaining: 5, stop: 100, tp1Done: true, realized: 75, status: 'open' });
    t = stepTrade(t, k(2, 110, 111, 99, 100), free);
    expect(t).toMatchObject({ status: 'closed', realized: 75 });
    expect(t.exits[1].reason).toBe('Breakeven');
  });
  it('TP1 e TP2: +2R complessivi', () => {
    expect(rMultiple(stepTrade(open(), k(1, 101, 130, 100, 128), free))).toBe(2);
  });
  it('SHORT speculare', () => {
    const p: TradePlan = { side: 'SHORT', orderType: 'market', entry: 100, stop: 110, tp1: 85, tp2: 75, stopNote: '' };
    expect(rMultiple(stepTrade(open(p), k(1, 99, 101, 74, 76), free))).toBe(2);
    expect(rMultiple(stepTrade(open(p), k(1, 99, 111, 98, 105), free))).toBe(-1);
  });
  it('ordine limite: scade dopo 3 candele, oppure si esegue senza contare i target della stessa candela', () => {
    const p = { ...longPlan, orderType: 'limit' as const };
    let t = createTrade(p, 1, 0);
    for (let i = 1; i <= 3; i++) t = stepTrade(t, k(i, 105, 106, 101, 105), free);
    expect(t.status).toBe('expired');
    const f = stepTrade(createTrade(p, 1, 0), k(1, 102, 130, 99, 128), free);
    expect(f).toMatchObject({ status: 'open', entry: 100, tp1Done: false });
  });
  it('commissioni su ogni eseguito', () => {
    const c = { feePct: 1, slippagePct: 0 };
    const t = stepTrade(open(longPlan, 10, c), k(1, 99, 100, 89, 95), c);
    expect(t.fees).toBeCloseTo(10 + 9);
    expect(t.realized).toBeCloseTo(-119);
  });
});

describe('strategia', () => {
  const candles = demoCandles('TEST', 86400, NOW);
  const ind = computeIndicators(candles);
  const signals = candles.map((_, i) => evaluateAt(candles, ind, i, DEFAULT_SETTINGS));
  it('non usa dati futuri: troncare la serie non cambia i segnali', () => {
    for (let i = 250; i < candles.length; i += 37) {
      const cut = candles.slice(0, i + 1);
      expect(evaluateAt(cut, computeIndicators(cut), i, DEFAULT_SETTINGS)).toEqual(signals[i]);
    }
  });
  it('con meno di 200 candele resta FLAT', () => {
    expect(signals[198].state).toBe('FLAT');
    expect(signals[198].summary).toContain('Dati insufficienti');
  });
  it('livelli coerenti: stop dal lato giusto, TP a 1,5R e 2,5R', () => {
    const act = signals.filter((s) => s.plan);
    expect(act.some((s) => s.state === 'LONG')).toBe(true);
    expect(act.some((s) => s.state === 'SHORT')).toBe(true);
    for (const { plan: p, score } of act) {
      const d = p!.side === 'LONG' ? 1 : -1;
      const r = (p!.entry - p!.stop) * d;
      expect(r).toBeGreaterThan(0);
      expect(((p!.tp1 - p!.entry) * d) / r).toBeCloseTo(1.5);
      expect(((p!.tp2 - p!.entry) * d) / r).toBeCloseTo(2.5);
      expect(score).toBeGreaterThanOrEqual(DEFAULT_SETTINGS.minScore);
    }
  });
  it('stop su swing: sempre tra 0,5 e 4 ATR', () => {
    candles.forEach((_, i) => {
      const s = evaluateAt(candles, ind, i, { ...DEFAULT_SETTINGS, stopMode: 'swing' });
      if (!s.plan) return;
      const d = Math.abs(s.plan.entry - s.plan.stop) / ind.atr14[i]!;
      expect(d).toBeGreaterThan(0.49);
      expect(d).toBeLessThan(4.01);
    });
  });
  it('rifiuta il piano se il prezzo ha gia superato lo stop', () => {
    expect(planAtPrice(longPlan, 89)).toBeNull();
    expect(planAtPrice(longPlan, 102)).toMatchObject({ entry: 102, tp1: 120 });
  });
});

describe('backtest', () => {
  const candles = demoCandles('TEST', 86400, NOW);
  const ind = computeIndicators(candles);
  const cfg = { ...DEFAULT_SETTINGS, capital: 10000, bars: 500 };
  it('la curva finale coincide con la somma dei trade', () => {
    const r = runBacktest(candles, ind, cfg)!;
    expect(r.trades.length).toBeGreaterThan(3);
    const sum = 10000 + r.trades.reduce((s, t) => s + t.realized, 0);
    expect(r.equity.at(-1)!.value).toBeCloseTo(sum, 6);
    expect(r.returnPct).toBeCloseTo((sum / 10000 - 1) * 100, 6);
  });
  it('costi piu alti = risultato peggiore', () => {
    const a = runBacktest(candles, ind, { ...cfg, feePct: 0, slippagePct: 0 })!;
    const b = runBacktest(candles, ind, { ...cfg, feePct: 0.5, slippagePct: 0.3 })!;
    expect(b.returnPct).toBeLessThan(a.returnPct);
  });
  it('senza gap nessuna perdita supera il rischio scelto', () => {
    const r = runBacktest(candles, ind, cfg)!;
    for (const t of r.trades) expect(rMultiple(t)).toBeGreaterThan(-1.2);
  });
  it('dati insufficienti = null', () => {
    expect(runBacktest(candles.slice(0, 205), computeIndicators(candles.slice(0, 205)), cfg)).toBeNull();
  });
});

describe('paper trading', () => {
  const data = (candles: Candle[], extra: Partial<Dataset> = {}): Dataset =>
    ({ candles, live: null, lastPrice: 100, isLive: false, source: 'binance', tfSeconds: 10, fetchedAt: 0, ...extra });
  const trade = {
    ...open(), id: 'x', source: 'binance', tfSeconds: 10, feePct: 0, slippagePct: 0, lastCandle: 10, gap: false,
  } as unknown as PaperTrade;
  it('ignora le candele gia elaborate e quelle di altre fonti', () => {
    const c = [k(10, 100, 100, 50, 100), k(20, 100, 101, 99, 100)];
    expect(advancePaperTrade(trade, data(c)).status).toBe('open');
    expect(advancePaperTrade(trade, data([k(20, 100, 100, 50, 100)], { source: 'demo' }))).toBe(trade);
  });
  it('il prezzo live fa scattare lo stop', () => {
    const live = k(20, 100, 100, 80, 85);
    const t = advancePaperTrade(trade, data([k(10, 100, 100, 100, 100)], { live, isLive: true, lastPrice: 85 }));
    expect(t.status).toBe('closed');
  });
  it('segnala un buco nello storico', () => {
    expect(advancePaperTrade(trade, data([k(50, 100, 101, 99, 100)])).gap).toBe(true);
  });
});
