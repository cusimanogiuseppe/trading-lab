import { ArrowLeft, RefreshCw, Trash2 } from 'lucide-react';
import type { Analysis } from '../engine/analysis';
import { fmt, updatedAt, when } from '../format';
import { tfLabel } from '../services/timeframes';
import type { Asset, LoadState, PaperTrade, Settings } from '../types';
import { BacktestPanel } from './BacktestPanel';
import { CsvUpload } from './CsvUpload';
import { DemoBanner } from './Layout';
import { PositionSizer } from './PositionSizer';
import { PriceChart } from './PriceChart';
import { SignalCard } from './SignalCard';
import { SourceTag } from './ui';

export function AssetDetail({ asset, state, analysis, settings, equity, committed, trades, onOpen, onReload, onCsvChange, onRemove }: {
  asset: Asset; state: LoadState | undefined; analysis: Analysis | null; settings: Settings;
  equity: number; committed: number; trades: PaperTrade[];
  onOpen: (quantity: number, fx: number) => void; onReload: () => void; onCsvChange: () => void; onRemove: () => void;
}) {
  const data = state?.data;
  const active = trades.some((t) => t.asset.id === asset.id && (t.status === 'open' || t.status === 'pending'));
  return (
    <div className="space-y-4">
      <a href="#segnali" className="inline-flex min-h-10 items-center gap-1.5 text-sm text-info"><ArrowLeft size={16} aria-hidden /> Tutti i segnali</a>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{asset.symbol} <span className="text-base font-normal text-muted">{asset.name}</span></h1>
          {data && (
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
              <span className="text-xl font-semibold text-fg tabular-nums">{fmt(data.lastPrice)} {asset.quote === 'EUR' ? '€' : '$'}</span>
              <SourceTag source={data.source} />
              <span>{data.isLive ? 'candela in corso' : `chiusura del ${when(data.candles[data.candles.length - 1].time, data.tfSeconds)}`}, intervallo {tfLabel(data.tfSeconds)}{(data.source === 'binance' || data.source === 'twelvedata') && `, scaricato alle ${updatedAt(data.fetchedAt)}`}</span>
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={onReload} disabled={state?.status === 'loading'}><RefreshCw size={16} aria-hidden /> Aggiorna</button>
          <button className="btn" onClick={onRemove} aria-label={`Rimuovi ${asset.symbol} dalla watchlist`}><Trash2 size={16} aria-hidden /></button>
        </div>
      </div>
      {data?.source === 'demo' && <DemoBanner symbols={[asset.symbol]} />}
      {state?.status === 'error' && (
        <p role="alert" className="rounded-lg border border-down p-4 text-sm">
          {state.message} {data ? 'Vedi gli ultimi dati caricati, non aggiornati.' : 'Nessun dato reale disponibile, quindi nessun segnale.'}
        </p>
      )}
      {!data && state?.status !== 'error' && <p className="p-8 text-center text-muted">Caricamento…</p>}
      {data && analysis && (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <section className="min-w-0 rounded-lg border border-line bg-panel p-3 lg:col-span-2"><PriceChart data={data} ind={analysis.ind} plan={analysis.plan} /></section>
          <div className="min-w-0 space-y-4 lg:row-span-2">
            <SignalCard analysis={analysis} tfSeconds={data.tfSeconds} />
            <PositionSizer asset={asset} data={data} plan={analysis.plan} settings={settings} equity={equity} committed={committed}
              blocked={active ? 'Hai già un trade simulato attivo su questo strumento: lo trovi nel Journal.'
                : state?.status === 'error' ? 'Dati non aggiornati: ricaricali prima di aprire un trade.' : null}
              onOpen={onOpen} />
          </div>
          <div className="min-w-0 lg:col-span-2">
            <BacktestPanel key={asset.id} asset={asset} data={data} ind={analysis.ind} settings={settings} />
          </div>
        </div>
      )}
      {asset.market === 'stocks' && <CsvUpload key={asset.id} asset={asset} onChange={onCsvChange} />}
    </div>
  );
}
