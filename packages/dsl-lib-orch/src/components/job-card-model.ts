import type React from 'react';
import type { Card } from '@wadeck-app/dsl-ui';
import { isJobRunning, isRunActive, isRunCancelled, isRunFailed, isRunSkipped, latestRun, runEndReason, type Job, type RuntimeEntry } from '../types.js';
import { windowStateAt } from '../active-window.js';
import { describeAgo } from '../relative-time.js';
import { END_REASON_PILL, type JobStatusKind } from './JobStatusPill.js';
import type { StatusDot } from './forks/StatusDotRow.js';

// @formatter:off
// The ribbon colour of each job type, by dsl-ui variant (Card.ribbonVariant). Once and manual are both neutral: the ribbon label
// and icon are what tell them apart.
export const TYPE_RIBBON: Record<Job['type'], NonNullable<React.ComponentProps<typeof Card>['ribbonVariant']>> = {
  cron:    'primary',
  startup: 'info',
  once:    'default',
  manual:  'default',
};
// @formatter:on

// The ribbon icon of each type, by dsl-ui icon name (decorative: the ribbon text carries the type).
// @formatter:off
export const TYPE_ICONS: Record<Job['type'], NonNullable<React.ComponentProps<typeof Card>['ribbonIcon']>> = {
  cron:    'clock',
  startup: 'power',
  once:    'calendar-clock',
  manual:  'hand',
};
// @formatter:on

/**
 * Uptime bar colour. Green while healthy, and only claims attention once it slips - a grid of
 * cards is scanned, not read.
 */
export function uptimeVariant(percent: number): 'success' | 'default' | 'danger' {
  if (percent >= 99) {
    return 'success';
  }
  return percent >= 90 ? 'default' : 'danger';
}

/**
 * What one of the five run dots is showing.
 *
 * Pulled out of the JSX so each state can be asserted directly, rather than inferred from a class
 * name buried in a map callback.
 */
export type RunDotState = 'running' | 'cancelled' | 'skipped' | 'ok' | 'failed' | 'empty';

export function runDotState(entry: RuntimeEntry | undefined): RunDotState {
  if (!entry) {
    return 'empty';
  }
  if (isRunActive(entry)) {
    return 'running';
  }
  // Before the cancelled and exitCode branches: a skipped run's exit code is the child's own,
  // so the fallthrough would paint it red.
  if (isRunSkipped(entry)) {
    return 'skipped';
  }
  if (isRunCancelled(entry)) {
    return 'cancelled';
  }
  return entry.exitCode === 0 ? 'ok' : 'failed';
}

/**
 * Kept as a named re-export so the two call sites read the same as before.
 *
 * The body was the third private "how long ago" in dsl-lib-orch, each worded differently. This one said
 * "just now" under a minute, which told the reader less than the shared `describeAgo`'s "42s ago" --
 * on a last-run stamp the actual number is the thing being checked.
 */
export function relativeTime(isoDate: string): string {
  return describeAgo(isoDate, Date.now());
}

/** What the status pill of a card says, and in which kind. */
export interface JobListStatus {
  kind: JobStatusKind;
  label: string;
}

// Differs from JobStatusBadge only in the failed label, which counts failures across the
// history rather than naming one exit code.
//
// Takes the job as well as the history because "has not run" has two causes that need different words:
// a job whose active window opens later has not run because it is not due yet, which is the job working
// as configured. A real run outranks the window -- once something has happened, its outcome is the more
// useful fact, and the window shows up in the countdown beside this pill either way.
export function jobListStatus(job: Job, runHistory: RuntimeEntry[], nowMs: number): JobListStatus {
  if (runHistory.length === 0) {
    if (job.type === 'cron' && windowStateAt(job, nowMs) === 'pending') {
      return { kind: 'pending', label: 'Pending' };
    }
    return { kind: 'never', label: 'Never run' };
  }
  // Any open run, not the newest: with several instances the newest may have ended already.
  if (isJobRunning(runHistory)) {
    return { kind: 'running', label: 'Running' };
  }
  const last = latestRun(runHistory);
  // Ahead of the exitCode test so a skipped last run cannot be counted into "0x failed".
  if (isRunSkipped(last)) {
    return { kind: 'skipped', label: 'Skipped' };
  }
  // Ahead of the exitCode test: a timeout keeps the child's code and would be counted into "Nx failed".
  const endReason = runEndReason(last);
  if (endReason !== undefined) {
    return END_REASON_PILL[endReason];
  }
  // Only a legacy entry reaches here: a null exit code with no recorded reason.
  if (isRunCancelled(last)) {
    return { kind: 'cancelled', label: 'Cancelled' };
  }
  if (last!.exitCode === 0) {
    return { kind: 'ok', label: 'OK' };
  }
  const failCount = runHistory.filter(isRunFailed).length;
  return { kind: 'failed', label: `${failCount}x failed` };
}

// Skipped runs are transparent: they neither extend the streak nor end it, so a scraper that
// no-ops every second hour still reads as healthy.
export function successStreak(runHistory: RuntimeEntry[]): number {
  let streak = 0;
  for (const e of runHistory) {
    if (isRunSkipped(e)) {
      continue;
    }
    if (e.exitCode === 0) {
      streak++;
    }
    else {
      break;
    }
  }
  return streak;
}

// "since" is left out when the history does not reach back to the streak's start, rather than saying "since at an unrecorded time".
export function failuresTooltip(count: number, since: string | null, now: number): string {
  return since === null ? `${count} failures in a row` : `${count} failures in a row, since ${describeAgo(since, now)}`;
}

/**
 * When the current run of failures began: the oldest of the `count` failed runs counted from the newest,
 * skipped runs being transparent (same walk as getConsecutiveFailures in JobCardGrid). The history is
 * newest-first, as the grid passes it. Null when the history holds fewer failures than `count`.
 */
export function failureStreakSince(runHistory: RuntimeEntry[], count: number): string | null {
  let seen = 0;
  let since: string | null = null;
  for (const e of runHistory) {
    if (isRunSkipped(e)) {
      continue;
    }
    if (!isRunFailed(e) || seen === count) {
      break;
    }
    seen++;
    since = e.startedAt;
  }
  return seen === count ? since : null;
}

// What each run state is drawn as (the look is the fork's): in progress is a play mark, a cancelled run amber, a skipped one muted.
export const DOT_OF: Record<RunDotState, StatusDot> = {
  running:   { state: 'running', kind: 'active', label: 'Running' },
  cancelled: { state: 'cancelled', kind: 'warning' },
  skipped:   { state: 'skipped', kind: 'muted' },
  ok:        { state: 'ok', kind: 'success' },
  failed:    { state: 'failed', kind: 'danger' },
  empty:     { state: 'empty', kind: 'empty' },
};

/** "Last run: 2h ago (1.2s)", or "Last run: Never". */
export function lastRunText(runHistory: RuntimeEntry[]): string {
  const last = latestRun(runHistory);
  if (!last) {
    return 'Last run: Never';
  }
  const text = `Last run: ${relativeTime(last.startedAt)}`;
  if (last.finishedAt) {
    const ms = new Date(last.finishedAt).getTime() - new Date(last.startedAt).getTime();
    if (ms >= 0) {
      const s = ms / 1000;
      const dur = s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
      return `${text} (${dur})`;
    }
  }
  return text;
}
