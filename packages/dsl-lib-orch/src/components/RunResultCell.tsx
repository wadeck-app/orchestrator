import React from 'react';
import { Badge, HorizontalStack } from '@wadeck-app/dsl-ui';
import { isRunActive, isRunCancelled, isRunSkipped, runEndReason, type RuntimeEntry } from '../types.js';
import { JobStatusBadge } from './JobStatusBadge.js';
import { LateMarker } from './LateMarker.js';
import { JOB_STATUS_VARIANT } from './JobStatusPill.js';

/** The Result column of a run: outcome badge, late marker, supervised badge. Internal: not a DSL node type. */
export function RunResultCell({ entry }: { entry: RuntimeEntry }): React.ReactElement {
  return (
    <HorizontalStack gap="gap-1.5" align="items-center">
      {entry.orphaned === true && !isRunActive(entry) ? (
        // The daemon that spawned the run died, so nobody saw it end: neither a failure nor a
        // cancellation by the user, and not the JobStatusBadge's call to make (no such prop).
        <Badge
          label="Interrupted"
          variant={JOB_STATUS_VARIANT.interrupted}
          tone="subtle"
          title="The daemon stopped while this run was going, so how it ended was never seen. Not a failure of the job."
        />
      ) : (
        <JobStatusBadge
          exitCode={entry.exitCode}
          running={isRunActive(entry)}
          cancelled={isRunCancelled(entry)}
          skipped={isRunSkipped(entry)}
          endReason={runEndReason(entry)}
        />
      )}
      {entry.late === true && !isRunActive(entry) && <LateMarker />}
      {entry.supervised === true && (
        <Badge
          label="supervised"
          variant="default"
          tone="subtle"
          title="Ran under its own supervisor process: it survives a daemon restart and is picked up again after it."
        />
      )}
    </HorizontalStack>
  );
}
