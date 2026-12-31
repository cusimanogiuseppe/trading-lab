import { Calculator } from 'lucide-react';
import { computeSize, fxRate, quantityStep } from '../engine/risk-manager';
import { fmt, money, qty } from '../format';
import type { Asset, Dataset, Settings, TradePlan } from '../types';
import { Panel, Stat } from './ui';

export function PositionSizer({ asset, data, plan, settings, equity, committed, blocked, onOpen }: {
  asset: Asset; data: Dataset; plan: TradePlan | null; settings: Settings;
  equity: number; committed: number; blocked: string | null;
  onOpen: (quantity: number, fx: number) => void;
}) {
  if (!plan) {
    return (
      <Panel title="Dimensione della posizione">
        <p className="text-sm text-muted">Il calcolo compare quando c’è un setup LONG o SHORT attivo.</p>
      </Panel>
    );
  }
  const toQuote = fxRate(settings.currency, asset.quote, settings.eurUsd);
  if (toQuote === null) {
    return (
      <Panel title="Dimensione della posizione">
        <p className="text-sm">
          Manca il cambio euro/dollaro: senza, la quantità sarebbe sbagliata. Impostalo nelle{' '}
          <a className="text-info underline" href="#impostazioni">Impostazioni</a>.
        </p>
      </Panel>
    );
  }
  const r = computeSize({
    equity: equity * toQuote, riskPct: settings.riskPct, entry: plan.entry, stop: plan.stop, orderType: plan.orderType,
    feePct: settings.feePct, slippagePct: settings.slippagePct, maxLeverage: settings.maxLeverage,
    buyingPower: Math.max(0, equity * settings.maxLeverage - committed) * toQuote,
    step: quantityStep(asset, settings),
  });
  const acc = (v: number) => money(v / toQuote, settings.currency);
  const foreign = asset.quote !== settings.currency;
  return (
    <Panel title="Dimensione della posizione" aside={<Calculator size={18} className="text-muted" aria-hidden />}>
      <dl className="grid grid-cols-2 gap-4">
        <Stat label="Quantità" value={qty(r.qty)} hint={asset.symbol} />
        <Stat label="Controvalore" value={acc(r.notional)} hint={foreign ? money(r.notional, asset.quote) : undefined} />
        <Stat label="Perdita allo stop" value={acc(r.maxLoss)} tone="down" hint={`Costi inclusi. Budget ${acc(r.riskBudget)}`} />
        <Stat label="Capitale virtuale" value={money(equity, settings.currency)} hint={`Rischio ${fmt(settings.riskPct, 2)}% per trade`} />
      </dl>
      <div className="mt-3 space-y-1 text-xs text-muted">
        {r.cappedByCapital && <p>Quantità ridotta dal capitale disponibile: il rischio effettivo è sotto il budget.</p>}
        {foreign && <p>Cambio usato: 1 € = {fmt(settings.eurUsd!, 4)} $.</p>}
        <p>Con un gap di prezzo oltre lo stop la perdita può essere maggiore.</p>
        {plan.side === 'SHORT' && <p>Uno short reale richiede derivati o prestito titoli, con costi qui non inclusi.</p>}
        {!data.isLive && <p>Prezzo non live: è l’ultima chiusura disponibile.</p>}
      </div>
      {r.qty === 0 && <p className="mt-3 text-sm text-down">Con questo capitale e rischio la quantità è zero.</p>}
      {blocked && <p className="mt-3 text-sm text-muted">{blocked}</p>}
      <button className="btn btn-main mt-4 w-full" disabled={r.qty === 0 || blocked !== null} onClick={() => onOpen(r.qty, 1 / toQuote)}>
        {plan.orderType === 'market' ? 'Apri trade simulato' : 'Inserisci ordine limite simulato'}
      </button>
    </Panel>
  );
}
