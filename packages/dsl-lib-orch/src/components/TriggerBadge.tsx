import React from 'react';
import { Badge } from '@wadeck-app/dsl-ui';
import type { TriggerSource } from '../types.js';

export interface TriggerBadgeProps { source?: TriggerSource; }

/**
 * @registryCategory atomic
 * @registryTags badge trigger source manual cron retry
 */
export function TriggerBadge({ source }: TriggerBadgeProps): React.ReactElement {
  const s = source ?? { kind: 'cron' as const };
  if (s.kind === 'cron') {
    return <Badge label="cron" variant="default" tone="subtle" />;
  }
  if (s.kind === 'dependency') {
    return <Badge label={`dep: ${s.dependsOnJobId}`} variant="default" tone="subtle" />;
  }
  // Neither the muted look of an automatic start nor the primary look of a person: a retry is the
  // daemon reacting to a failure, and the amber ties it to the run it follows.
  if (s.kind === 'retry') {
    return (
      <Badge
        label={`retry #${s.attempt}`}
        variant="warning"
        tone="subtle"
        title={`Started again by the daemon after a retryable exit code (attempt ${s.attempt})`}
      />
    );
  }
  // The daemon bringing a job back under its restartOnExit policy: same amber as a retry, another word.
  if (s.kind === 'restart') {
    return (
      <Badge
        label={`restart #${s.attempt}`}
        variant="warning"
        tone="subtle"
        title={`Started again by the daemon after the job exited (restartOnExit, restart ${s.attempt})`}
      />
    );
  }
  const label = s.ip ? `manual - ${s.ip}` : 'manual';
  return <Badge label={label} variant="primary" tone="subtle" title={s.userAgent} />;
}
