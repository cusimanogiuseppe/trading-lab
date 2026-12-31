import { useMemo, useState } from 'react';
import { runBacktest } from '../engine/backtest';
import type { Indicators } from '../engine/indicators';
import { fxRate } from '../engine/risk-manager';
import { fmt, money, pct, when } from '../format';
import type { Asset, Dataset, Settings } from '../types';
import { Panel, Slider, Stat } from './ui';

function EquityCurve({ points, start, tfSeconds }: { points: { time: number; value: number }[]; start: number; tfSeconds: number }) {
  const [W, H] = [600, 150];
  const values = points.map((p) => p.value);
  const min = Math.min(start, ...values);
  const max = Math.max(start, ...values);
  const y = (v: number) => H - 6 - ((v - min) / (max - min || 1)) * (H - 12);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * W).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const last = values[values.length - 1];
  return (
    <figure className="mt-4">
      <figcaption className="mb-1 text-xs text-muted">Capitale simulato, da {fmt(min, 0)} a {fmt(max, 0)}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" preserveAspectRatio="none" role="img" aria-label={`Curva del capitale: da ${fmt(start, 0)} a ${fmt(last, 0)}`}>
        <line x1="0" x2={W} y1={y(start)} y2={y(start)} stroke="#5b676d" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        <path d={path} fill="none" stroke={last >= start ? '#45c2a1' : '#f08a72'} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex justify-between text-xs text-muted">
        <span>{when(points[0].time, tfSeconds)}</span><span>{when(points[points.length - 1].time, tfSeconds)}</span>
      </div>
    </figure>
  );
}

export function BacktestPanel({ asset, data, ind, settings }: { asset: Asset; data: Dataset; ind: Indicators; settings: Settings }) {
  const [bars, setBars] = useState(500);
  const [fee, setFee] = useState(settings.feePct);
  const [slip, setSlip] = useState(settings.slippagePct);
  const rate = fxRate(settings.currency, asset.quote, settings.eurUsd);
  // Senza cambio il backtest usa lo stesso importo nella valuta dello strumento: le percentuali non cambiano.
  const currency = rate === null ? asset.quote : settings.currency;
  const result = useMemo(
    () => runBacktest(data.candles, ind, { ...settings, bars, feePct: fee, slippagePct: slip, capital: settings.initialCapital }),
    [data.candles, ind, settings, bars, fee, slip],
  );
  return (
    <Panel title="Backtest rapido">
      <div className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
        <Slider label="Candele" value={bars} onChange={setBars} min={200} max={500} step={10} display={String(bars)} />
        <Slider label="Commissioni" value={fee} onChange={setFee} min={0} max={1} step={0.01} display={`${fmt(fee, 2)}% per ordine`} />
        <Slider label="Slippage" value={slip} onChange={setSlip} min={0} max={0.5} step={0.01} display={`${fmt(slip, 2)}%`} />
      </div>
      {!result ? (
        <p className="mt-4 text-sm text-muted">Servono almeno 219 candele chiuse. Ora sono {data.candles.length}.</p>
      ) : (
        <>
          {data.source === 'demo' && <p className="mt-3 rounded bg-demo px-3 py-2 text-sm font-semibold text-ink">Risultati su dati inventati: non dicono nulla sul mercato reale.</p>}
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Stat label="Rendimento netto" value={pct(result.returnPct, true)} tone={result.returnPct >= 0 ? 'up' : 'down'} hint={`Compra e tieni: ${pct(result.buyHoldPct, true)}`} />
            <Stat label="Drawdown massimo" value={pct(-result.maxDrawdownPct)} />
            <Stat label="Profit factor" value={result.profitFactor === null ? 'n.d.' : result.profitFactor === Infinity ? 'nessuna perdita' : fmt(result.profitFactor, 2)} />
            <Stat label="Win rate" value={result.winRate === null ? 'n.d.' : pct(result.winRate)} />
            <Stat label="Trade" value={result.trades.length} hint={`su ${result.bars} candele`} />
            <Stat label="Commissioni" value={money(result.fees, currency)} />
          </dl>
          {result.trades.length > 0
            ? <EquityCurve points={result.equity} start={settings.initialCapital} tfSeconds={data.tfSeconds} />
            : <p className="mt-4 text-sm text-muted">Nessun trade in questo periodo con le regole attuali.</p>}
          {result.trades.length < 30 && <p className="mt-3 text-sm text-down">Meno di 30 trade: campione troppo piccolo per trarre conclusioni.</p>}
          <p className="mt-2 text-xs text-muted">
            Ordini eseguiti dalla candela successiva al segnale. Se stop e target cadono nella stessa candela conta lo stop.
            Tasse, spread e costi degli short non sono inclusi.
          </p>
        </>
      )}
    </Panel>
  );
}
