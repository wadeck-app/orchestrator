import React from 'react';
import { Banner, Card, HorizontalStack, Notice, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { describeAgo } from '../relative-time.js';
import { DAEMON_STATUS_REFRESH_MS } from './daemon-status-model.js';
import { DaemonCompactLines } from './DaemonCompactLines.js';
import { DaemonSchedulerLines } from './DaemonSchedulerLines.js';
import { DaemonSupervisorLines } from './DaemonSupervisorLines.js';
import { useDaemonInfo } from './useDaemonInfo.js';

// Kept importable from here: the tests and other code reach them through this file.
export { DAEMON_STATUS_REFRESH_MS } from './daemon-status-model.js';
export type { DaemonInfo } from './daemon-status-model.js';

export interface DaemonStatusProps {
  /** How often the status is read again, in milliseconds (default 30 s). */
  refreshMs?: number;
  /**
   * One line for a dashboard tile: "Supervised, all 8 timers armed", or the problem in warning colour. The details
   * (version, uptime, runs, late-action window) stay on the Jobs page, which the line links to.
   */
  compact?: boolean;
}

const STARTED_AT_FORMAT = new Intl.DateTimeFormat([], { dateStyle: 'medium', timeStyle: 'short' });

/**
 * The daemon itself on one card: its version and since when it is up, whether jobs run under a supervisor
 * (and what the late-action window means), the runs going now, and whether every timer is armed. Read every
 * 30 s; a failed refresh keeps the last answer and says so.
 *
 * @registryCategory composite
 * @registryTags daemon status supervisor version scheduler timers
 */
export function DaemonStatus({ refreshMs = DAEMON_STATUS_REFRESH_MS, compact = false }: DaemonStatusProps): React.ReactElement {
  const load = useDaemonInfo(refreshMs);

  const padding = compact ? 'sm' : 'md';
  if (load.state === 'loading') {
    return <Card padding={padding}><Text tone="muted" text="Reading the daemon status..." /></Card>;
  }
  if (load.state === 'error') {
    // A danger Banner is announced as an alert; the message says what failed and what to try.
    return <Banner variant="danger">{load.message}</Banner>;
  }

  const { info } = load;
  const refreshError = load.refreshError !== undefined
    ? <Notice variant="warning" label={`The status could not be refreshed: ${load.refreshError}`} />
    : null;
  if (compact) {
    return (
      <Card padding={padding}>
        <VerticalStack gap="gap-1">
          <DaemonCompactLines info={info} />
          {refreshError}
        </VerticalStack>
      </Card>
    );
  }
  const now = Date.now();
  return (
    <Card padding={padding} header={<Text text={`Daemon v${info.version}`} />}>
      <VerticalStack gap="gap-2">
        <Text tone="muted" size="xs" text={`Up since ${STARTED_AT_FORMAT.format(new Date(info.startedAt))} (${describeAgo(info.startedAt, now)})`} />
        <DaemonSupervisorLines info={info} />
        <HorizontalStack gap="gap-0" align="items-baseline" wrap>
          <Text text={`${info.runs.running} running`} />
          <Text tone="muted" text={`, ${info.runs.supervised} supervised, ${info.runs.followedAgain} followed again after the last start`} />
        </HorizontalStack>
        <DaemonSchedulerLines info={info} />
        {refreshError}
      </VerticalStack>
    </Card>
  );
}
