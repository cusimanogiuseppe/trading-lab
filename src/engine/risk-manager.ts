import type { Asset, Currency, Settings, TradePlan } from '../types';

export interface SizeInput {
  /** Capitale nella valuta dello strumento */
  equity: number;
  riskPct: number;
  entry: number;
  stop: number;
  orderType: TradePlan['orderType'];
  feePct: number;
  slippagePct: number;
  maxLeverage: number;
  /** Controvalore ancora impegnabile, se altre posizioni sono gia' aperte */
  buyingPower?: number;
  /** Incremento minimo di quantita'; 0 = nessun arrotondamento */
  step: number;
}

export interface SizeResult {
  qty: number;
  notional: number;
  /** Perdita se scatta lo stop, commissioni e slippage inclusi */
  maxLoss: number;
  riskBudget: number;
  cappedByCapital: boolean;
}

/** Quantita' tale che la perdita allo stop, costi inclusi, non superi il rischio scelto. */
export function computeSize(x: SizeInput): SizeResult {
  const fee = x.feePct / 100;
  const slip = x.slippagePct / 100;
  const riskBudget = Math.max(0, (x.equity * x.riskPct) / 100);
  const entrySlip = x.orderType === 'market' ? x.entry * slip : 0;
  const lossPerUnit =
    Math.abs(x.entry - x.stop) + entrySlip + x.stop * slip + (x.entry + x.stop) * fee;
  const byRisk = lossPerUnit > 0 ? riskBudget / lossPerUnit : 0;
  const byCapital = Math.max(0, x.buyingPower ?? x.equity * x.maxLeverage) / (x.entry * (1 + fee) + entrySlip);
  let qty = Math.min(byRisk, byCapital);
  if (x.step > 0) {
    const decimals = Math.max(0, Math.round(-Math.log10(x.step)));
    qty = Number((Math.floor(qty / x.step + 1e-9) * x.step).toFixed(decimals));
  }
  if (!Number.isFinite(qty) || qty < 0) qty = 0;
  return {
    qty,
    notional: qty * x.entry,
    maxLoss: qty * lossPerUnit,
    riskBudget,
    cappedByCapital: byCapital < byRisk,
  };
}

export function quantityStep(asset: Asset, s: Pick<Settings, 'fractionalStocks'>): number {
  if (asset.market === 'crypto') return 0.00001;
  if (/^XA[UG]/.test(asset.symbol)) return 0.01;
  return s.fractionalStocks ? 0.0001 : 1;
}

/** Moltiplicatore per passare da `from` a `to`; null se il cambio non e' noto. */
export function fxRate(from: Currency, to: Currency, eurUsd: number | null): number | null {
  if (from === to) return 1;
  if (!eurUsd || eurUsd <= 0) return null;
  return from === 'EUR' ? eurUsd : 1 / eurUsd;
}
