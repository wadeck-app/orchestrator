import { isJobRunning, isRunFailed, isRunSkipped, latestRun, type RuntimeEntry } from '../types.js';
import type { JobWithHistory } from '../job-with-history.js';
import { relativeTime } from './job-card-model.js';

// Extends the shared shape rather than redeclaring it: a second exported interface with the
// same name but an extra field meant the type you got depended on which file you imported
// from, and only the module-level one is re-exported from the package index.
export interface JobWithUptime extends JobWithHistory {
  uptimePercent?: number | null;
}

export type ViewMode = 'grid' | 'list';

const VIEW_MODE_KEY = 'orch-view-mode';

export function readViewMode(): ViewMode {
  try { return (localStorage.getItem(VIEW_MODE_KEY) as ViewMode) ?? 'grid'; }
  catch { return 'grid'; }
}

export function writeViewMode(mode: ViewMode): void {
  try { localStorage.setItem(VIEW_MODE_KEY, mode); } catch { /* ignore */ }
}

/**
 * One job, flattened for DataTable's list view.
 *
 * A type alias rather than an interface: DataTable is generic over `T extends Record<string,
 * unknown>`, and only an object type literal gets the implicit index signature that satisfies it.
 *
 * `item` rides along so the columns that render a badge can classify from the real run rather than
 * re-parse a string.
 */
export type JobRow = {
  id: string;
  label: string;
  type: string;
  schedule: string;
  lastRun: string;
  item: JobWithUptime;
};

export function toJobRow(item: JobWithUptime): JobRow {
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

export const REFRESH_TICK_MS = 3_000;
export const SLOW_AFTER_MS = 60_000;
// One call every 4 ticks (12 s) once the run is a minute past its end time.
export const SLOW_EVERY_TICKS = 4;

/** The smallest overrun (ms) among running jobs whose estimate says they should be over, or null when none waits on a run to end. */
export function overrunOf(items: JobWithUptime[] | undefined, now: number): number | null {
  let least: number | null = null;
  for (const item of items ?? []) {
    const p = item.progress;
    if (!p || p.progress == null || !isJobRunning(item.runHistory)) {
      continue;
    }
    const over = p.etaAt ? now - Date.parse(p.etaAt) : (typeof p.detail?.overrunMs === 'number' ? p.detail.overrunMs : 0);
    if (p.etaAt && !(over >= 0)) {
      continue;
    }
    if (least === null || over < least) {
      least = over;
    }
  }
  return least;
}

/** The jobs the search text and the filter chip let through. */
export function filterJobs(items: JobWithUptime[], search: string, filter: string): JobWithUptime[] {
  return items.filter(({ job, runHistory }) => {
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
}
