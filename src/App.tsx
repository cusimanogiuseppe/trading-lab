import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddAsset } from './components/AddAsset';
import { AssetDetail } from './components/AssetDetail';
import { JournalView } from './components/JournalView';
import { DemoBanner, Footer, Header, type View } from './components/Layout';
import { SettingsView } from './components/SettingsView';
import { SignalsTable, type Row } from './components/SignalsTable';
import { analyze, type Analysis } from './engine/analysis';
import { advancePaperTrade } from './engine/paper';
import { targets } from './engine/strategy-engine';
import { closeAtMarket, createTrade, fill, marketFill } from './engine/trade-simulator';
import { fetchEurUsd } from './services/binance';
import { loadDataset, sourceFor, stockRefreshMs } from './services/market-data';
import { DEFAULT_SETTINGS, DEFAULT_WATCHLIST, read, remove, write } from './services/storage';
import { TF_LABEL, TF_SECONDS } from './services/timeframes';
import type { Asset, Dataset, LoadState, Market, PaperTrade, Settings, Timeframe } from './types';

const POLL_MS = 60_000;
const TFS = Object.keys(TF_SECONDS) as Timeframe[];
const isActive = (t: PaperTrade) => t.status === 'open' || t.status === 'pending';
const keyOf = (assetId: string, tf: Timeframe) => `${assetId}|${tf}`;

function useStored<T>(key: string, initial: () => T, onFail: () => void) {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => { if (!write(key, value)) onFail(); }, [key, value, onFail]);
  return [value, setValue] as const;
}

function useHash(): string {
  const [hash, setHash] = useState(() => location.hash.slice(1));
  useEffect(() => {
    const on = () => { setHash(location.hash.slice(1)); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}

export function App() {
  const [storageFailed, setStorageFailed] = useState(false);
  const fail = useCallback(() => setStorageFailed(true), []);
  const [settings, setSettings] = useStored<Settings>('settings', () => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>('settings', {}) }), fail);
  const [watchlist, setWatchlist] = useStored<Asset[]>('watchlist', () => read('watchlist', DEFAULT_WATCHLIST), fail);
  const [trades, setTrades] = useStored<PaperTrade[]>('trades', () => read<PaperTrade[]>('trades', []), fail);
  const [market, setMarket] = useState<Market>('crypto');
  const [states, setStates] = useState<Record<string, LoadState>>({});
  const statesRef = useRef(states);
  statesRef.current = states;
  const requests = useRef<Record<string, number>>({});
  const lastAttempt = useRef<Record<string, number>>({});
  const hash = useHash();
  const { timeframe, twelveDataKey, eurUsdManual } = settings;
  const patch = useCallback((p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p })), [setSettings]);

  const load = useCallback(async (asset: Asset, tf: Timeframe, force = false) => {
    const key = keyOf(asset.id, tf);
    const id = (requests.current[key] ?? 0) + 1;
    requests.current[key] = id;
    lastAttempt.current[key] = Date.now();
    const expected = sourceFor(asset, twelveDataKey);
    // I dati di un'altra fonte non restano a schermo durante il caricamento.
    const keep = (s?: LoadState) => (s?.data?.source === expected ? s.data : undefined);
    setStates((s) => ({ ...s, [key]: { status: 'loading', data: keep(s[key]) } }));
    try {
      const data = await loadDataset(asset, tf, twelveDataKey, force);
      if (requests.current[key] !== id) return;
      setStates((s) => ({ ...s, [key]: { status: 'ready', data } }));
      setTrades((ts) => {
        const next = ts.map((t) => (t.asset.id === asset.id ? advancePaperTrade(t, data) : t));
        return next.some((t, i) => t !== ts[i]) ? next : ts;
      });
    } catch (e) {
      if (requests.current[key] !== id) return;
      const message = e instanceof Error ? e.message : 'Errore sconosciuto nel caricamento dei dati.';
      setStates((s) => ({ ...s, [key]: { status: 'error', message, data: keep(s[key]) } }));
    }
  }, [twelveDataKey, setTrades]);

  // Watchlist al timeframe scelto, piu' i trade attivi aperti su altri timeframe.
  const needed = useMemo(() => {
    const m = new Map<string, { asset: Asset; tf: Timeframe }>();
    for (const asset of watchlist) m.set(keyOf(asset.id, timeframe), { asset, tf: timeframe });
    for (const t of trades.filter(isActive)) {
      const tf = TFS.find((x) => TF_SECONDS[x] === t.tfSeconds) ?? timeframe;
      m.set(keyOf(t.asset.id, tf), { asset: t.asset, tf });
    }
    return m;
  }, [watchlist, trades, timeframe]);
  const neededRef = useRef(needed);
  neededRef.current = needed;
  const neededKeys = [...needed.keys()].sort().join();

  const loaded = useRef<{ load: typeof load; keys: Set<string> } | null>(null);
  useEffect(() => {
    if (loaded.current?.load !== load) loaded.current = { load, keys: new Set() };
    for (const [key, { asset, tf }] of neededRef.current) {
      if (loaded.current.keys.has(key)) continue;
      loaded.current.keys.add(key);
      void load(asset, tf);
    }
  }, [neededKeys, load]);

  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      const items = [...neededRef.current];
      const isTwelve = (a: Asset) => sourceFor(a, twelveDataKey) === 'twelvedata';
      const stockMs = stockRefreshMs(items.filter(([, i]) => isTwelve(i.asset)).length);
      for (const [key, { asset, tf }] of items) {
        if (asset.market === 'crypto') void load(asset, tf);
        else if (isTwelve(asset)) {
          const s = statesRef.current[key];
          const since = s?.status === 'ready' ? s.data.fetchedAt : lastAttempt.current[key] ?? 0;
          if (s?.status !== 'loading' && Date.now() - since >= stockMs) void load(asset, tf, true);
        }
      }
    };
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }, [load, twelveDataKey]);

  const fetchFx = useCallback(async () => patch({ eurUsd: await fetchEurUsd(), eurUsdManual: false }), [patch]);
  // Finche' il cambio manca si ritenta a ogni ciclo; poi basta quello preso all'avvio.
  const fxMissing = settings.eurUsd === null;
  useEffect(() => {
    if (eurUsdManual) return;
    const attempt = () => { fetchFx().catch(() => undefined); };
    attempt();
    if (!fxMissing) return;
    const timer = setInterval(attempt, 15_000);
    return () => clearInterval(timer);
  }, [eurUsdManual, fetchFx, fxMissing]);

  const analyses = useMemo(() => {
    const out: Record<string, Analysis> = {};
    for (const a of watchlist) {
      const data = states[keyOf(a.id, timeframe)]?.data;
      if (data) out[a.id] = analyze(data, settings);
    }
    return out;
  }, [watchlist, states, timeframe, settings]);

  const equity = settings.initialCapital + trades.reduce((s, t) => s + t.realized * t.fx, 0);
  const committed = trades.filter(isActive).reduce((s, t) => s + t.entry * t.remaining * t.fx, 0);

  const dataFor = (t: PaperTrade): Dataset | null => {
    const tf = TFS.find((x) => TF_SECONDS[x] === t.tfSeconds) ?? timeframe;
    const d = states[keyOf(t.asset.id, tf)]?.data;
    return d && d.source === t.source && d.tfSeconds === t.tfSeconds ? d : null;
  };
  const update = (id: string, f: (t: PaperTrade) => PaperTrade) => setTrades((ts) => ts.map((t) => (t.id === id ? f(t) : t)));

  function openTrade(asset: Asset, quantity: number, fx: number) {
    const data = states[keyOf(asset.id, timeframe)]?.data;
    const analysis = analyses[asset.id];
    if (!data || !analysis?.plan) return;
    const costs = { feePct: settings.feePct, slippagePct: settings.slippagePct };
    const now = Math.floor(Date.now() / 1000);
    let plan = analysis.plan;
    if (plan.orderType === 'market') {
      const price = marketFill(plan.side, plan.entry, costs);
      plan = { ...plan, entry: price, ...targets(plan.side, price, plan.stop) };
    }
    let base = createTrade(plan, quantity, now);
    if (plan.orderType === 'market') base = fill(base, plan.entry, now, costs);
    const trade: PaperTrade = {
      ...base, ...costs, id: crypto.randomUUID(), asset, source: data.source, tfSeconds: data.tfSeconds,
      setup: analysis.signal.setup ?? '', score: analysis.signal.score, notes: '', fx, accountCurrency: settings.currency,
      lastCandle: (data.live ?? data.candles[data.candles.length - 1]).time, gap: false,
    };
    setTrades((ts) => [...ts, trade]);
    location.hash = 'journal';
  }

  function removeAsset(asset: Asset) {
    if (trades.some((t) => t.asset.id === asset.id && isActive(t))) {
      alert(`Chiudi prima il trade simulato attivo su ${asset.symbol}.`);
      return;
    }
    if (!confirm(`Rimuovere ${asset.symbol} dalla watchlist?`)) return;
    remove(`csv.${asset.id}`);
    setWatchlist((w) => w.filter((a) => a.id !== asset.id));
    loaded.current?.keys.forEach((k) => { if (k.startsWith(`${asset.id}|`)) loaded.current!.keys.delete(k); });
    location.hash = 'segnali';
  }

  const detail = hash.startsWith('strumento/') ? watchlist.find((a) => a.id === decodeURIComponent(hash.slice(10))) : undefined;
  const view: View = hash === 'journal' || hash === 'impostazioni' ? hash : 'segnali';
  const visible = watchlist.filter((a) => a.market === market);
  const rows: Row[] = visible.map((asset) => ({ asset, state: states[keyOf(asset.id, timeframe)], analysis: analyses[asset.id] ?? null }));
  const stockMinutes = Math.round(stockRefreshMs([...needed.values()].filter((i) => sourceFor(i.asset, twelveDataKey) === 'twelvedata').length) / 60e3);
  const demo = rows.filter((r) => r.state?.data?.source === 'demo').map((r) => r.asset.symbol);

  return (
    <div className="flex min-h-dvh flex-col">
      <Header view={view} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">
        {storageFailed && <p role="alert" className="mb-4 rounded-lg border border-down p-4 text-sm">Il browser non riesce a salvare i dati: spazio esaurito o navigazione privata. Fai un backup dalle Impostazioni.</p>}
        {detail ? (
          <AssetDetail asset={detail} state={states[keyOf(detail.id, timeframe)]} analysis={analyses[detail.id] ?? null}
            settings={settings} equity={equity} committed={committed} trades={trades}
            onOpen={(q, fx) => openTrade(detail, q, fx)} onReload={() => void load(detail, timeframe, true)}
            onCsvChange={() => void load(detail, timeframe)} onRemove={() => removeAsset(detail)} />
        ) : view === 'journal' ? (
          <JournalView trades={trades} settings={settings} equity={equity} dataFor={dataFor}
            onClose={(t) => { const d = dataFor(t); if (d) update(t.id, (x) => closeAtMarket(x, d.lastPrice, Math.floor(Date.now() / 1000), 'Chiusura manuale', x)); }}
            onCancel={(t) => update(t.id, (x) => ({ ...x, status: 'expired', closedAt: Math.floor(Date.now() / 1000) }))}
            onNote={(t, notes) => update(t.id, (x) => ({ ...x, notes }))}
            onDelete={(t) => { if (confirm(`Eliminare il trade su ${t.asset.symbol}? Il suo risultato verrà tolto dal capitale virtuale.`)) setTrades((ts) => ts.filter((x) => x.id !== t.id)); }} />
        ) : view === 'impostazioni' ? (
          <SettingsView settings={settings} set={patch} watchlist={watchlist} trades={trades} onFetchFx={fetchFx} onReset={() => setTrades([])}
            onRestore={(b) => { setSettings((s) => ({ ...DEFAULT_SETTINGS, ...b.settings, twelveDataKey: s.twelveDataKey })); setWatchlist(b.watchlist); setTrades(b.trades); }} />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="Mercato">
                {([['crypto', 'Crypto'], ['stocks', 'Azioni, indici, oro']] as const).map(([id, label]) => (
                  <button key={id} aria-pressed={market === id} onClick={() => setMarket(id)}
                    className={`min-h-9 rounded px-3 text-sm ${market === id ? 'bg-raised font-semibold' : 'text-muted hover:text-fg'}`}>{label}</button>
                ))}
              </div>
              <div className="flex gap-2">
                <select className="field w-auto!" aria-label="Intervallo delle candele" value={timeframe} onChange={(e) => patch({ timeframe: e.target.value as Timeframe })}>
                  {TFS.map((t) => <option key={t} value={t}>{TF_LABEL[t]}</option>)}
                </select>
                <button className="btn" onClick={() => visible.forEach((a) => void load(a, timeframe, true))}><RefreshCw size={16} aria-hidden /> Aggiorna</button>
              </div>
            </div>
            <p className="text-xs text-muted">
              {market === 'crypto' ? 'Con l’app aperta e in primo piano i prezzi si aggiornano da soli ogni minuto.'
                : twelveDataKey ? `Con l’app aperta e in primo piano i prezzi Twelve Data si aggiornano da soli ogni ${stockMinutes} minuti. I CSV restano fermi.`
                  : 'L’aggiornamento automatico richiede una API key.'} I segnali cambiano solo a candela chiusa.
            </p>
            <DemoBanner symbols={demo} />
            <SignalsTable rows={rows} onRemove={removeAsset} />
            <AddAsset key={market} market={market} existing={watchlist} onAdd={(a) => setWatchlist((w) => [...w, a])} />
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
