import { useEffect, useState } from 'react';
import { COUNT_UP_MS, countUpValue } from '../lib/yearInReview/video';

/**
 * Counts from 0 to `target` with an ease-out curve once `delayMs` has passed.
 * With `animate` false (reduced motion, or a static preview) it returns the
 * target straight away.
 */
export function useCountUp(target: number, { animate, delayMs = 0, durationMs = COUNT_UP_MS }: { animate: boolean; delayMs?: number; durationMs?: number }): number {
  const [value, setValue] = useState(animate ? 0 : target);

  useEffect(() => {
    if (!animate) { setValue(target); return; }
    setValue(0);
    const start = Date.now() + delayMs;
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const step = () => {
      const v = countUpValue(target, Date.now() - start, durationMs);
      setValue(v);
      if (v !== target) raf = requestAnimationFrame(step);
    };
    timer = setTimeout(() => { raf = requestAnimationFrame(step); }, delayMs);
    return () => {
      if (timer) clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [target, animate, delayMs, durationMs]);

  return value;
}
