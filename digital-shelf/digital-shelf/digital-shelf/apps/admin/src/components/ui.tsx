import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'accent' | 'muted';

const TONES: Record<Tone, string> = {
  neutral: 'bg-charcoal-100 text-charcoal-800 ring-charcoal-200',
  ok: 'bg-[var(--color-ok-soft)] text-[var(--color-ok)] ring-[#c3e0cd]',
  warn: 'bg-[var(--color-warn-soft)] text-[var(--color-warn)] ring-[#ecdcb2]',
  danger: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)] ring-[#eccaca]',
  accent: 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] ring-[#c3dddb]',
  muted: 'bg-white text-charcoal-400 ring-charcoal-200',
};

export function Badge({ tone = 'neutral', children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone]}`}>
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${tone === 'ok' ? 'bg-[var(--color-ok)]' : tone === 'warn' ? 'bg-[var(--color-warn)]' : tone === 'danger' ? 'bg-[var(--color-danger)]' : 'bg-charcoal-400'}`} />}
      {children}
    </span>
  );
}

export function Card({ title, subtitle, actions, children, className = '' }: { title?: string; subtitle?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`fade-in rounded-2xl border border-charcoal-200/70 bg-white shadow-[var(--shadow-card)] ${className}`}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-charcoal-100 px-5 py-4 sm:px-6">
          <div>
            {title && <h2 className="text-sm font-semibold text-charcoal-900">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-charcoal-400">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5 sm:p-6">{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-charcoal-900 sm:text-[26px]">{title}</h1>
        <p className="mt-1 max-w-2xl text-sm text-charcoal-400">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BTN: Record<BtnVariant, string> = {
  primary: 'bg-gradient-to-b from-navy-700 to-navy-900 text-white shadow-sm shadow-navy-950/20 ring-1 ring-inset ring-white/10 hover:brightness-110',
  secondary: 'bg-white text-charcoal-900 shadow-sm ring-1 ring-inset ring-charcoal-200 hover:bg-charcoal-50 hover:ring-charcoal-300',
  ghost: 'text-charcoal-600 hover:bg-charcoal-100',
  danger: 'bg-white text-[var(--color-danger)] ring-1 ring-inset ring-[#eccaca] hover:bg-[var(--color-danger-soft)]',
};

export function Button({ variant = 'secondary', size = 'md', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; size?: 'sm' | 'md' }) {
  const sz = size === 'sm' ? 'h-8 px-2.5 text-xs' : 'h-9 px-3.5 text-sm';
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 ${sz} ${BTN[variant]} ${className}`}
    />
  );
}

const INPUT = 'w-full rounded-lg border border-charcoal-200 bg-white px-3 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-400 transition-colors focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:bg-charcoal-50 disabled:text-charcoal-400';

export function Field({ label, error, hint, children, id }: { label: string; error?: string; hint?: string; children: ReactNode; id?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-charcoal-600">{label}</label>
      {children}
      {error ? <p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p> : hint ? <p className="text-xs text-charcoal-400">{hint}</p> : null}
    </div>
  );
}

export function Input({ error, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { error?: string }) {
  return <input {...props} aria-invalid={!!error} className={`${INPUT} ${error ? 'border-[var(--color-danger)]' : ''} ${className}`} />;
}

export function Select({ error, className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { error?: string }) {
  return <select {...props} aria-invalid={!!error} className={`${INPUT} pr-8 ${error ? 'border-[var(--color-danger)]' : ''} ${className}`}>{children}</select>;
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${INPUT} min-h-20 ${className}`} />;
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: Tone }) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-charcoal-200/70 bg-white p-5 shadow-[var(--shadow-card)] transition-shadow duration-200 hover:shadow-[0_8px_24px_-10px_rgb(15_27_48/0.18)]">
      <span aria-hidden className={`absolute inset-x-5 top-0 h-0.5 rounded-b-full ${tone === 'danger' ? 'bg-[var(--color-danger)]' : tone === 'warn' ? 'bg-[var(--color-warn)]' : tone === 'ok' ? 'bg-[var(--color-ok)]' : 'bg-accent/70'}`} />
      <p className="text-xs font-medium uppercase tracking-wide text-charcoal-400">{label}</p>
      <p className={`tabular mt-2.5 text-3xl font-semibold tracking-tight ${tone === 'danger' ? 'text-[var(--color-danger)]' : tone === 'warn' ? 'text-[var(--color-warn)]' : 'text-charcoal-900'}`}>{value}</p>
      {hint && <p className="mt-1.5 text-xs text-charcoal-400">{hint}</p>}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-charcoal-200 px-6 py-10 text-center">
      <p className="text-sm font-medium text-charcoal-800">{title}</p>
      <p className="max-w-sm text-xs text-charcoal-400">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Notice({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <div role="status" className={`rounded-xl px-3.5 py-2.5 text-sm ring-1 ring-inset ${TONES[tone]}`}>{children}</div>;
}

export function Modal({ open, title, onClose, children, footer, width = 'max-w-lg' }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Keep the latest close handler in a ref so re-renders do not re-run the focus effect.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fade-in absolute inset-0 bg-navy-950/55 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`pop-in relative w-full ${width} rounded-2xl bg-white shadow-[var(--shadow-pop)] ring-1 ring-black/5`}>
        <div className="flex items-center justify-between border-b border-charcoal-100 px-5 py-4">
          <h3 id={titleId} className="text-sm font-semibold text-charcoal-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="grid h-8 w-8 place-items-center rounded-lg text-charcoal-400 transition-colors hover:bg-charcoal-100 hover:text-charcoal-900"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg></button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-charcoal-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Lightweight toast: shows real outcomes only. Callers pass the message from an actual operation result. */
type ToastItem = { id: number; tone: Tone; text: string };
let pushToast: ((t: Omit<ToastItem, 'id'>) => void) | null = null;
export function toast(tone: Tone, text: string): void {
  pushToast?.({ tone, text });
}
export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    let n = 0;
    pushToast = (t) => {
      const id = ++n;
      setItems((xs) => [...xs, { ...t, id }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4200);
    };
    return () => { pushToast = null; };
  }, []);
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2">
      {items.map((t) => (
        <div key={t.id} className="pop-in pointer-events-auto shadow-[var(--shadow-card)]">
          <Notice tone={t.tone}>{t.text}</Notice>
        </div>
      ))}
    </div>
  );
}

export function Table({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="-mx-5 overflow-x-auto">
      <table aria-label={label} className="w-full min-w-[640px] border-separate border-spacing-0 text-left text-sm">
        {children}
      </table>
    </div>
  );
}
export const th = 'border-b border-charcoal-100 bg-charcoal-50/60 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-charcoal-400 first:rounded-tl-none';
export const td = 'border-b border-charcoal-100/70 px-5 py-3.5 align-middle text-sm text-charcoal-800';

export function Confirm({ open, title, body, confirmLabel, tone = 'primary', onConfirm, onClose }: {
  open: boolean; title: string; body: ReactNode; confirmLabel: string; tone?: BtnVariant; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onClose} footer={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant={tone} onClick={onConfirm}>{confirmLabel}</Button>
      </>
    }>
      <div className="text-sm text-charcoal-600">{body}</div>
    </Modal>
  );
}

export function useTick(ms = 15000): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setT(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

/** Loading placeholder with the same geometry as the content it replaces. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

/** Horizontal bar chart built from plain divs (no charting library). Values are shown as text too. */
export function BarChart({ items, label, unit = '' }: { items: { label: string; value: number; tone?: 'accent' | 'ok' | 'warn' | 'danger' }[]; label: string; unit?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const fill = { accent: 'bg-accent', ok: 'bg-[var(--color-ok)]', warn: 'bg-[var(--color-warn)]', danger: 'bg-[var(--color-danger)]' };
  return (
    <ul aria-label={label} className="flex flex-col gap-3.5">
      {items.map((i) => (
        <li key={i.label} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-charcoal-600">{i.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-charcoal-100" aria-hidden>
            <span className={`block h-full rounded-full transition-[width] duration-500 ease-out ${fill[i.tone ?? 'accent']}`} style={{ width: `${(i.value / max) * 100}%` }} />
          </span>
          <span className="tabular min-w-[2.5rem] text-right font-medium text-charcoal-900">{i.value}{unit}</span>
        </li>
      ))}
    </ul>
  );
}
