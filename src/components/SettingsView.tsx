import { Download, RefreshCw, Upload } from 'lucide-react';
import { useState } from 'react';
import { download, fmt } from '../format';
import { makeBackup, parseBackup, type Backup } from '../services/storage';
import type { Asset, Currency, PaperTrade, Settings } from '../types';
import { NumberField, Panel, Toggle } from './ui';

export function SettingsView({ settings, set, watchlist, trades, onRestore, onReset, onFetchFx }: {
  settings: Settings; set: (p: Partial<Settings>) => void; watchlist: Asset[]; trades: PaperTrade[];
  onRestore: (b: Backup) => void; onReset: () => void; onFetchFx: () => Promise<void>;
}) {
  const [key, setKey] = useState(settings.twelveDataKey);
  const [note, setNote] = useState('');
  const [fxNote, setFxNote] = useState('');
  const locked = trades.length > 0;
  const s = settings;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Impostazioni</h1>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Capitale e rischio">
          <div className="grid gap-4 sm:grid-cols-2">
            <NumberField label="Capitale virtuale iniziale" value={s.initialCapital} min={100} max={1e9} onChange={(v) => set({ initialCapital: v })} />
            <div>
              <label htmlFor="currency" className="mb-1 block text-sm text-muted">Valuta del conto</label>
              <select id="currency" className="field" disabled={locked} value={s.currency} onChange={(e) => set({ currency: e.target.value as Currency })}>
                <option value="EUR">Euro (€)</option><option value="USD">Dollaro ($)</option>
              </select>
              {locked && <p className="mt-1 text-xs text-muted">Bloccata finché ci sono trade nel Journal.</p>}
            </div>
            <NumberField label="Rischio massimo per trade" suffix="%" value={s.riskPct} min={0.1} max={10} onChange={(v) => set({ riskPct: v })} />
            <NumberField label="Leva massima" value={s.maxLeverage} min={0.1} max={10} onChange={(v) => set({ maxLeverage: v })} hint="1 = nessuna leva" />
          </div>
          {s.riskPct > 2 && <p className="mt-3 text-sm text-down">Rischio alto: 10 stop di fila costerebbero circa il {fmt(100 * (1 - (1 - s.riskPct / 100) ** 10), 0)}% del capitale.</p>}
          <div className="mt-4"><Toggle label="Consenti frazioni di azione" checked={s.fractionalStocks} onChange={(v) => set({ fractionalStocks: v })} /></div>
        </Panel>

        <Panel title="Strategia">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="stop-mode" className="mb-1 block text-sm text-muted">Tipo di stop loss</label>
              <select id="stop-mode" className="field" value={s.stopMode} onChange={(e) => set({ stopMode: e.target.value as Settings['stopMode'] })}>
                <option value="atr">ATR x moltiplicatore</option><option value="swing">Ultimo swing</option>
              </select>
            </div>
            <NumberField label="Moltiplicatore ATR" value={s.atrMult} min={0.5} max={6} onChange={(v) => set({ atrMult: v })} hint={s.stopMode === 'swing' ? 'Usato se lo swing è troppo vicino o lontano' : undefined} />
            {s.stopMode === 'swing' && <NumberField label="Candele per lo swing" value={s.swingLookback} min={3} max={50} onChange={(v) => set({ swingLookback: Math.round(v) })} />}
            <NumberField label="Forza minima del segnale" value={s.minScore} min={0} max={100} onChange={(v) => set({ minScore: v })} hint="Le tre regole obbligatorie valgono almeno 65" />
            <NumberField label="Commissioni per ordine" suffix="%" value={s.feePct} min={0} max={5} onChange={(v) => set({ feePct: v })} />
            <NumberField label="Slippage" suffix="%" value={s.slippagePct} min={0} max={5} onChange={(v) => set({ slippagePct: v })} />
          </div>
          <div className="mt-4"><Toggle label="Mostra anche segnali SHORT" checked={s.allowShort} onChange={(v) => set({ allowShort: v })} /></div>
        </Panel>

        <Panel title="Dati di mercato">
          <form onSubmit={(e) => { e.preventDefault(); set({ twelveDataKey: key.trim() }); setNote(key.trim() ? 'Chiave salvata in questo browser.' : 'Chiave rimossa.'); }}>
            <label htmlFor="api-key" className="mb-1 block text-sm text-muted">API key di Twelve Data (azioni, ETF, oro)</label>
            <div className="flex gap-2">
              <input id="api-key" type="password" className="field" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />
              <button className="btn">Salva</button>
            </div>
          </form>
          <p className="mt-2 text-xs text-muted">
            La chiave gratuita si crea su <a className="text-info underline" href="https://twelvedata.com/register" target="_blank" rel="noreferrer">twelvedata.com</a>.
            Resta in chiaro in questo browser e viene inviata solo a Twelve Data. Non usare una chiave a pagamento su un dispositivo condiviso.
            Alpha Vantage non è inclusa: la chiave gratuita dà solo 100 candele, troppo poche per la EMA200.
          </p>
          {note && <p role="status" className="mt-2 text-sm">{note}</p>}
          <div className="mt-5 grid items-end gap-3 sm:grid-cols-2">
            <NumberField label="Cambio: dollari per 1 euro" value={s.eurUsd ?? 0} min={0.5} max={2} onChange={(v) => set({ eurUsd: v, eurUsdManual: true })} />
            <button className="btn" onClick={async () => {
              try { await onFetchFx(); setFxNote('Cambio aggiornato da Binance (coppia EURUSDT).'); } catch (e) { setFxNote((e as Error).message); }
            }}><RefreshCw size={16} aria-hidden /> Prendi da Binance</button>
          </div>
          <p role="status" className="mt-2 text-xs text-muted">{fxNote || (s.eurUsd === null ? 'Cambio non ancora disponibile.' : s.eurUsdManual ? 'Valore inserito a mano.' : 'Preso da Binance (EURUSDT), approssima il cambio ufficiale.')}</p>
        </Panel>

        <Panel title="Salvataggio">
          <p className="text-sm text-muted">Tutto resta in questo browser. Se cancelli i dati di navigazione perdi il Journal: fai un backup ogni tanto. La API key non viene inclusa.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" onClick={() => download('trading-lab-backup.json', JSON.stringify(makeBackup(settings, watchlist, trades), null, 2), 'application/json')}><Download size={16} aria-hidden /> Backup</button>
            <label className="btn cursor-pointer focus-within:outline-2 focus-within:outline-info"><Upload size={16} aria-hidden /> Ripristina
              <input type="file" accept="application/json,.json" className="sr-only" onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                try {
                  const b = parseBackup(await f.text());
                  if (confirm(`Sostituire i dati attuali con il backup (${b.trades.length} trade)?`)) onRestore(b);
                } catch (err) { alert((err as Error).message); }
              }} />
            </label>
            <button className="btn text-down" disabled={!trades.length} onClick={() => { if (confirm(`Eliminare tutti i ${trades.length} trade e ripartire dal capitale iniziale?`)) onReset(); }}>Azzera Journal</button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
