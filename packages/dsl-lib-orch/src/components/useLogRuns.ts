import { useEffect, useState } from 'react';
import { RUN_LIST_POLL_MS, type RunEntry } from './log-viewer-model.js';

/**
 * The run list of the job, newest first, and the name of the newest one (display only: it does not pin).
 * Re-fetched while the page is open so a run that starts now appears in the selector instead of needing a reload.
 */
export function useLogRuns(jobId: string, apiBase: string): { runs: RunEntry[]; latestRunName: string } {
  const [runs, setRuns] = useState<RunEntry[]>([]);
  // What the selector shows while nothing is pinned: the newest run is what the live tail is on.
  const [latestRunName, setLatestRunName] = useState<string>('');

  useEffect(() => {
    const load = (): void => {
      fetch(`${apiBase}/api/logs/${jobId}/runs`)
        .then(r => r.ok ? r.json() as Promise<RunEntry[]> : [])
        .then(data => {
          setRuns(data);
          // Newest first, per the endpoint. Display only - it does not pin.
          setLatestRunName(data[0]?.name ?? '');
        })
        .catch(() => {});
    };
    load();
    const interval = setInterval(load, RUN_LIST_POLL_MS);
    return () => { clearInterval(interval); };
  }, [jobId, apiBase]);

  return { runs, latestRunName };
}
