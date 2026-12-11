import React from 'react';
import { Badge, ButtonAction, ButtonLink, Checkbox, ColumnHelpers, DataTable, HorizontalStack, Text, type TableColumn } from '@wadeck-app/dsl-ui';
import { isJobRunning, isRunCancelled, isRunSkipped, latestRun, runEndReason, type Job } from '../types.js';
import { JobStatusBadge } from './JobStatusBadge.js';
import { JobEtaCell } from './JobEtaCell.js';
import { JobProgressBarCell } from './JobProgressBarCell.js';
import { appPath } from '../runtime-config.js';
import { toJobRow, type JobRow, type JobWithUptime } from './job-grid-model.js';

// What the Type column of the list draws for each type: a Badge only has dsl-ui's hues and variants, while the ribbon of the card has its own variants (TYPE_RIBBON in JobCard.tsx). Once and manual are both neutral: the label is what tells them apart.
const TYPE_BADGE: Record<Job['type'], { hue: 'purple' | 'cyan' } | { hue?: undefined }> = {
  cron:    { hue: 'purple' },
  startup: { hue: 'cyan' },
  once:    {},
  manual:  {},
};

// Column widths of the list view, in dsl-ui's spacing units (4 px each). Job is the narrow one: it truncates.
const JOB_COL_WIDTH      = 48;
const PROGRESS_COL_WIDTH = 28;
const ACTIONS_COL_WIDTH  = 42;

export interface JobGridListProps {
  items: JobWithUptime[];
  selected: Set<string>;
  onToggleSelect: (id: string) => void;
  onRunNow: (id: string, label: string) => void;
  onOpen: (id: string) => void;
}

/** The list view of the grid: one DataTable row per job. Internal: not a DSL node type. */
export function JobGridList({ items, selected, onToggleSelect, onRunNow, onOpen }: JobGridListProps): React.ReactElement {
  /*
   * Selection stays here rather than moving to DataTable's own `selectable`.
   *
   * DataTable keeps its selection internal, with no way to read or seed it, so handing it over would
   * give the list view one selection model and its own toolbar while the grid view kept another --
   * two different bulk UIs for the same jobs, and a selection lost on every view switch. Here one
   * `selected` set drives both views and the single floating bulk bar, exactly as before.
   *
   * The consequence is that the row checkbox is a column: `TableColumn.label` is a string, so the
   * select-all cannot be a header cell. It lives in the toolbar instead, which is a gain -- grid view
   * never had one at all.
   */
  const listColumns: TableColumn<JobRow>[] = [
    {
      key: 'select',
      label: '',
      width: 6,
      render: ({ item }) => (
        <Checkbox
          checked={selected.has(item.job.id)}
          onChange={() => onToggleSelect(item.job.id)}
          aria-label={`Select ${item.job.label}`}
        />
      ),
    },
    // Truncated in the column, the full name in a tooltip when it is cut: a long name used to break mid-word over several
    // lines (the default for a free-width column) and took the room the progress columns need. Text does it, not DataTable's
    // own `truncate`, whose max-w-xs (20rem) cell is far wider than this column should be. 2xs (160 px) is the widest cap below the
    // column's 168 px of room.
    {
      key: 'label',
      label: 'Job',
      nowrap: true,
      width: JOB_COL_WIDTH,
      render: ({ item }) => <Text text={item.job.label} truncate maxWidth="2xs" />,
    },
    {
      key: 'type',
      label: 'Type',
      nowrap: true,
      render: ({ item }) => <Badge label={item.job.type} size="sm" {...(TYPE_BADGE[item.job.type] ?? {})} />,
    },
    ColumnHelpers.text<JobRow>('schedule', 'Schedule', { mono: true, muted: true }),
    {
      key: 'status',
      label: 'Status',
      nowrap: true,
      render: ({ item }) => {
        const last = latestRun(item.runHistory);
        return <JobStatusBadge exitCode={last?.exitCode ?? null} running={isJobRunning(item.runHistory)} cancelled={isRunCancelled(last)} skipped={isRunSkipped(last)} endReason={runEndReason(last)} />;
      },
    },
    ColumnHelpers.text<JobRow>('lastRun', 'Last run', { muted: true }),
    // Both cells are empty (a dash) unless the job is running: a finished run has no progress to show.
    {
      key: 'progress',
      label: 'Progress',
      nowrap: true,
      width: PROGRESS_COL_WIDTH,
      render: ({ item }) => <JobProgressBarCell progress={isJobRunning(item.runHistory) ? item.progress : null} />,
    },
    {
      key: 'eta',
      label: 'ETA',
      nowrap: true,
      render: ({ item }) => <JobEtaCell progress={isJobRunning(item.runHistory) ? item.progress : null} />,
    },
    {
      key: 'actions',
      label: 'Actions',
      // A fixed width, as narrow as the two buttons: the spare room of the table then goes to the other columns
      // instead of widening this one into dead space on the right of the buttons. The stack pushes them to the
      // right edge in case the cell is still wider.
      nowrap: true,
      width: ACTIONS_COL_WIDTH,
      // Same pair as the card footer, at the same size. DataTable does not run the row's click for a click on a link or a button.
      render: ({ item }) => (
        <HorizontalStack gap="gap-2" justify="justify-end">
          <ButtonLink to={appPath(`/jobs/${item.job.id}/logs`)} label="Logs" icon="file-text" variant="secondary" size="sm" />
          <ButtonAction label="Run now" icon="play" size="sm" onClick={() => { void onRunNow(item.job.id, item.job.label); }} />
        </HorizontalStack>
      ),
    },
  ];

  return (
    <DataTable
      rows={items.map(toJobRow)}
      columns={listColumns}
      emptyMessage="No jobs match the current filter."
      onRowClick={({ id }) => onOpen(id)}
    />
  );
}
