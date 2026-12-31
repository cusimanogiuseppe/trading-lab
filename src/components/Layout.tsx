import { BookOpen, LineChart, Settings as Gear, TriangleAlert } from 'lucide-react';

export type View = 'segnali' | 'journal' | 'impostazioni';

const NAV = [
  { id: 'segnali', label: 'Segnali', Icon: LineChart },
  { id: 'journal', label: 'Journal', Icon: BookOpen },
  { id: 'impostazioni', label: 'Impostazioni', Icon: Gear },
] as const;

export function Header({ view }: { view: View }) {
  return (
    <header className="border-b border-line bg-panel">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4">
        <a href="#segnali" className="py-3 font-semibold">
          Trading Lab <span className="ml-1 rounded border border-line px-1.5 py-0.5 text-xs font-medium text-muted">simulazione</span>
        </a>
        <nav className="-mx-1 flex" aria-label="Sezioni">
          {NAV.map(({ id, label, Icon }) => (
            <a key={id} href={`#${id}`} aria-current={view === id ? 'page' : undefined}
              className={`flex min-h-11 items-center gap-1.5 border-b-2 px-3 text-sm ${view === id ? 'border-info text-fg' : 'border-transparent text-muted hover:text-fg'}`}>
              <Icon size={16} aria-hidden /> {label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}

export function DemoBanner({ symbols }: { symbols: string[] }) {
  if (!symbols.length) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg bg-demo p-4 text-ink">
      <TriangleAlert className="mt-0.5 shrink-0" size={20} aria-hidden />
      <div>
        <p className="font-bold">MODALITÀ DEMO: dati simulati</p>
        <p className="text-sm">
          I prezzi di {symbols.join(', ')} sono inventati. Per usare dati reali inserisci una API key
          nelle <a className="font-semibold underline" href="#impostazioni">Impostazioni</a> o carica un CSV dalla scheda dello strumento.
        </p>
      </div>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="mt-10 border-t border-line bg-panel">
      <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-sm text-muted">
        <p>
          <strong className="text-fg">Avvertenza.</strong> Strumento educativo e analitico: non è consulenza finanziaria
          né sollecitazione all’investimento. Non invia ordini reali. I segnali sono regole meccaniche che possono
          sbagliare e i risultati simulati non garantiscono quelli futuri.
        </p>
        <p>
          Dati crypto: Binance. Dati azionari: Twelve Data o file caricati da te. Grafici:{' '}
          <a className="underline" href="https://www.tradingview.com/" target="_blank" rel="noreferrer">TradingView Lightweight Charts</a>.
        </p>
      </div>
    </footer>
  );
}
