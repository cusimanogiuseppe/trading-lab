import { Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { fetchKlines, pairQuote } from '../services/binance';
import type { Asset, Currency, Market } from '../types';

export function AddAsset({ market, existing, onAdd }: { market: Market; existing: Asset[]; onAdd: (a: Asset) => void }) {
  const [text, setText] = useState('');
  const [quote, setQuote] = useState<Currency>('USD');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const symbol = text.trim().toUpperCase().replace(market === 'crypto' ? /[^A-Z0-9]/g : /[^A-Z0-9.:-]/g, '');
    if (!symbol) return;
    const id = `${market}:${symbol}`;
    if (existing.some((a) => a.id === id)) return setError(`${symbol} è già nella watchlist.`);
    setError('');
    if (market === 'crypto') {
      const q = pairQuote(symbol);
      if (!q) return setError('Scrivi la coppia completa in USDT, USDC, FDUSD o EUR, per esempio ADAUSDT.');
      setBusy(true);
      try {
        await fetchKlines(symbol, '1d', 1);
        onAdd({ id, symbol, name: 'Crypto', market, quote: q });
        setText('');
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
    } else {
      onAdd({ id, symbol, name: 'Aggiunto da te', market, quote });
      setText('');
    }
  }

  return (
    <form onSubmit={submit} className="mt-4">
      <label htmlFor="add-asset" className="mb-1 block text-sm text-muted">
        {market === 'crypto' ? 'Aggiungi una coppia Binance' : 'Aggiungi un titolo, ETF o indice'}
      </label>
      <div className="flex max-w-md gap-2">
        <input id="add-asset" className="field uppercase" value={text} onChange={(e) => setText(e.target.value)}
          placeholder={market === 'crypto' ? 'ADAUSDT' : 'AAPL'} autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
        {market === 'stocks' && (
          <select className="field w-24!" value={quote} onChange={(e) => setQuote(e.target.value as Currency)} aria-label="Valuta di quotazione">
            <option value="USD">USD</option><option value="EUR">EUR</option>
          </select>
        )}
        <button className="btn" disabled={busy}><Plus size={16} aria-hidden /> {busy ? 'Verifico…' : 'Aggiungi'}</button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-down">{error}</p>}
    </form>
  );
}
