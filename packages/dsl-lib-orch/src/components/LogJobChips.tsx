import React from 'react';
import { ChipButton } from '@wadeck-app/dsl-ui';

export interface LogJobChipsProps {
  jobId: string;
  /** Both chips are only there while the job runs. */
  isJobRunning: boolean | null;
  restarting: boolean;
  killing: boolean;
  onRestart: () => void;
  onKill: () => void;
}

/** The destructive actions of the log toolbar: Restart and Kill. Internal: not a DSL node type. */
export function LogJobChips({ jobId, isJobRunning, restarting, killing, onRestart, onKill }: LogJobChipsProps): React.ReactElement {
  return (
    <>
      {isJobRunning && (
        <ChipButton
          active={false}
          shape="square"
          icon="rotate-cw"
          onClick={onRestart}
          disabled={restarting}
          disabledReason="Restarting..."
          title={`Restart job "${jobId}"`}
        >
          {restarting ? 'Restarting...' : 'Restart'}
        </ChipButton>
      )}
      {isJobRunning && (
        <ChipButton
          active
          color="red"
          aria-pressed={false}
          shape="square"
          icon="x"
          onClick={onKill}
          disabled={killing}
          disabledReason="Killing..."
          title={`Kill running job "${jobId}"`}
        >
          {killing ? 'Killing...' : 'Kill'}
        </ChipButton>
      )}
    </>
  );
}
