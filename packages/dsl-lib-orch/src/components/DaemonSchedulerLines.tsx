import React from 'react';
import { Banner, HorizontalStack, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { JobLink } from './JobLink.js';
import { timersOk, type DaemonInfo } from './daemon-status-model.js';

/** Whether every timer is armed, else which jobs have a problem. Internal: not a DSL node type. */
export function DaemonSchedulerLines({ info }: { info: DaemonInfo }): React.ReactElement {
  const { armed, desired, problems } = info.scheduler;
  if (timersOk(info)) {
    return <Text tone="success" text={`All ${desired} timers armed.`} />;
  }
  return (
    <Banner variant="warning">
      <VerticalStack gap="gap-0.5">
        <Text text={`${armed} of ${desired} timers armed.`} />
        {problems.map(p => (
          <HorizontalStack key={p.jobId} gap="gap-0" align="items-baseline">
            <JobLink jobId={p.jobId} />
            <Text size="xs" text={`: ${p.problem}`} />
          </HorizontalStack>
        ))}
      </VerticalStack>
    </Banner>
  );
}
