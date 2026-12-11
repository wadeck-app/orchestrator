import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { isJobRunning as jobHasOpenRun, type RuntimeEntry } from '../types.js';

/**
 * Whether the job has an open run, polled every 2 s.
 *
 * `null` until the first status response: "not known yet" is not the same answer as "not running".
 *
 * Conflating them made the chip claim "Ended" for the moment before the first poll returned,
 * on a job that was in fact running - the same false signal it exists to avoid, pointing the other
 * way. Anything reading this has to decide what to do with `null` rather than get `false` by default.
 */
export function useJobRunning(jobId: string, apiBase: string): [boolean | null, Dispatch<SetStateAction<boolean | null>>] {
  const [isJobRunning, setIsJobRunning] = useState<boolean | null>(null);

  // Check if job is currently running
  useEffect(() => {
    const checkJobStatus = (): void => {
      fetch(`${apiBase}/api/jobs/${jobId}`)
        .then(r => r.ok ? r.json() as Promise<{ job: unknown; runHistory: RuntimeEntry[] }> : null)
        .then(data => {
          if (data?.runHistory) {
            setIsJobRunning(jobHasOpenRun(data.runHistory));
          }
        })
        .catch(() => {});
    };

    checkJobStatus();
    const interval = setInterval(checkJobStatus, 2000);
    return () => { clearInterval(interval); };
  }, [jobId, apiBase]);

  return [isJobRunning, setIsJobRunning];
}
