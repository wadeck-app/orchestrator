import { useCallback } from 'react';
import type { useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
import { getErrorMessage } from '../types.js';
import { postTrigger, readErrorSentence } from '../trigger-job.js';
import { getApiBase } from '../runtime-config.js';

type Dialogs = Pick<ReturnType<typeof useConfirmNotifyDialog>, 'confirm' | 'notify'>;

export interface JobActionCallbacks {
  onToggle?: (id: string, enabled: boolean) => void;
  onToggleJob?: (payload: { id: string; action: 'enable' | 'disable' }) => void;
  onAfterTrigger?: () => void;
}

/** The per-job actions of the grid and its list view: Run now (card and row) and the enable toggle. */
export function useJobActions({ onToggle, onToggleJob, onAfterTrigger }: JobActionCallbacks, { confirm, notify }: Dialogs) {
  // The card's TriggerButton shows a refusal itself, so this only has to hand the result back. The
  // page is told in `finally`: a refused or failed run can still have changed what the page shows.
  const handleTrigger = useCallback(async (id: string, opts?: { force: true }) => {
    try {
      return await postTrigger(id, opts);
    } finally {
      onAfterTrigger?.();
    }
  }, [onAfterTrigger]);

  // The list view's Run now is a plain button with no state of its own, so the outcome goes in the
  // app's dialog: a refusal offers to run anyway, and a failure says what failed.
  const handleRowTrigger = useCallback(async (id: string, label: string, opts?: { force: true }): Promise<void> => {
    try {
      const refused = await handleTrigger(id, opts);
      if (refused) {
        void confirm({
          title: `"${label}" is already running`,
          message: `${refused.running} of ${refused.maxConcurrency} allowed run${refused.maxConcurrency === 1 ? ' is' : 's are'} active, so nothing was started. Start another anyway?`,
          confirmLabel: 'Run anyway',
          confirmVariant: 'primary',
        }).then((yes) => {
          if (yes) { void handleRowTrigger(id, label, { force: true }); }
        });
      }
    } catch (err) {
      void notify({ title: `Could not start "${label}"`, message: getErrorMessage(err) });
    }
  }, [handleTrigger, confirm, notify]);

  const handleToggle = useCallback(async (id: string, enabled: boolean) => {
    if (onToggleJob) { onToggleJob({ id, action: enabled ? 'enable' : 'disable' }); return; }
    if (onToggle) { onToggle(id, enabled); return; }
    const res = await fetch(`${getApiBase()}/api/jobs/${id}/${enabled ? 'enable' : 'disable'}`, { method: 'POST' });
    if (!res.ok) { throw new Error(await readErrorSentence(res)); }
  }, [onToggle, onToggleJob]);

  return { handleTrigger, handleRowTrigger, handleToggle };
}
