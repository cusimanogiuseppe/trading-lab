import { ArrowDown, ArrowUp, Minus } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import type { Signal, Source } from '../types';

export function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function SignalBadge({ state }: { state: Signal['state'] }) {
  const s = {
    LONG: { cls: 'bg-up text-ink', Icon: ArrowUp },
    SHORT: { cls: 'bg-down text-ink', Icon: ArrowDown },
    FLAT: { cls: 'bg-raised text-muted', Icon: Minus },
  }[state];
  return (
    <span className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-bold ${s.cls}`}>
      <s.Icon size={13} aria-hidden /> {state}
    </span>
  );
}

const SOURCE: Record<Source, string> = { binance: 'Binance', twelvedata: 'Twelve Data', csv: 'CSV', demo: 'DEMO' };

export function SourceTag({ source }: { source: Source }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${source === 'demo' ? 'bg-demo text-ink' : 'bg-raised text-muted'}`}>
      {SOURCE[source]}
    </span>
  );
}

export function Stat({ label, value, tone, hint }: { label: string; value: ReactNode; tone?: 'up' | 'down'; hint?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`text-lg font-semibold tabular-nums ${tone === 'up' ? 'text-up' : tone === 'down' ? 'text-down' : ''}`}>{value}</dd>
      {hint && <dd className="text-xs text-muted">{hint}</dd>}
    </div>
  );
}

/** Campo numerico: accetta la virgola e applica il valore solo se valido. */
export function NumberField({ label, value, onChange, min, max, suffix, hint, disabled }: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number;
  suffix?: string; hint?: string; disabled?: boolean;
}) {
  const id = useId();
  const show = (v: number) => String(v).replace('.', ',');
  const [text, setText] = useState(show(value));
  // Riscrive il testo solo se il valore cambia da fuori, per non disturbare chi digita "0,05".
  useEffect(() => setText((t) => (t.trim() !== '' && Number(t.trim().replace(',', '.')) === value ? t : show(value))), [value]);
  const parsed = Number(text.trim().replace(',', '.'));
  const valid = text.trim() !== '' && Number.isFinite(parsed) && parsed >= min && parsed <= max;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-muted">{label}{suffix && ` (${suffix})`}</label>
      <input
        id={id} className={`field tabular-nums ${valid ? '' : 'border-down'}`} inputMode="decimal"
        value={text} disabled={disabled} aria-invalid={!valid}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number(e.target.value.trim().replace(',', '.'));
          if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= min && v <= max && !/[,.]$/.test(e.target.value)) onChange(v);
        }}
        onBlur={() => setText(show(value))}
      />
      {!valid ? <p className="mt-1 text-xs text-down">Valore tra {show(min)} e {show(max)}.</p>
        : hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Slider({ label, value, onChange, min, max, step, display }: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step: number; display: string;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex justify-between text-sm">
        <label htmlFor={id} className="text-muted">{label}</label>
        <output htmlFor={id} className="font-medium tabular-nums">{display}</output>
      </div>
      <input id={id} type="range" className="h-8 w-full" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-start gap-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
    </label>
  );
}
