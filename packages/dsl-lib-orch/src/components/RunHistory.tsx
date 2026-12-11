import React, { useState } from 'react';
import { ChipButton, ColumnHelpers, DataTable, Section, type TableColumn, ThresholdValue, VerticalStack } from '@wadeck-app/dsl-ui';
import { isRunActive, latestRun, type RuntimeEntry } from '../types.js';
import { RunTelemetry } from './RunTelemetry.js';
import { RunResultCell } from './RunResultCell.js';
import { TriggerBadge } from './TriggerBadge.js';
import { RunLogLink } from './RunLogLink.js';
import { cannotBeReadMessage, type SourceFailure } from '../source-failure.js';
import { judgePeak, toRow, type RunRow } from './run-history-model.js';
import { useBaseline } from './useBaseline.js';

export interface RunHistoryProps {
  entries: RuntimeEntry[];
  /** Enables the per-run Logs link. Without it the run cannot be addressed, so no link is shown. */
  jobId?: string;
  /**
   * Set by the page from `$ctx.$sourceErrors.<source>` when the source of the entries failed to load. Replaces the "no runs"
   * text (never rows already loaded), so that an unreadable history does not read as an empty one.
   */
  loadError?: SourceFailure;
}

/**
 * @registryCategory composite
 * @registryTags history table runs
 */
export function RunHistory({ entries, jobId, loadError }: RunHistoryProps): React.ReactElement {
  const rows = (entries ?? []).map(toRow);
  const baseline = useBaseline(jobId);
  // The run whose chart is open. Until one is picked it is the newest, which is the one a reader opens the page for.
  const [picked, setPicked] = useState<string | null>(null);
  const newest = latestRun(entries ?? []);
  const shownRun = picked !== null && (entries ?? []).some(e => e.startedAt === picked) ? picked : newest?.startedAt ?? null;
  const shownEntry = (entries ?? []).find(e => e.startedAt === shownRun) ?? null;

  const columns: TableColumn<RunRow>[] = [
    ColumnHelpers.text<RunRow>('started', 'Started'),
    ColumnHelpers.text<RunRow>('duration', 'Duration', { muted: true }),
    {
      key: 'peakCpu',
      label: 'Peak CPU',
      render: ({ entry, peakCpu }) => {
        const verdict = judgePeak('CPU', peakCpu, entry.peakCpuPct, baseline.state === 'ready' ? baseline.baseline?.cpuPct : null, n => `${n.toFixed(1)}%`, baseline);
        // The verdict is ours (`exceeded`), so no `limit` is passed: the budget and its source are in the tooltip.
        return <ThresholdValue value={peakCpu} exceeded={verdict.over} label="over budget" title={verdict.tooltip} />;
      },
    },
    {
      key: 'peakRam',
      label: 'Peak RAM',
      render: ({ entry, peakRam }) => {
        const verdict = judgePeak('RAM', peakRam, entry.peakRamMb, baseline.state === 'ready' ? baseline.baseline?.ramMb : null, n => `${n.toFixed(0)}MB`, baseline);
        // The verdict is ours (`exceeded`), so no `limit` is passed: the budget and its source are in the tooltip.
        return <ThresholdValue value={peakRam} exceeded={verdict.over} label="over budget" title={verdict.tooltip} />;
      },
    },
    {
      key: 'result',
      label: 'Result',
      // The badge owns the whole outcome-to-pill mapping; this column only classifies.
      render: ({ entry }) => <RunResultCell entry={entry} />,
    },
    { key: 'triggeredBy', label: 'Triggered by', render: ({ entry }) => <TriggerBadge source={entry.triggeredBy} /> },
    ColumnHelpers.text<RunRow>('pid', 'PID', { muted: true }),
  ];

  // Without a jobId a run cannot be addressed, so the column is absent rather than empty.
  if (jobId !== undefined) {
    columns.push({
      key: 'output',
      label: 'Output',
      render: ({ entry }) => (
        <RunLogLink jobId={jobId} startedAt={entry.startedAt}>Logs</RunLogLink>
      ),
    });
  }

  if (jobId !== undefined) {
    columns.push({
      key: 'chart',
      label: 'Chart',
      render: ({ entry }) => (
        <ChipButton
          active={entry.startedAt === shownRun}
          onClick={() => setPicked(entry.startedAt)}
          aria-pressed={entry.startedAt === shownRun}
          aria-label={`Show the CPU and RAM chart of the run started ${entry.startedAt}`}
        >
          Chart
        </ChipButton>
      ),
    });
  }

  // DataTable owns the empty state now, so the early return is gone. Deliberately no `selectable` and
  // no `sortable`: a run history has nothing to act on in bulk, and every text column here holds a
  // formatted string that would sort lexically.
  return (
    <VerticalStack gap="gap-3">
      <DataTable rows={rows} columns={columns} emptyMessage={loadError === undefined ? 'No runs yet' : cannotBeReadMessage(loadError)} />
      {jobId !== undefined && shownEntry !== null && (
        <Section title={`Telemetry of the run started ${rows.find(r => r.entry === shownEntry)?.started ?? shownEntry.startedAt}`}>
          <RunTelemetry jobId={jobId} run={shownEntry.startedAt} running={isRunActive(shownEntry)} />
        </Section>
      )}
    </VerticalStack>
  );
}
