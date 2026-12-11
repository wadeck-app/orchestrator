import { useState } from 'react';
import type { useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
import { getErrorMessage } from '../types.js';
import { postRestart, readErrorSentence } from '../trigger-job.js';

type Dialogs = Pick<ReturnType<typeof useConfirmNotifyDialog>, 'confirm' | 'notify'>;

/** Kill and Restart of the running job, each behind the app's own confirmation. `hideRunning` is called once a kill went through. */
export function useJobKillRestart(jobId: string, apiBase: string, hideRunning: () => void, { confirm, notify }: Dialogs) {
  const [killing, setKilling] = useState(false);
  const [restarting, setRestarting] = useState(false);

  // Asks, then kills. The gate used to be a bare confirm(), which blocks the page and cannot be
  // styled -- inside a terminal pane it also arrives in the browser's chrome, nothing like what the
  // reader is looking at. See useConfirmNotifyDialog (dsl-ui).
  const handleKillJob = (): void => {
    void confirm({
      title: `Kill running job "${jobId}"?`,
      message: 'The process and its children stop immediately. The run is recorded as cancelled.',
      confirmLabel: 'Kill',
    }).then((yes) => {
      if (yes) { void killNow(); }
    });
  };

  const killNow = async (): Promise<void> => {
    setKilling(true);
    try {
      const res = await fetch(`${apiBase}/api/jobs/${jobId}/kill`, { method: 'POST' });
      if (!res.ok) {
        // The app's own dialog, for the same reason as the confirmation above. See useConfirmNotifyDialog (dsl-ui).
        void notify({ title: 'Could not kill the process', message: await readErrorSentence(res, `Failed to kill job (HTTP ${res.status})`) });
        return;
      }
      // Hide the button right away; the status poll re-shows it if a new run starts.
      hideRunning();
    } catch (err) {
      void notify({ title: 'Could not kill the process', message: getErrorMessage(err) });
    } finally {
      setKilling(false);
    }
  };

  // Ends the running instance and starts the job again, the same daemon call as the job page's Restart. Asks first,
  // like Kill: the run in progress is lost.
  const handleRestartJob = (): void => {
    void confirm({
      title: 'Restart this job?',
      message: `Restart "${jobId}"? The running instance is ended, then started again.`,
      confirmLabel: 'Yes, restart',
      confirmVariant: 'primary',
    }).then((yes) => {
      if (yes) { void restartNow(); }
    });
  };

  const restartNow = async (): Promise<void> => {
    setRestarting(true);
    try {
      const result = await postRestart(jobId, apiBase);
      if (result.started) {
        void notify({ title: 'Restarted', message: `"${jobId}" was restarted (new pid ${result.pid ?? 'unknown'}).` });
      } else {
        void notify({
          title: 'Not restarted',
          message: `${result.wasRunning ? 'The running instance was ended but the job was not started again. ' : ''}${result.reason ?? 'The daemon gave no reason.'}`,
        });
      }
    } catch (err) {
      void notify({ title: 'Restart failed', message: getErrorMessage(err) });
    } finally {
      setRestarting(false);
    }
  };

  return { killing, restarting, handleKillJob, handleRestartJob };
}
