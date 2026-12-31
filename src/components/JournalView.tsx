import { Download } from 'lucide-react';
import { rMultiple, unrealized } from '../engine/trade-simulator';
import { download, fmt, money, pct, qty, when } from '../format';
import type { Dataset, PaperTrade, Settings } from '../types';
import { SignalBadge, SourceTag, Stat } from './ui';

const STATUS = { pending: 'In attesa', open: 'Aperto', closed: 'Chiuso', expired: 'Scaduto' };

function toCsv(trades: PaperTrade[]): string {
  const n = (v: number) => String(Number(v.toFixed(8))).replace('.', ',');
  const cell = (v: string) => {
    const safe = /^[=+\-@]/.test(v) ? `'${v}` : v; // evita formule in Excel
    return `"${safe.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
  };
  const rows = trades.map((t) => [
    when(t.createdAt, 1), t.asset.symbol, t.source === 'demo' ? 'DEMO' : t.source, t.side, STATUS[t.status], t.setup, String(t.score),
    n(t.qty), n(t.entry), n(t.initialStop), n(t.tp1), n(t.tp2), t.exits.map((e) => `${e.reason} ${n(e.price)}`).join(' | '),
    n(t.fees * t.fx), n(t.realized * t.fx), t.accountCurrency, n(rMultiple(t)), t.notes,
  ].map(cell).join(';'));
  return '\uFEFF' + ['Creato;Strumento;Fonte;Direzione;Stato;Setup;Forza;Quantita;Ingresso;Stop iniziale;TP1;TP2;Uscite;Commissioni;Risultato netto;Valuta;R;Note', ...rows].join('\r\n');
}

export function JournalView({ trades, settings, equity, dataFor, onClose, onCancel, onNote, onDelete }: {
  trades: PaperTrade[]; settings: Settings; equity: number; dataFor: (t: PaperTrade) => Dataset | null;
  onClose: (t: PaperTrade) => void; onCancel: (t: PaperTrade) => void; onNote: (t: PaperTrade, text: string) => void; onDelete: (t: PaperTrade) => void;
}) {
  const closed = trades.filter((t) => t.status === 'closed');
  const wins = closed.filter((t) => t.realized > 0).length;
  const total = equity - settings.initialCapital;
  const avgR = closed.length ? closed.reduce((s, t) => s + rMultiple(t), 0) / closed.length : null;
  const demo = trades.filter((t) => t.source === 'demo').length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Journal</h1>
        <button className="btn" disabled={!trades.length} onClick={() => download('journal-trading-lab.csv', toCsv(trades), 'text/csv;charset=utf-8')}>
          <Download size={16} aria-hidden /> Esporta CSV
        </button>
      </div>
      <dl className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-panel p-4 sm:grid-cols-4">
        <Stat label="Capitale virtuale" value={money(equity, settings.currency)} />
        <Stat label="Risultato realizzato" value={money(total, settings.currency)} tone={total > 0 ? 'up' : total < 0 ? 'down' : undefined} />
        <Stat label="Win rate" value={closed.length ? pct((100 * wins) / closed.length) : 'n.d.'} hint={`trade chiusi: ${closed.length}`} />
        <Stat label="R medio" value={avgR === null ? 'n.d.' : fmt(avgR, 2)} hint="multipli del rischio iniziale" />
      </dl>
      {demo > 0 && <p className="rounded-lg bg-demo px-4 py-3 text-sm font-semibold text-ink">{demo} trade su dati DEMO inclusi in questi numeri: non valgono come verifica della strategia.</p>}
      {!trades.length && <p className="rounded-lg border border-dashed border-line p-8 text-center text-muted">Nessun trade simulato. Aprine uno dalla scheda di uno strumento con un setup attivo.</p>}
      <ul className="space-y-3">
        {[...trades].reverse().map((t) => {
          const data = dataFor(t);
          const live = t.status === 'open' && data ? unrealized(t, data.lastPrice) : 0;
          const pnl = (t.realized + live) * t.fx;
          return (
            <li key={t.id} className="rounded-lg border border-line bg-panel p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{t.asset.symbol}</span><SignalBadge state={t.side} /><SourceTag source={t.source} />
                <span className="text-sm text-muted">{STATUS[t.status]}, {when(t.createdAt, 1)}</span>
                {t.status !== 'pending' && t.status !== 'expired' && (
                  <span className={`ml-auto font-semibold tabular-nums ${pnl > 0 ? 'text-up' : pnl < 0 ? 'text-down' : ''}`}>
                    {money(pnl, t.accountCurrency)} ({fmt(rMultiple(t, live), 2)} R)
                  </span>
                )}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-5">
                {([['Quantità', qty(t.qty)], ['Ingresso', fmt(t.entry)], [t.tp1Done ? 'Stop (breakeven)' : 'Stop', fmt(t.stop)], ['TP1', fmt(t.tp1)], ['TP2', fmt(t.tp2)]] as const).map(([l, v]) => (
                  <div key={l}><dt className="text-xs text-muted">{l}</dt><dd className="tabular-nums">{v}</dd></div>
                ))}
              </dl>
              {t.exits.length > 0 && <p className="mt-2 text-sm text-muted">Uscite: {t.exits.map((e) => `${e.reason} a ${fmt(e.price)}`).join(', ')}</p>}
              {t.gap && <p className="mt-2 text-sm text-down">Mancano candele tra gli aggiornamenti: il risultato può essere impreciso.</p>}
              {(t.status === 'open' || t.status === 'pending') && !data && (
                <p className="mt-2 text-sm text-muted">In pausa: la fonte dati con cui è stato aperto non è disponibile.</p>
              )}
              <textarea className="field mt-3" rows={2} placeholder="Note: perché l’hai aperto, cosa hai imparato" aria-label={`Note sul trade ${t.asset.symbol}`} value={t.notes} onChange={(e) => onNote(t, e.target.value)} />
              <div className="mt-2 flex gap-2">
                {t.status === 'open' && <button className="btn" disabled={!data} onClick={() => onClose(t)}>Chiudi ora</button>}
                {t.status === 'pending' && <button className="btn" onClick={() => onCancel(t)}>Annulla ordine</button>}
                {(t.status === 'closed' || t.status === 'expired') && <button className="btn" onClick={() => onDelete(t)}>Elimina</button>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
