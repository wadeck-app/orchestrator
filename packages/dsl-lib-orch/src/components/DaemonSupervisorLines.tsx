import React from 'react';
import { Banner, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import type { DaemonInfo } from './daemon-status-model.js';

/** Whether jobs run under a supervisor, and what the late-action window means. Internal: not a DSL node type. */
export function DaemonSupervisorLines({ info }: { info: DaemonInfo }): React.ReactElement {
  const { supervisor, config } = info;
  if (supervisor.active) {
    const minutes = config.lateActionWindowMinutes;
    return (
      <VerticalStack gap="gap-0.5">
        <Text tone="success" text="Jobs run under a supervisor: they keep running while the daemon restarts or updates." />
        <Text
          tone="muted"
          size="xs"
          text={minutes === 0
            ? 'A run that ended while the daemon was down never retries (late-action window: 0).'
            : `A run that ended while the daemon was down still retries if it ended less than ${minutes} min before it came back.`}
        />
      </VerticalStack>
    );
  }
  if (supervisor.requested) {
    return (
      <Banner variant="warning">
        <VerticalStack gap="gap-0.5">
          <Text text="Jobs run without a supervisor: a daemon restart will stop them." />
          {supervisor.note !== undefined && <Text size="xs" text={supervisor.note} />}
        </VerticalStack>
      </Banner>
    );
  }
  return <Text tone="muted" text="Supervisor: off (supervisedJobs: false in config.yml). A daemon restart stops running jobs." />;
}
