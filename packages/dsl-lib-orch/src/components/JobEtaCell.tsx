import React from 'react';
import { Text } from '@wadeck-app/dsl-ui';
import { useProgressNow, viewProgress } from './JobProgress.js';
import type { JobProgressCellProps } from './JobProgressBarCell.js';
import { DimmableRow } from './forks/DimmableRow.js';

/*
 * The end-time cell of the job list view, for a running job. It reads the estimate exactly as JobProgress does (same clock, same
 * countdown, same low-confidence fade); a dash is the unobtrusive "nothing to show" of an idle job or one without estimate.
 */

const DASH = <Text text="-" tone="muted" />;

/** "ends ~14:32 (in 6 min)", or the reason when there is no end time to give. One line: the table scrolls rather than wraps it. */
export function JobEtaCell({ progress, nowMs }: JobProgressCellProps): React.ReactElement {
  const now = useProgressNow(progress, nowMs);
  if (progress == null) {
    return DASH;
  }
  const { state, detail, low, tooltip } = viewProgress(progress, now);
  if (state === 'none') {
    return (
      <DimmableRow data-progress-state="none" tooltip={progress.reason}>
        <Text text={detail} tone="muted" size="xs" truncate maxWidth="2xs" />
      </DimmableRow>
    );
  }
  return (
    <DimmableRow
      data-progress-state={state}
      data-confidence={progress.confidence}
      dimmed={low}
      tooltip={low ? `${tooltip} - low confidence` : tooltip}
    >
      {/* The fade alone reads as two colours for no reason; the card's non-filled row says it in words too. */}
      {state === 'estimate'
        ? <Text text={low ? `${detail} - low confidence` : detail} tone="muted" size="xs" />
        : <Text text={detail} tone="muted" size="xs" truncate maxWidth="2xs" />}
    </DimmableRow>
  );
}
