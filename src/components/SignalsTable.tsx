import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Analysis } from '../engine/analysis';
import { fmt, updatedAt, when } from '../format';
import type { Asset, LoadState, Signal } from '../types';
import { SignalBadge, SourceTag } from './ui';

export interface Row { asset: Asset; state: LoadState | undefined; analysis: Analysis | null }

type SortKey = 'symbol' | 'price' | 'signal' | 'score';
type Filter = 'TUTTI' | Signal['state'];

export function SignalsTable({ rows, onRemove }: { rows: Row[]; onRemove: (a: Asset) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'score', desc: true });
  const [filter, setFilter] = useState<Filter>('TUTTI');

  const value = (r: Row): string | number | null => {
    if (sort.key === 'symbol') return r.asset.symbol;
    if (!r.analysis || !r.state?.data) return null;
    if (sort.key === 'price') return r.state.data.lastPrice;
    if (sort.key === 'score') return r.analysis.signal.score;
    return { LONG: 2, SHORT: 1, FLAT: 0 }[r.analysis.signal.state];
  };
  const shown = rows
    .filter((r) => filter === 'TUTTI' || r.analysis?.signal.state === filter)
    .sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      const c = typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y);
      return sort.desc ? -c : c;
    });

  const head = (key: SortKey, label: string, cls = '') => (
    <th scope="col" className={`p-0 font-medium ${cls}`} aria-sort={sort.key === key ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
      <button className="inline-flex min-h-10 items-center gap-1 px-2 hover:text-fg sm:px-3"
        onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : key !== 'symbol' })}>
        {label}
        {sort.key === key && (sort.desc ? <ArrowDown size={13} aria-hidden /> : <ArrowUp size={13} aria-hidden />)}
      </button>
    </th>
  );
  const num = 'hidden px-3 py-2 text-right tabular-nums md:table-cell';

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filtra per segnale">
        {(['TUTTI', 'LONG', 'SHORT', 'FLAT'] as Filter[]).map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}
            className={`min-h-9 rounded-full border px-3 text-sm ${filter === f ? 'border-info text-fg' : 'border-line text-muted hover:text-fg'}`}>
            {f === 'TUTTI' ? 'Tutti' : f} {rows.filter((r) => f === 'TUTTI' || r.analysis?.signal.state === f).length}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-line bg-panel">
        <table className="w-full text-sm">
          <thead className="border-b border-line text-left text-xs text-muted">
            <tr>
              {head('symbol', 'Strumento')}
              {head('price', 'Prezzo', 'text-right')}
              {head('signal', 'Segnale')}
              {head('score', 'Forza', 'text-right')}
              {['Ingresso', 'Stop loss', 'TP1', 'TP2'].map((l) => (
                <th key={l} scope="col" className="hidden px-3 text-right font-medium md:table-cell">{l}</th>
              ))}
              <th scope="col" className="hidden md:table-cell"><span className="sr-only">Azioni</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ asset, state, analysis }) => {
              const p = analysis?.plan;
              return (
                <tr key={asset.id} className="border-b border-line last:border-0 hover:bg-raised/50">
                  <th scope="row" className="px-2 py-2 text-left font-normal sm:px-3">
                    <a href={`#strumento/${encodeURIComponent(asset.id)}`} className="block">
                      <span className="font-semibold underline decoration-line underline-offset-4">{asset.symbol}</span>
                      <span className="flex items-center gap-1.5 text-xs text-muted">
                        {state?.data && <SourceTag source={state.data.source} />}
                        <span className="hidden sm:inline">{asset.name}</span>
                      </span>
                    </a>
                  </th>
                  {state?.status === 'error' && !state.data ? (
                    <td colSpan={7} className="px-2 py-2 text-down sm:px-3">{state.message}</td>
                  ) : !state?.data || !analysis ? (
                    <td colSpan={7} className="px-2 py-2 text-muted sm:px-3">Caricamento…</td>
                  ) : (
                    <>
                      <td className="px-2 py-2 text-right tabular-nums sm:px-3">
                        {fmt(state.data.lastPrice)}
                        <span className={`block text-xs ${state.status === 'error' ? 'text-down' : 'text-muted'}`}>
                          {state.status === 'error' ? `fermo alle ${updatedAt(state.data.fetchedAt)}`
                            : state.data.source === 'csv' ? when(state.data.candles[state.data.candles.length - 1].time, state.data.tfSeconds)
                              : state.data.source === 'demo' ? 'inventato' : `ore ${updatedAt(state.data.fetchedAt)}`}
                        </span>
                      </td>
                      <td className="px-2 py-2 sm:px-3"><SignalBadge state={analysis.signal.state} /></td>
                      <td className="px-2 py-2 text-right tabular-nums sm:px-3">{analysis.signal.score}</td>
                      {[p?.entry, p?.stop, p?.tp1, p?.tp2].map((v, i) => (
                        <td key={i} className={num}>{v === undefined ? <span className="text-muted">–</span> : fmt(v)}</td>
                      ))}
                    </>
                  )}
                  <td className="hidden px-2 text-right md:table-cell">
                    <button className="rounded p-2 text-muted hover:text-down" onClick={() => onRemove(asset)} aria-label={`Rimuovi ${asset.symbol}`}>
                      <Trash2 size={15} aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!shown.length && (
              <tr><td colSpan={9} className="p-6 text-center text-muted">Nessuno strumento con questo filtro.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
