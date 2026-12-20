import React, { useEffect, useRef } from 'react';
import { dismissAlert, pushAlert } from '@wadeck-app/app-core-sdk/alerts';
import { useFailures } from '../hooks/useFailures.js';
import { runLogPath } from './RunLogLink.js';

export interface FailureOverlayProps {
  /** How often the failures are fetched again, in milliseconds. */
  refreshMs?: number;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// One failed run is one alert; the same id is the same card, so a later poll never makes a second one. A run has its own
// start time: a later failure of the same job is a new alert.
function alertId(jobId: string, startedAt: string | undefined): string {
  return `orch-failure:${jobId}@${startedAt ?? ''}`;
}

/**
 * The failed runs as alerts of the shell (app-core owns the corner, the number shown, the close buttons and "Dismiss all"),
 * with the polling and acknowledging built in, for a host that mounts it once and wants it on every page (an app-core
 * overlay widget). It draws nothing itself. Closing a card with its X only hides it here; "Acknowledge" tells the daemon,
 * and a failure acknowledged elsewhere disappears at the next poll. orch-app has no shell: it draws FailureBanner itself.
 *
 * @registryCategory composite
 * @registryTags failures notifications overlay alert
 */
export function FailureOverlay({ refreshMs }: FailureOverlayProps): null {
  const { failures, acknowledgeOne } = useFailures(undefined, refreshMs);
  // The click handlers of the alerts are created once per alert: they go through the latest function, not a stale one.
  const acknowledge = useRef(acknowledgeOne);
  acknowledge.current = acknowledgeOne;
  const shown = useRef(new Set<string>());

  useEffect(() => {
    const wanted = new Set<string>();
    for (const f of failures) {
      const id = alertId(f.jobId, f.entry.startedAt);
      wanted.add(id);
      // Pushed once: an alert the user closed stays closed, and pushing its id again at every poll would bring it back.
      if (shown.current.has(id)) {
        continue;
      }
      const time = f.entry.startedAt ? ` · ${formatTime(f.entry.startedAt)}` : '';
      pushAlert({
        id,
        tone: 'danger',
        title: f.jobLabel ?? f.jobId,
        message: `exit ${f.entry.exitCode ?? '?'}${time}`,
        actions: [
          // A run without a start time cannot be addressed, so it gets no link rather than a dead one.
          ...(f.entry.startedAt ? [{ label: 'Log', href: runLogPath(f.jobId, f.entry.startedAt) }] : []),
          { label: 'Acknowledge', onClick: () => acknowledge.current(f.jobId) },
        ],
      });
    }
    for (const id of shown.current) {
      if (!wanted.has(id)) {
        dismissAlert(id);
      }
    }
    shown.current = wanted;
  }, [failures]);

  // Leaving the page (or the widget) takes its alerts with it: they would otherwise outlive the poll that keeps them true.
  useEffect(() => () => {
    for (const id of shown.current) {
      dismissAlert(id);
    }
    shown.current = new Set();
  }, []);

  return null;
}
