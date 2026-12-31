import { FileUp, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { parseCsv } from '../services/csv';
import { loadCsv, remove, saveCsv } from '../services/storage';
import { tfLabel } from '../services/timeframes';
import type { Asset } from '../types';
import { Panel } from './ui';

export function CsvUpload({ asset, onChange }: { asset: Asset; onChange: () => void }) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const current = loadCsv(asset.id);
  async function pick(file: File | undefined) {
    if (!file) return;
    try {
      const r = parseCsv(await file.text());
      if (!saveCsv(asset.id, file.name, r.tfSeconds, r.candles)) throw new Error('Spazio del browser esaurito: elimina un altro CSV e riprova.');
      const few = r.candles.length < 200 ? ['Meno di 200 candele: i segnali resteranno FLAT.'] : [];
      setMessage({ ok: true, text: [`${r.candles.length} candele lette, intervallo ${tfLabel(r.tfSeconds)}.`, ...r.warnings, ...few].join(' ') });
      onChange();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }
  return (
    <Panel title="Dati da file CSV">
      {current ? (
        <p className="text-sm">In uso: <strong className="break-all">{current.fileName}</strong>, {current.candles.length} candele, intervallo {tfLabel(current.tfSeconds)}.</p>
      ) : (
        <p className="text-sm text-muted">Colonne richieste: data, apertura, massimo, minimo, chiusura. Il volume è facoltativo. Funziona con i file di Investing.com.</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="btn cursor-pointer focus-within:outline-2 focus-within:outline-info">
          <FileUp size={16} aria-hidden /> {current ? 'Sostituisci CSV' : 'Carica CSV'}
          <input type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
        {current && (
          <button className="btn" onClick={() => { remove(`csv.${asset.id}`); setMessage(null); onChange(); }}><Trash2 size={16} aria-hidden /> Rimuovi</button>
        )}
      </div>
      {message && <p role="status" className={`mt-3 text-sm ${message.ok ? 'text-muted' : 'text-down'}`}>{message.text}</p>}
    </Panel>
  );
}
