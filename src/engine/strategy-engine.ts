import type { Candle, RuleResult, Settings, Side, Signal, TradePlan } from '../types';
import type { Indicators } from './indicators';

export type StrategyConfig = Pick<
  Settings,
  'stopMode' | 'atrMult' | 'swingLookback' | 'minScore' | 'allowShort'
>;

export const TP1_R = 1.5;
export const TP2_R = 2.5;
export const BREAKOUT_LOOKBACK = 20;
export const MIN_CANDLES = 200;

const n = (v: number) =>
  v.toLocaleString('it-IT', { maximumFractionDigits: Math.abs(v) >= 100 ? 2 : 4 });

/** Livelli di TP a partire da ingresso e stop effettivi. */
export function targets(side: Side, entry: number, stop: number) {
  const dir = side === 'LONG' ? 1 : -1;
  const r = Math.abs(entry - stop);
  return { tp1: entry + dir * TP1_R * r, tp2: entry + dir * TP2_R * r };
}

function evaluateSide(side: Side, candles: Candle[], ind: Indicators, i: number) {
  const long = side === 'LONG';
  const dir = long ? 1 : -1;
  const c = candles[i];
  const e20 = ind.ema20[i]!;
  const e50 = ind.ema50[i]!;
  const e200 = ind.ema200[i]!;
  const rsi = ind.rsi14[i]!;
  const rv = ind.relVol[i];
  const cmp = long ? '>' : '<';
  const beyond = (a: number, b: number) => (a - b) * dir > 0;

  const window = candles.slice(i - BREAKOUT_LOOKBACK, i);
  const level = long
    ? Math.max(...window.map((x) => x.high))
    : Math.min(...window.map((x) => x.low));
  const breakout = beyond(c.close, level);
  const touched = [candles[i - 1], c].some((x) => (long ? x.low <= e20 : x.high >= e20));
  const pullback = touched && beyond(c.close, e20) && beyond(c.close, c.open);
  const setup: Signal['setup'] = breakout ? 'breakout' : pullback ? 'pullback' : null;

  const rsiOk = long ? rsi >= 50 && rsi <= 70 : rsi <= 50 && rsi >= 30;
  const rule = (
    id: string, label: string, weight: number, ok: boolean | null, detail: string, mandatory = false,
  ): RuleResult => ({
    id, label, weight, detail, mandatory, outcome: ok === null ? 'na' : ok ? 'pass' : 'fail',
  });

  const rules = [
    rule('trend', 'Trend di fondo', 25, beyond(c.close, e200),
      `Chiusura ${n(c.close)}, richiesta ${cmp} EMA200 ${n(e200)}`, true),
    rule('align', 'Medie allineate', 20, beyond(e20, e50),
      `EMA20 ${n(e20)}, richiesta ${cmp} EMA50 ${n(e50)}`, true),
    rule('align-long', 'Medie lunghe allineate', 10, beyond(e50, e200),
      `EMA50 ${n(e50)}, richiesta ${cmp} EMA200 ${n(e200)}`),
    rule('trigger', 'Innesco', 20, setup !== null,
      setup === 'breakout'
        ? `Breakout: chiusura oltre ${n(level)}, estremo delle ${BREAKOUT_LOOKBACK} candele precedenti`
        : setup === 'pullback'
          ? `Pullback: contatto con EMA20 ${n(e20)} e chiusura nella direzione del trend`
          : `Serve una chiusura ${cmp} ${n(level)} oppure un pullback sulla EMA20`, true),
    rule('rsi', 'Momentum RSI', 15, rsiOk,
      `RSI(14) ${rsi.toFixed(1).replace(".", ",")}, richiesto ${long ? '50-70' : '30-50'}`),
    rule('volume', 'Volume relativo', 10, rv === null ? null : rv >= 1.2,
      rv === null ? 'La fonte non fornisce volumi: regola esclusa dal punteggio'
        : `${rv.toFixed(2).replace(".", ",")}x la media a 20 candele, richiesto almeno 1,2x`),
  ];
  const usable = rules.filter((r) => r.outcome !== 'na');
  const total = usable.reduce((s, r) => s + r.weight, 0);
  const got = usable.reduce((s, r) => s + (r.outcome === 'pass' ? r.weight : 0), 0);
  return {
    side, setup, rules,
    score: Math.round((100 * got) / total),
    mandatoryOk: rules.every((r) => !r.mandatory || r.outcome === 'pass'),
  };
}

function buildPlan(
  side: Side, setup: 'breakout' | 'pullback', candles: Candle[], ind: Indicators,
  i: number, cfg: StrategyConfig,
): TradePlan {
  const dir = side === 'LONG' ? 1 : -1;
  const atr = ind.atr14[i]!;
  const entry = setup === 'breakout' ? candles[i].close : ind.ema20[i]!;
  const atrStop = entry - dir * cfg.atrMult * atr;
  let stop = atrStop;
  let stopNote = `${n(cfg.atrMult)} x ATR(14) (${n(atr)})`;
  if (cfg.stopMode === 'swing') {
    const recent = candles.slice(Math.max(0, i - cfg.swingLookback + 1), i + 1);
    const extreme = dir === 1
      ? Math.min(...recent.map((x) => x.low))
      : Math.max(...recent.map((x) => x.high));
    const swing = extreme - dir * 0.1 * atr;
    const distance = (entry - swing) * dir;
    if (distance >= 0.5 * atr && distance <= 4 * atr) {
      stop = swing;
      stopNote = `Ultimo swing (${cfg.swingLookback} candele) con margine di 0,1 ATR`;
    } else {
      stopNote += ': swing troppo vicino o troppo lontano, usato l\u2019ATR';
    }
  }
  return {
    side, entry, stop, stopNote,
    orderType: setup === 'breakout' ? 'market' : 'limit',
    ...targets(side, entry, stop),
  };
}

const flat = (summary: string): Signal => ({
  state: 'FLAT', bias: null, score: 0, setup: null, rules: [], summary, plan: null, candleTime: null,
});

/** Valuta le regole sulla candela chiusa `i`, usando solo dati fino a `i`. */
export function evaluateAt(
  candles: Candle[], ind: Indicators, i: number, cfg: StrategyConfig,
): Signal {
  if (i < MIN_CANDLES - 1 || ind.ema200[i] === null) {
    return flat(`Dati insufficienti: servono almeno ${MIN_CANDLES} candele chiuse, disponibili ${i + 1}.`);
  }
  const l = evaluateSide('LONG', candles, ind, i);
  const s = evaluateSide('SHORT', candles, ind, i);
  const best = s.score > l.score ? s : l;
  const allowed = best.side === 'LONG' || cfg.allowShort;
  const active = best.mandatoryOk && best.score >= cfg.minScore && allowed && ind.atr14[i]! > 0;
  const missing = best.rules.filter((r) => r.mandatory && r.outcome === 'fail').map((r) => r.label);
  const summary = active
    ? `${best.setup === 'breakout' ? 'Breakout' : 'Pullback su EMA20'} ${best.side}: punteggio ${best.score}/100.`
    : missing.length
      ? `Nessun setup: manca ${missing.join(', ').toLowerCase()}.`
      : !allowed
        ? 'Setup SHORT ignorato: gli short sono disattivati nelle impostazioni.'
        : `Punteggio ${best.score} sotto la soglia minima di ${cfg.minScore}.`;
  return {
    state: active ? best.side : 'FLAT',
    bias: best.side,
    score: best.score,
    setup: best.setup,
    rules: best.rules,
    summary,
    plan: active ? buildPlan(best.side, best.setup!, candles, ind, i, cfg) : null,
    candleTime: candles[i].time,
  };
}

/**
 * Adatta il piano al prezzo corrente: un ordine a mercato entra al prezzo di adesso,
 * non a quello della candela. Restituisce null se lo stop e' gia' stato superato.
 */
export function planAtPrice(plan: TradePlan, price: number): TradePlan | null {
  const dir = plan.side === 'LONG' ? 1 : -1;
  if ((price - plan.stop) * dir <= 0) return null;
  if (plan.orderType === 'limit') return plan;
  return { ...plan, entry: price, ...targets(plan.side, price, plan.stop) };
}
