import { useEffect, useRef } from 'react';
import { overrunOf, REFRESH_TICK_MS, SLOW_AFTER_MS, SLOW_EVERY_TICKS, type JobWithUptime } from './job-grid-model.js';

export function useRefreshPastEta(items: JobWithUptime[] | undefined, onRefreshWanted: (() => void) | undefined): void {
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const callbackRef = useRef(onRefreshWanted);
  callbackRef.current = onRefreshWanted;
  const enabled = onRefreshWanted !== undefined;
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let ticks = 0;
    const id = setInterval(() => {
      const over = overrunOf(itemsRef.current, Date.now());
      if (over === null) {
        ticks = 0;
        return;
      }
      ticks += 1;
      if (over > SLOW_AFTER_MS && ticks % SLOW_EVERY_TICKS !== 0) {
        return;
      }
      callbackRef.current?.();
    }, REFRESH_TICK_MS);
    return () => clearInterval(id);
  }, [enabled]);
}
