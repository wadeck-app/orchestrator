import { useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../types.js';
import { getApiBase } from '../runtime-config.js';
import { DaemonStatusRefusal, failureMessage, type DaemonInfo, type DaemonLoad } from './daemon-status-model.js';

/** Reads GET /api/daemon now and every refreshMs; a failed refresh keeps the last answer and says so. */
export function useDaemonInfo(refreshMs: number): DaemonLoad {
  const [load, setLoad] = useState<DaemonLoad>({ state: 'loading' });
  const generation = useRef(0);

  const fetchOnce = useCallback(async (): Promise<void> => {
    const mine = ++generation.current;
    try {
      const res = await fetch(`${getApiBase()}/api/daemon`);
      if (!res.ok) {
        throw new DaemonStatusRefusal(await failureMessage(res));
      }
      const info = (await res.json()) as DaemonInfo;
      if (mine === generation.current) {
        setLoad({ state: 'ready', info });
      }
    } catch (err) {
      if (mine !== generation.current) {
        return;
      }
      const message = err instanceof DaemonStatusRefusal
        ? getErrorMessage(err)
        : `Could not reach the dashboard server (${getErrorMessage(err)}). Check that it is running, then reload this page.`;
      setLoad(prev => (prev.state === 'ready' ? { ...prev, refreshError: message } : { state: 'error', message }));
    }
  }, []);

  useEffect(() => {
    void fetchOnce();
    const timer = setInterval(() => { void fetchOnce(); }, refreshMs);
    return () => {
      generation.current++;
      clearInterval(timer);
    };
  }, [fetchOnce, refreshMs]);

  return load;
}
