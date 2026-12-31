import { Check, CircleSlash, X } from 'lucide-react';
import type { Analysis } from '../engine/analysis';
import { fmt, when } from '../format';
import { Panel, SignalBadge } from './ui';

export function SignalCard({ analysis, tfSeconds }: { analysis: Analysis; tfSeconds: number }) {
  const { signal, plan, stopPassed } = analysis;
  return (
    <Panel title="Setup" aside={<SignalBadge state={signal.state} />}>
      <p className="text-sm">{signal.summary}</p>
      {stopPassed && <p className="mt-2 text-sm text-down">Il prezzo attuale ha già superato lo stop: setup non più valido.</p>}
      {signal.candleTime !== null && (
        <p className="mt-1 text-xs text-muted">Calcolato sull’ultima candela chiusa: {when(signal.candleTime, tfSeconds)}</p>
      )}
      {signal.rules.length > 0 && (
        <>
          <div className="mt-4 flex items-baseline justify-between text-sm">
            <span className="text-muted">Forza {signal.state === 'FLAT' && `(direzione ${signal.bias})`}</span>
            <span className="font-semibold tabular-nums">{signal.score}/100</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded bg-raised" aria-hidden>
            <div className={`h-full ${signal.state === 'LONG' ? 'bg-up' : signal.state === 'SHORT' ? 'bg-down' : 'bg-muted'}`} style={{ width: `${signal.score}%` }} />
          </div>
          <ul className="mt-4 space-y-3">
            {signal.rules.map((r) => (
              <li key={r.id} className="flex gap-2 text-sm">
                {r.outcome === 'pass' ? <Check size={17} className="mt-0.5 shrink-0 text-up" aria-label="Attiva" />
                  : r.outcome === 'fail' ? <X size={17} className="mt-0.5 shrink-0 text-down" aria-label="Non attiva" />
                    : <CircleSlash size={17} className="mt-0.5 shrink-0 text-muted" aria-label="Non applicabile" />}
                <div className="min-w-0 flex-1">
                  <p className="flex justify-between gap-2">
                    <span>{r.label}{r.mandatory && <span className="text-xs text-muted"> obbligatoria</span>}</span>
                    <span className="shrink-0 text-muted tabular-nums">{r.outcome === 'pass' ? r.weight : 0}/{r.outcome === 'na' ? 0 : r.weight}</span>
                  </p>
                  <p className="text-xs text-muted">{r.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {plan && (
        <table className="mt-4 w-full border-t border-line text-sm">
          <tbody>
            {([
              ['Ingresso', plan.entry, plan.orderType === 'market' ? 'A mercato, al prezzo attuale' : 'Ordine limite su EMA20, valido 3 candele'],
              ['Stop loss', plan.stop, plan.stopNote],
              ['TP1', plan.tp1, 'R:R 1:1,5. Chiude metà, poi stop a breakeven'],
              ['TP2', plan.tp2, 'R:R 1:2,5. Chiude il resto'],
            ] as const).map(([l, v, note]) => (
              <tr key={l} className="border-b border-line align-top last:border-0">
                <th scope="row" className="py-2 pr-3 text-left font-medium">{l}<span className="block text-xs font-normal text-muted">{note}</span></th>
                <td className="py-2 text-right font-semibold tabular-nums">{fmt(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
