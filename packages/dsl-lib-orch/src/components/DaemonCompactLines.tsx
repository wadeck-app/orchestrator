import React from 'react';
import { Banner, HorizontalStack, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { JobLink } from './JobLink.js';
import { PageLink } from './PageLink.js';
import { COMPACT_NAMED_PROBLEMS, timersOk, type DaemonInfo } from './daemon-status-model.js';

/** The one-line status of a dashboard tile. Internal: not a DSL node type. */
export function DaemonCompactLines({ info }: { info: DaemonInfo }): React.ReactElement {
  const { supervisor } = info;
  const { armed, desired, problems } = info.scheduler;
  const allArmed = timersOk(info);
  if (supervisor.active && allArmed) {
    return (
      <HorizontalStack gap="gap-2" align="items-baseline" wrap>
        <Text tone="success" text={`Supervised, all ${desired} timers armed`} />
        <PageLink path="/">Details</PageLink>
      </HorizontalStack>
    );
  }
  const named = problems.slice(0, COMPACT_NAMED_PROBLEMS);
  const more = problems.length - named.length;
  return (
    <VerticalStack gap="gap-1">
      {supervisor.active && <Text tone="success" text="Supervised" />}
      {!supervisor.active && supervisor.requested && (
        <Banner variant="warning">Not supervised: a daemon restart stops running jobs</Banner>
      )}
      {!supervisor.active && !supervisor.requested && (
        <Banner variant="warning">Supervisor off: a daemon restart stops running jobs</Banner>
      )}
      {allArmed
        ? <Text tone="success" text={`All ${desired} timers armed`} />
        : (
          <Banner variant="warning">
            <HorizontalStack gap="gap-1" align="items-baseline" wrap>
              <Text text={`${armed} of ${desired} timers armed${named.length > 0 ? ':' : ''}`} />
              {named.map((p, i) => (
                <HorizontalStack key={p.jobId} gap="gap-0" align="items-baseline">
                  <JobLink jobId={p.jobId} />
                  {(i < named.length - 1 || more > 0) && <Text text="," />}
                </HorizontalStack>
              ))}
              {more > 0 && <Text text={`+${more} more`} />}
            </HorizontalStack>
          </Banner>
        )}
      <PageLink path="/">Details</PageLink>
    </VerticalStack>
  );
}
