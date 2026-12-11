import { useCallback } from 'react';
import type { useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
import { getErrorMessage } from '../types.js';
import { postTrigger } from '../trigger-job.js';
import { deleteJob, elevateForJobWrites } from '../job-delete.js';
import { getApiBase } from '../runtime-config.js';

type Dialogs = Pick<ReturnType<typeof useConfirmNotifyDialog>, 'confirm' | 'notify'>;

export interface BulkCallbacks {
  onBulkEnable?: (ids: string[]) => void;
  onBulkDisable?: (ids: string[]) => void;
  onBulkTrigger?: (ids: string[]) => void;
  onBulkDelete?: (ids: string[]) => void;
  onAfterBulk?: () => void;
}

/** The four bulk actions of the selection; a page-owned callback replaces the fan-out of its action. */
export function useBulkActions(selected: Set<string>, clear: () => void, callbacks: BulkCallbacks, { confirm, notify }: Dialogs) {
  const { onBulkEnable, onBulkDisable, onBulkTrigger, onBulkDelete, onAfterBulk } = callbacks;
  const handleBulkEnable = useCallback(async () => {
    const ids = [...selected];
    if (onBulkEnable) { onBulkEnable(ids); clear(); return; }
    await Promise.allSettled(ids.map(id => fetch(`${getApiBase()}/api/jobs/${id}/enable`, { method: 'POST' }))); clear(); onAfterBulk?.();
  }, [selected, clear, onBulkEnable, onAfterBulk]);
  const handleBulkDisable = useCallback(async () => {
    const ids = [...selected];
    if (onBulkDisable) { onBulkDisable(ids); clear(); return; }
    await Promise.allSettled(ids.map(id => fetch(`${getApiBase()}/api/jobs/${id}/disable`, { method: 'POST' }))); clear(); onAfterBulk?.();
  }, [selected, clear, onBulkDisable, onAfterBulk]);
  const handleBulkTrigger = useCallback(async () => {
    const ids = [...selected];
    if (onBulkTrigger) { onBulkTrigger(ids); clear(); return; }
    const outcomes = await Promise.allSettled(ids.map(id => postTrigger(id)));
    clear();
    onAfterBulk?.();
    // Silent when everything started. Otherwise the count is the report: dropping the responses made
    // "three started" and "none started" look identical.
    const refused = outcomes.filter(o => o.status === 'fulfilled' && o.value !== undefined).length;
    const failures = outcomes.flatMap(o => (o.status === 'rejected' ? [getErrorMessage(o.reason)] : []));
    if (refused === 0 && failures.length === 0) {
      return;
    }
    const started = outcomes.length - refused - failures.length;
    const parts = [`${started} started`];
    if (refused > 0) {
      parts.push(`${refused} already running`);
    }
    if (failures.length > 0) {
      parts.push(`${failures.length} failed`);
    }
    void notify({
      title: 'Not every job was started',
      message: failures.length > 0 ? `${parts.join(', ')}. ${[...new Set(failures)].join('; ')}` : `${parts.join(', ')}.`,
    });
  }, [selected, clear, onBulkTrigger, onAfterBulk, notify]);
  // Asks in the app's own dialog rather than the browser's. A native confirm() blocks the page and
  // cannot be styled, which for "delete N jobs" is the moment the reader most needs to be sure what
  // they are looking at. See useConfirmNotifyDialog (dsl-ui).
  //
  // The prompt is outside the onBulkDelete branch on purpose: a page that owns the deletion still
  // wants it confirmed, and the earlier ordering made this dialog dead code anywhere the DSL wired
  // the output.
  const handleBulkDelete = useCallback(() => {
    const ids = [...selected];
    void confirm({
      title: `Delete ${ids.length} job${ids.length === 1 ? '' : 's'}?`,
      message: 'Their definitions are removed. Run history and logs are not.',
      confirmLabel: 'Delete',
    }).then((yes) => {
      if (!yes) { return; }
      if (onBulkDelete) { onBulkDelete(ids); clear(); return; }
      // The PIN once for the whole batch (inside app-core), then the deletions; the ones that failed are named, not dropped.
      void (async () => {
        try {
          await elevateForJobWrites();
        } catch (err) {
          void notify({ title: 'Nothing was deleted', message: getErrorMessage(err) });
          return;
        }
        const results = await Promise.allSettled(ids.map(id => deleteJob(id)));
        const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [`"${ids[i]}": ${getErrorMessage(r.reason)}`] : []));
        if (failed.length > 0) {
          void notify({ title: `${failed.length} of ${ids.length} not deleted`, message: failed.join(', ') });
        }
        clear();
        onAfterBulk?.();
      })();
    });
  }, [selected, clear, onBulkDelete, onAfterBulk, confirm, notify]);

  return { handleBulkEnable, handleBulkDisable, handleBulkTrigger, handleBulkDelete };
}
