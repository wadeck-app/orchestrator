import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutGrid, LayoutList, FileText } from 'lucide-react';
import { ButtonAction, ButtonLink, Checkbox, ColumnHelpers, DataTable, IconButton, Spinner, type TableColumn, useAbTest, useConfirmNotifyDialog, useRegisterAbTests } from '@wadeck-app/dsl-ui';
import { getErrorMessage, isJobRunning, isRunCancelled, isRunFailed, isRunSkipped, latestRun, runEndReason, type RuntimeEntry } from '../types.js';
import { postTrigger, readErrorSentence } from '../trigger-job.js';
import type { JobWithHistory } from '../job-with-history.js';
import { JobCard, TYPE_BADGE_BASE, TYPE_COLORS } from './JobCard.js';
import { JOB_CARD_AB_ID, JOB_CARD_VARIANT_OPTIONS } from './job-card-variants.js';
import { JobStatusBadge } from './JobStatusBadge.js';
import { JobEtaCell } from './JobEtaCell.js';
import { JobProgressBarCell } from './JobProgressBarCell.js';
import { relativeTime } from './JobCard.js';
import { deleteJob, elevateForJobWrites } from '../job-delete.js';
import { CannotBeRead } from '../cannot-be-read.js';
import type { SourceFailure } from '../source-failure.js';
import { appPath, getApiBase } from '../runtime-config.js';

// Extends the shared shape rather than redeclaring it: a second exported interface with the
// same name but an extra field meant the type you got depended on which file you imported
// from, and only the module-level one is re-exported from the package index.
export interface JobWithUptime extends JobWithHistory {
  uptimePercent?: number | null;
}

type ViewMode = 'grid' | 'list';

const VIEW_MODE_KEY = 'orch-view-mode';

function readViewMode(): ViewMode {
  try { return (localStorage.getItem(VIEW_MODE_KEY) as ViewMode) ?? 'grid'; }
  catch { return 'grid'; }
}

// @formatter:off
const BULK_BAR_CLS  = 'fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 bg-surface rounded-lg border border-border shadow-lg flex-wrap max-w-2xl';
// @formatter:on

// Column widths of the list view, in dsl-ui's spacing units (4 px each). Job is the narrow one: it truncates.
const JOB_COL_WIDTH      = 48;
const PROGRESS_COL_WIDTH = 28;
// The name fills its column exactly (DataTable cells pad 12 px a side). A percentage or max-width would be ignored by the
// auto table layout, which widens the column to the longest name instead of cutting it.
const JOB_NAME_WIDTH_PX   = JOB_COL_WIDTH * 4 - 24;
const ACTIONS_COL_WIDTH  = 42;

/**
 * One job, flattened for DataTable's list view.
 *
 * A type alias rather than an interface: DataTable is generic over `T extends Record<string,
 * unknown>`, and only an object type literal gets the implicit index signature that satisfies it.
 *
 * `item` rides along so the columns that render a badge can classify from the real run rather than
 * re-parse a string.
 */
type JobRow = {
  id: string;
  label: string;
  type: string;
  schedule: string;
  lastRun: string;
  item: JobWithUptime;
};

function toJobRow(item: JobWithUptime): JobRow {
  const last = latestRun(item.runHistory);
  return {
    id: item.job.id,
    label: item.job.label,
    type: item.job.type,
    schedule: item.job.type === 'manual' ? 'Trigger only' : (item.job.schedule ?? `${item.job.delaySeconds ?? 0}s`),
    lastRun: last ? relativeTime(last.startedAt) : 'Never',
    item,
  };
}

/**
 * Failures at the head of the history, which is what drives the "N fails" alert on a card.
 *
 * Skipped runs are transparent, exactly as in JobCard's success streak: they must not inflate
 * the count, and they must not silently clear a genuine failure run either.
 *
 * Exported for its own test: the value only ever reaches the DOM as part of an alert that is
 * itself threshold-gated, so asserting it through the rendered card proves very little.
 */
export function getConsecutiveFailures(runHistory: RuntimeEntry[]): number {
  let count = 0;
  for (const e of runHistory) {
    if (isRunSkipped(e)) {
      continue;
    }
    if (isRunFailed(e)) {
      count++;
    }
    else {
      break;
    }
  }
  return count;
}

export interface JobCardGridProps {
  items?: JobWithUptime[];
  /** Set by the page from `$ctx.$sourceErrors.<source>` when the jobs failed to load: said instead of a spinner that never ends. */
  loadError?: SourceFailure;
  // Filter props -- driven by DSL $vars (SearchBar + JobFilterChips)
  search?: string;
  filter?: string;
  /**
   * The filter controls, rendered on the left of this component's own toolbar.
   *
   * Same arrangement as dsl-ui's DataTable, which takes its filters as a slot for the same
   * reason: the toolbar has to hold the filters and the actions, and only this component can
   * host the view toggle, whose state and persistence live here. Without the slot the page
   * stacked its filters above, leaving the toolbar alone on a row that used 7% of the page
   * width for an 85px button.
   *
   * @slot tag:filter, tag:atomic, tag:composite, tag:layout
   */
  filters?: React.ReactNode;
  uptimeMap?: Record<string, number | null>;
  // DSL $outputs callbacks -- injected via registry-overrides when $id is declared
  onToggle?: (id: string, enabled: boolean) => void;
  onJobClick?: (id: string) => void;
  onAddJob?: () => void;
  onBulkEnable?: (ids: string[]) => void;
  onBulkDisable?: (ids: string[]) => void;
  onBulkTrigger?: (ids: string[]) => void;
  onBulkDelete?: (ids: string[]) => void;
  /**
   * Fired once a bulk action this component ran itself has finished.
   *
   * A bulk action cannot be a single DSL brain -- an `$http` brain takes one URL, so "delete these
   * four" has no expression -- so the fan-out stays here. Without this the page's job source only
   * catches up on its next poll, and for up to 30s the deleted cards are still on screen.
   */
  onAfterBulk?: () => void;
  /**
   * Fired once a Run now this component ran itself has settled, whether the job started or was
   * refused for being at its concurrency limit.
   *
   * The page cannot own the POST: a brain sees a status, never the 200 body that says the run was
   * refused, so a refusal on a page-owned trigger looked exactly like a started run. The component
   * posts itself and uses this to ask the page to reload.
   */
  onAfterTrigger?: () => void;
  /**
   * Fired every few seconds while a running job's estimate says it should be over by now.
   *
   * The list only learns that a run ended from its next poll (30 s), so a 5 s job sat on "Running 99% (due now)" for up
   * to 25 s after it had finished. The page answers by reloading its job source. Jobs with no estimate (no history yet,
   * long-running servers) never fire it: there is no end time to wait for.
   */
  onRefreshWanted?: () => void;
  onExport?: () => void;
  onImport?: () => void;
}

const REFRESH_TICK_MS = 3_000;
const SLOW_AFTER_MS = 60_000;
// One call every 4 ticks (12 s) once the run is a minute past its end time.
const SLOW_EVERY_TICKS = 4;

/** The smallest overrun (ms) among running jobs whose estimate says they should be over, or null when none waits on a run to end. */
function overrunOf(items: JobCardGridProps['items'], now: number): number | null {
  let least: number | null = null;
  for (const item of items ?? []) {
    const p = item.progress;
    if (!p || p.progress == null || !isJobRunning(item.runHistory)) continue;
    const over = p.etaAt ? now - Date.parse(p.etaAt) : (typeof p.detail?.overrunMs === 'number' ? p.detail.overrunMs : 0);
    if (p.etaAt && !(over >= 0)) continue;
    if (least === null || over < least) least = over;
  }
  return least;
}

function useRefreshPastEta(items: JobCardGridProps['items'], onRefreshWanted: (() => void) | undefined): void {
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const callbackRef = useRef(onRefreshWanted);
  callbackRef.current = onRefreshWanted;
  const enabled = onRefreshWanted !== undefined;
  useEffect(() => {
    if (!enabled) return undefined;
    let ticks = 0;
    const id = setInterval(() => {
      const over = overrunOf(itemsRef.current, Date.now());
      if (over === null) { ticks = 0; return; }
      ticks += 1;
      if (over > SLOW_AFTER_MS && ticks % SLOW_EVERY_TICKS !== 0) return;
      callbackRef.current?.();
    }, REFRESH_TICK_MS);
    return () => clearInterval(id);
  }, [enabled]);
}

/**
 * @registryCategory composite
 * @registryTags job grid cards list
 */
export function JobCardGrid({ items, loadError, search = '', filter = 'all', filters, uptimeMap, onExport, onImport, onToggle, onJobClick, onAddJob, onBulkEnable, onBulkDisable, onBulkTrigger, onBulkDelete, onAfterBulk, onAfterTrigger, onRefreshWanted }: JobCardGridProps): React.ReactElement {
  const navigate = useNavigate();
  // Once here, not per card: N cards would register N tests. Outside a host with <AbExperiments> (or in production) it is the baseline.
  const typeVsTags = useAbTest({ id: JOB_CARD_AB_ID, label: 'Card: type vs tags', initial: 'baseline', options: JOB_CARD_VARIANT_OPTIONS });
  useRegisterAbTests([typeVsTags]);
  const [viewMode, setViewMode] = useState<ViewMode>(readViewMode);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const { confirm, notify, dialog } = useConfirmNotifyDialog();
  useRefreshPastEta(items, onRefreshWanted);

  const toggleView = () => {
    const next = viewMode === 'grid' ? 'list' : 'grid';
    setViewMode(next);
    try { localStorage.setItem(VIEW_MODE_KEY, next); } catch { /* ignore */ }
  };

  const toggleSelect = (id: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // The card's TriggerButton shows a refusal itself, so this only has to hand the result back. The
  // page is told in `finally`: a refused or failed run can still have changed what the page shows.
  const handleTrigger = useCallback(async (id: string, opts?: { force: true }) => {
    try {
      return await postTrigger(id, opts);
    } finally {
      onAfterTrigger?.();
    }
  }, [onAfterTrigger]);

  // The list view's Run now is a plain button with no state of its own, so the outcome goes in the
  // app's dialog: a refusal offers to run anyway, and a failure says what failed.
  const handleRowTrigger = useCallback(async (id: string, label: string, opts?: { force: true }): Promise<void> => {
    try {
      const refused = await handleTrigger(id, opts);
      if (refused) {
        void confirm({
          title: `"${label}" is already running`,
          message: `${refused.running} of ${refused.maxConcurrency} allowed run${refused.maxConcurrency === 1 ? ' is' : 's are'} active, so nothing was started. Start another anyway?`,
          confirmLabel: 'Run anyway',
          confirmVariant: 'primary',
        }).then((yes) => {
          if (yes) { void handleRowTrigger(id, label, { force: true }); }
        });
      }
    } catch (err) {
      void notify({ title: `Could not start "${label}"`, message: getErrorMessage(err) });
    }
  }, [handleTrigger, confirm, notify]);

  const handleToggle = useCallback(async (id: string, enabled: boolean) => {
    if (onToggle) { onToggle(id, enabled); return; }
    const res = await fetch(`${getApiBase()}/api/jobs/${id}/${enabled ? 'enable' : 'disable'}`, { method: 'POST' });
    if (!res.ok) { throw new Error(await readErrorSentence(res)); }
  }, [onToggle]);

  const handleBulkEnable  = useCallback(async () => {
    const ids = [...selected];
    if (onBulkEnable) { onBulkEnable(ids); setSelected(new Set()); return; }
    await Promise.allSettled(ids.map(id => fetch(`${getApiBase()}/api/jobs/${id}/enable`, { method: 'POST' }))); setSelected(new Set()); onAfterBulk?.();
  }, [selected, onBulkEnable, onAfterBulk]);
  const handleBulkDisable = useCallback(async () => {
    const ids = [...selected];
    if (onBulkDisable) { onBulkDisable(ids); setSelected(new Set()); return; }
    await Promise.allSettled(ids.map(id => fetch(`${getApiBase()}/api/jobs/${id}/disable`, { method: 'POST' }))); setSelected(new Set()); onAfterBulk?.();
  }, [selected, onBulkDisable, onAfterBulk]);
  const handleBulkTrigger = useCallback(async () => {
    const ids = [...selected];
    if (onBulkTrigger) { onBulkTrigger(ids); setSelected(new Set()); return; }
    const outcomes = await Promise.allSettled(ids.map(id => postTrigger(id)));
    setSelected(new Set());
    onAfterBulk?.();
    // Silent when everything started. Otherwise the count is the report: dropping the responses made
    // "three started" and "none started" look identical.
    const refused = outcomes.filter(o => o.status === 'fulfilled' && o.value !== undefined).length;
    const failures = outcomes.flatMap(o => (o.status === 'rejected' ? [getErrorMessage(o.reason)] : []));
    if (refused === 0 && failures.length === 0) {
      return;
    }
    const started = outcomes.length - refused - failures.length;
    const parts = [`${started} started`];
    if (refused > 0) {
      parts.push(`${refused} already running`);
    }
    if (failures.length > 0) {
      parts.push(`${failures.length} failed`);
    }
    void notify({
      title: 'Not every job was started',
      message: failures.length > 0 ? `${parts.join(', ')}. ${[...new Set(failures)].join('; ')}` : `${parts.join(', ')}.`,
    });
  }, [selected, onBulkTrigger, onAfterBulk, notify]);
  // Asks in the app's own dialog rather than the browser's. A native confirm() blocks the page and
  // cannot be styled, which for "delete N jobs" is the moment the reader most needs to be sure what
  // they are looking at. See useConfirmNotifyDialog (dsl-ui).
  //
  // The prompt is outside the onBulkDelete branch on purpose: a page that owns the deletion still
  // wants it confirmed, and the earlier ordering made this dialog dead code anywhere the DSL wired
  // the output.
  const handleBulkDelete = useCallback(() => {
    const ids = [...selected];
    void confirm({
      title: `Delete ${ids.length} job${ids.length === 1 ? '' : 's'}?`,
      message: 'Their definitions are removed. Run history and logs are not.',
      confirmLabel: 'Delete',
    }).then((yes) => {
      if (!yes) { return; }
      if (onBulkDelete) { onBulkDelete(ids); setSelected(new Set()); return; }
      // The PIN once for the whole batch (inside app-core), then the deletions; the ones that failed are named, not dropped.
      void (async () => {
        try {
          await elevateForJobWrites();
        } catch (err) {
          void notify({ title: 'Nothing was deleted', message: getErrorMessage(err) });
          return;
        }
        const results = await Promise.allSettled(ids.map(id => deleteJob(id)));
        const failed = results.flatMap((r, i) => (r.status === 'rejected' ? [`"${ids[i]}": ${getErrorMessage(r.reason)}`] : []));
        if (failed.length > 0) {
          void notify({ title: `${failed.length} of ${ids.length} not deleted`, message: failed.join(', ') });
        }
        setSelected(new Set());
        onAfterBulk?.();
      })();
    });
  }, [selected, onBulkDelete, onAfterBulk, confirm, notify]);

  // dsl-ui's Spinner rather than a hand-rolled div, for the accessible name the raw one lacked.
  if (!items && loadError !== undefined) {
    return <CannotBeRead failure={loadError} />;
  }
  if (!items) {
    return <div className="flex justify-center py-12"><Spinner size="lg" /></div>;
  }

  const visible = items.filter(({ job, runHistory }) => {
    const last = latestRun(runHistory);
    const q = search.toLowerCase();
    // The whole description, not the first line a card shows: it is text written to find the job again.
    const matchSearch = !q || job.label.toLowerCase().includes(q) || job.command.toLowerCase().includes(q)
      || (job.description?.toLowerCase().includes(q) ?? false);
    /*
     * A spent `once` job has already had its single firing. It stays in the registry for the audit
     * trail rather than being deleted, which means it arrives here and has to be kept out of every
     * view that is about work still to come - otherwise the grid fills with up to fifty cards showing
     * a "next run" that happened weeks ago, and "Failed" keeps a permanent red card for a one-off job
     * that cannot be fixed by waiting for its next run.
     *
     * Checked once, before the filters, so a filter added later cannot forget it.
     */
    const isPast = job.type === 'once' && job.spent === true;
    const matchFilter = filter === 'past-once'
      ? isPast
      : !isPast && (
        filter === 'all'     ||
        (filter === 'cron'    && job.type === 'cron')    ||
        (filter === 'startup' && job.type === 'startup') ||
        (filter === 'once'    && job.type === 'once')    ||
        (filter === 'manual'  && job.type === 'manual')  ||
        (filter === 'failed'  && isRunFailed(last))
      );
    return matchSearch && matchFilter;
  });

  const allVisibleSelected = visible.length > 0 && visible.every(i => selected.has(i.job.id));
  const toggleSelectAll = () => {
    setSelected(prev => {
      const next = new Set(prev);
      for (const i of visible) {
        if (allVisibleSelected) { next.delete(i.job.id); } else { next.add(i.job.id); }
      }
      return next;
    });
  };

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
        <span onClick={e => { e.stopPropagation(); toggleSelect(item.job.id); }}>
          <Checkbox
            checked={selected.has(item.job.id)}
            onChange={() => {}}
            aria-label={`Select ${item.job.label}`}
            className="cursor-pointer"
          />
        </span>
      ),
    },
    // Truncated in a fixed width, the full name in a tooltip: a long name used to break mid-word over several
    // lines (the default for a free-width column) and took the room the progress columns need. The span does it,
    // not DataTable's own `truncate`, whose max-w-xs (20rem) cell is far wider than this column should be.
    {
      key: 'label',
      label: 'Job',
      nowrap: true,
      width: JOB_COL_WIDTH,
      render: ({ item }) => <span title={item.job.label} style={{ width: JOB_NAME_WIDTH_PX }} className="block truncate">{item.job.label}</span>,
    },
    {
      key: 'type',
      label: 'Type',
      nowrap: true,
      render: ({ item }) => (
        <span className={`${TYPE_BADGE_BASE} ${TYPE_COLORS[item.job.type as keyof typeof TYPE_COLORS] ?? 'bg-tag-once-bg text-tag-once'}`}>
          {item.job.type}
        </span>
      ),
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
      // instead of widening this one into dead space on the right of the buttons. The wrapper pushes them to the
      // right edge in case the cell is still wider.
      nowrap: true,
      width: ACTIONS_COL_WIDTH,
      // Same pair as the card footer, at the same size. The spans stop the row's click.
      render: ({ item }) => (
        <div className="ml-auto flex items-center justify-end gap-2">
          <span onClick={e => e.stopPropagation()}>
            <ButtonLink to={appPath(`/jobs/${item.job.id}/logs`)} label="Logs" icon={<FileText size={12} />} variant="secondary" size="sm" />
          </span>
          <span onClick={e => e.stopPropagation()}>
            <ButtonAction label="Run now" size="sm" onClick={() => { void handleRowTrigger(item.job.id, item.job.label); }} />
          </span>
        </div>
      ),
    },
  ];

  return (
    <div>
      {/* One toolbar: filters left, actions right. The filters arrive as a slot so they share
          this row instead of stacking above it - the actions alone used 85px of a 1152px row. */}
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          {filters}
          {/* Select-all lives here rather than in a header cell, because TableColumn.label is a
              string. It therefore also covers grid view, which never had one.

              Visibly labelled, not just aria-labelled: a bare checkbox sitting beside the filter
              chips reads as one more filter. The checked state carries the select/deselect sense,
              which is what a checkbox is for. */}
          {visible.length > 0 && (
            <label className="flex items-center gap-1.5 text-xs text-muted cursor-pointer">
              <Checkbox checked={allVisibleSelected} onChange={toggleSelectAll} className="cursor-pointer" />
              Select all
            </label>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onExport && <ButtonAction variant="secondary" label="Export" onClick={onExport} />}
          {onImport && <ButtonAction variant="secondary" label="Import" onClick={onImport} />}
          <ButtonAction label="Add job" onClick={() => onAddJob ? onAddJob() : navigate(appPath('/jobs/new'))} />
          <IconButton icon={viewMode === 'grid' ? <LayoutList size={16} /> : <LayoutGrid size={16} />} aria-label={viewMode === 'grid' ? 'List view' : 'Grid view'} onClick={toggleView} variant="ghost" />
        </div>
      </div>

      {selected.size > 0 && (
        <div className={BULK_BAR_CLS}>
          <span className="text-sm text-muted">{selected.size} selected</span>
          <ButtonAction label="Enable" variant="secondary" onClick={handleBulkEnable} />
          <ButtonAction label="Disable" variant="secondary" onClick={handleBulkDisable} />
          <ButtonAction label="Run now" variant="primary" onClick={handleBulkTrigger} />
          <ButtonAction label="Delete" variant="danger" onClick={handleBulkDelete} />
          {/* violations-suppress: react/no-raw-button bulk clear text-link - no Button variant for inline text-link */}
          <button onClick={() => setSelected(new Set())} className="ml-auto text-xs text-muted hover:text-content">Clear</button>
        </div>
      )}

      {items.length === 0 && <p className="text-muted text-center py-12">No jobs registered yet.</p>}
      {/* List view gets this from DataTable's emptyMessage; saying it twice there is worse than
          saying it once in each place. */}
      {viewMode === 'grid' && items.length > 0 && visible.length === 0 && <p className="text-muted text-center py-12">No jobs match the current filter.</p>}

      {viewMode === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => (
            <JobCard key={item.job.id} job={item.job} runHistory={item.runHistory} variant={typeVsTags.value}
              uptimePercent={uptimeMap?.[item.job.id] ?? item.uptimePercent}
              progress={item.progress}
              consecutiveFailures={getConsecutiveFailures(item.runHistory)}
              onClick={() => onJobClick ? onJobClick(item.job.id) : navigate(appPath(`/jobs/${item.job.id}`))}
              onTrigger={handleTrigger} onToggle={handleToggle}
              selected={selected.has(item.job.id)}
              onSelect={e => { e.stopPropagation(); toggleSelect(item.job.id); }} />
          ))}
        </div>
      ) : (
        <DataTable
          rows={visible.map(toJobRow)}
          columns={listColumns}
          emptyMessage="No jobs match the current filter."
          onRowClick={({ id }) => onJobClick ? onJobClick(id) : navigate(appPath(`/jobs/${id}`))}
        />
      )}
      {dialog}
    </div>
  );
}
