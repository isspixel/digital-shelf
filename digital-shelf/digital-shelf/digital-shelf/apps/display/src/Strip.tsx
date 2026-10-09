import { useEffect, useLayoutEffect, useState } from 'react';
import { formatAmount, resolveConfigItem, type PublishedConfig } from '@digital-shelf/shared';

/** Re-evaluates promotion windows as time passes, without any animation. */
function useNow(ms = 5000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/**
 * The continuous black strip. Section widths follow `widthUnits`, so every product sits exactly
 * on the layout grid. Text sizing is done with container query units inside each cell.
 */
export function Strip({ config, onRendered }: { config: PublishedConfig; onRendered: (version: number) => void }) {
  const now = useNow();
  const total = config.items.reduce((n, i) => n + i.widthUnits, 0) || 1;

  // Acknowledge after the browser has laid out this exact configuration.
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => onRendered(config.version));
    return () => cancelAnimationFrame(frame);
  }, [config.version, config.contentHash, onRendered]);

  if (config.items.length === 0) {
    return <div className="grid h-full w-full place-items-center" aria-label="No products on this display" />;
  }

  return (
    <div className="flex h-full w-full" role="list" aria-label="Product prices">
      {config.items.map((item) => {
        const r = resolveConfigItem(item, now);
        const [whole, cents] = formatAmount(r.priceCents).split('.');
        return (
          <div
            key={item.productId}
            role="listitem"
            className="cell relative flex min-w-0 flex-col items-center justify-center overflow-hidden px-[1.2%]"
            style={{ flexGrow: item.widthUnits / total, flexBasis: 0 }}
          >
            {r.discountPercent > 0 && (
              <span
                className="absolute left-[5%] top-[7%] -rotate-[8deg] rounded-[4px] bg-white px-[0.5em] py-[0.22em] font-semibold leading-none text-black"
                style={{ fontSize: 'min(5.2cqh, 4.6cqw, 22px)' }}
                aria-label={`${r.discountPercent} percent discount`}
              >
                −{r.discountPercent}%
              </span>
            )}
            {item.imageUrl && (
              <img
                src={item.imageUrl}
                alt={item.name}
                draggable={false}
                className="mb-[3%] h-[40cqh] max-h-[62cqh] w-auto max-w-[58cqw] object-contain"
              />
            )}
            <div className="flex max-w-full items-baseline justify-center gap-[0.12em] text-white">
              <span className="price-num min-w-0 shrink" style={{ fontSize: 'min(40cqh, 19cqw)' }}>
                {whole}
                {cents !== undefined && <span className="text-[0.55em]">.{cents}</span>}
              </span>
              <span className="shrink-0 font-semibold tracking-[0.04em] text-white/85" style={{ fontSize: 'min(12cqh, 6cqw, 40px)' }}>DH</span>
            </div>
            {r.originalCents !== null && (
              <span className="tabular mt-[1%] text-white/55 line-through" style={{ fontSize: 'min(7cqh, 5cqw, 22px)' }}>
                {formatAmount(r.originalCents)}
              </span>
            )}
            {config.showNames && (
              <span
                className="mt-[2.5%] max-w-full truncate text-center font-normal tracking-[0.01em] text-white/80"
                style={{ fontSize: 'min(8cqh, 6cqw, 26px)' }}
                title={item.name}
              >
                {item.name}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
