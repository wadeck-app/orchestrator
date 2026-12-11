import { useEffect, useState } from 'react';
import { getErrorMessage } from '../types.js';
import { getApiBase } from '../runtime-config.js';
import type { Baseline, BaselineState } from './run-history-model.js';

/** One request per history view: the baseline is the same for every row. */
export function useBaseline(jobId: string | undefined): BaselineState {
  const [result, setResult] = useState<BaselineState>({ state: 'loading' });
  useEffect(() => {
    if (jobId === undefined) {
      return undefined;
    }
    let cancelled = false;
    setResult({ state: 'loading' });
    fetch(`${getApiBase()}/api/jobs/${encodeURIComponent(jobId)}/resource-baseline`)
      .then(async res => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as Baseline | null;
      })
      .then(baseline => { if (!cancelled) { setResult({ state: 'ready', baseline }); } })
      .catch((err: unknown) => { if (!cancelled) { setResult({ state: 'failed', message: getErrorMessage(err) }); } });
    return () => { cancelled = true; };
  }, [jobId]);
  return result;
}
