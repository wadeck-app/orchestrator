import React from 'react';
import { Badge, ButtonLink, Card, Checkbox, HorizontalStack, Icon, Progress, Text, Tooltip, VerticalStack } from '@wadeck-app/dsl-ui';
import { isJobRunning, isRunActive, isRunCancelled, isRunFailed, isRunSkipped, latestRun, runEndReason, type Job, type ProgressEstimate, type RuntimeEntry, type TriggerRefused } from '../types.js';
import { windowStateAt } from '../active-window.js';
import { descriptionFirstLine } from '../job-description.js';
import { describeAgo } from '../relative-time.js';
import { describeResourceLimits, hasCustomLimits, limitsBadgeLabel } from '../resource-limits.js';
import { tagHue } from '../tag-hue.js';
import { END_REASON_PILL, JobStatusPill } from './JobStatusPill.js';
import { JobProgress } from './JobProgress.js';
import { LateMarker } from './LateMarker.js';
import { NextFireCountdown } from './NextFireCountdown.js';
import { TriggerButton } from './TriggerButton.js';
import { EnableToggle } from './EnableToggle.js';
import { StatusDotRow, type StatusDot } from './forks/StatusDotRow.js';
import { TitleChipsRow } from './forks/TitleChipsRow.js';
import { appPath } from '../runtime-config.js';

export interface JobCardProps {
  job: Job;
  runHistory: RuntimeEntry[];
  uptimePercent?: number | null;
  /** The job's `progress` from GET /api/jobs; shown only while the job is running. */
  progress?: ProgressEstimate | null;
  consecutiveFailures?: number;
  onTrigger: (id: string, opts?: { force: true }) => Promise<void | TriggerRefused>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
  onClick?: () => void;
  selected?: boolean;
  /** The selection checkbox was used. The card ignores clicks on its controls, so there is no click event to stop. */
  onSelect?: () => void;
  /**
   * "Now", in epoch millis. Defaults to the real clock; the tests pass a fixed value.
   *
   * Threaded from here rather than read inside each child so one card renders against one instant --
   * the status pill and the countdown both depend on it, and reading the clock twice could show
   * "Pending" beside "Expires in 0s" across a tick boundary.
   */
  nowMs?: number;
}

// @formatter:off
// The ribbon colours of the four job types: the one class constant the card keeps, because Card.ribbonVariant has no look of its
// own for them (dsl-ui's muted tokens had 4.3:1 text (light) and a pill the colour of the card (dark)). Tokens of
// src/styles/orchestrator.css, whose contrast test/tag-colors.test.ts checks.
export const TYPE_COLORS: Record<Job['type'], string> = {
  cron:    'bg-tag-cron-bg text-tag-cron',
  startup: 'bg-tag-startup-bg text-tag-startup',
  once:    'bg-tag-once-bg text-tag-once',
  manual:  'bg-tag-manual-bg text-tag-manual',
};
// @formatter:on

// The ribbon icon of each type, by dsl-ui icon name (decorative: the ribbon text carries the type).
// @formatter:off
const TYPE_ICONS: Record<Job['type'], NonNullable<React.ComponentProps<typeof Card>['ribbonIcon']>> = {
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
function uptimeVariant(percent: number): 'success' | 'default' | 'danger' {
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

// Differs from JobStatusBadge only in the failed label, which counts failures across the
// history rather than naming one exit code.
//
// Takes the job as well as the history because "has not run" has two causes that need different words:
// a job whose active window opens later has not run because it is not due yet, which is the job working
// as configured. A real run outranks the window -- once something has happened, its outcome is the more
// useful fact, and the window shows up in the countdown beside this pill either way.
function jobListBadge(job: Job, runHistory: RuntimeEntry[], nowMs: number): React.ReactElement {
  if (runHistory.length === 0) {
    if (job.type === 'cron' && windowStateAt(job, nowMs) === 'pending') {
      return <JobStatusPill kind="pending" label="Pending" />;
    }
    return <JobStatusPill kind="never" label="Never run" />;
  }
  // Any open run, not the newest: with several instances the newest may have ended already.
  if (isJobRunning(runHistory)) {
    return <JobStatusPill kind="running" label="Running" />;
  }
  const last = latestRun(runHistory);
  // Ahead of the exitCode test so a skipped last run cannot be counted into "0x failed".
  if (isRunSkipped(last)) {
    return <JobStatusPill kind="skipped" label="Skipped" />;
  }
  // Ahead of the exitCode test: a timeout keeps the child's code and would be counted into "Nx failed".
  const endReason = runEndReason(last);
  if (endReason !== undefined) {
    const { kind, label } = END_REASON_PILL[endReason];
    return <JobStatusPill kind={kind} label={label} />;
  }
  // Only a legacy entry reaches here: a null exit code with no recorded reason.
  if (isRunCancelled(last)) {
    return <JobStatusPill kind="cancelled" label="Cancelled" />;
  }
  if (last!.exitCode === 0) {
    return <JobStatusPill kind="ok" label="OK" />;
  }
  const failCount = runHistory.filter(isRunFailed).length;
  return <JobStatusPill kind="failed" label={`${failCount}x failed`} />;
}

// Skipped runs are transparent: they neither extend the streak nor end it, so a scraper that
// no-ops every second hour still reads as healthy.
function successStreak(runHistory: RuntimeEntry[]): number {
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
function failuresTooltip(count: number, since: string | null, now: number): string {
  return since === null ? `${count} failures in a row` : `${count} failures in a row, since ${describeAgo(since, now)}`;
}

/**
 * When the current run of failures began: the oldest of the `count` failed runs counted from the newest,
 * skipped runs being transparent (same walk as getConsecutiveFailures in JobCardGrid). The history is
 * newest-first, as the grid passes it. Null when the history holds fewer failures than `count`.
 */
function failureStreakSince(runHistory: RuntimeEntry[], count: number): string | null {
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
const DOT_OF: Record<RunDotState, StatusDot> = {
  running:   { state: 'running', kind: 'active', label: 'Running' },
  cancelled: { state: 'cancelled', kind: 'warning' },
  skipped:   { state: 'skipped', kind: 'muted' },
  ok:        { state: 'ok', kind: 'success' },
  failed:    { state: 'failed', kind: 'danger' },
  empty:     { state: 'empty', kind: 'empty' },
};

/** "Last run: 2h ago (1.2s)", or "Last run: Never". */
function lastRunText(runHistory: RuntimeEntry[]): string {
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

/**
 * @registryCategory composite
 * @registryTags job card
 */
export function JobCard({ job, runHistory, uptimePercent, progress, consecutiveFailures, onTrigger, onToggle, onClick, selected, onSelect, nowMs }: JobCardProps): React.ReactElement {
  const streak = successStreak(runHistory);
  const now = nowMs ?? Date.now();
  const descriptionLine = descriptionFirstLine(job.description);

  /*
   * A `once` job has exactly one firing, so the furniture of a recurring job is noise on its card: an
   * uptime percentage over n=1 is 0% or 100%, a success streak cannot reach the 2 it needs to show, and
   * four of the five run dots are permanently empty. All three are suppressed rather than left to
   * render a shape that invites the wrong reading.
   */
  const isOnce = job.type === 'once';
  // A spent job does have a log, and it is the only record of what happened. An unspent one has nothing
  // to show. For every other type the log is also where a failure to start shows up, so it always
  // stays -- the absence of runs is exactly when it is worth opening.
  const hasLogs = !isOnce || job.spent === true;
  const showUptime = uptimePercent !== null && uptimePercent !== undefined;
  // From 2, not from alertAfterFailures: at 1 the status pill already says Failed, at 2 it has become
  // a pattern. alertAfterFailures stays what it was, the point where the daemon alerts.
  const showFailures = consecutiveFailures !== undefined && consecutiveFailures >= 2;
  const lateRun = latestRun(runHistory)?.late === true && !isJobRunning(runHistory);

  return (
    // The type is the card's ribbon (dsl-ui Card draws it in its own 16px row above the content, centred, so it covers
    // neither the checkbox nor the toggle). The card is the click target: Card does not run onClick for a click on a control
    // inside it (the toggle, the checkbox, the links and buttons), and ariaLabel names it, so two cards are not two buttons
    // with the same content.
    <Card
      ribbonLabel={job.type}
      ribbonIcon={TYPE_ICONS[job.type]}
      ribbonTitle={`Job type: ${job.type}`}
      ribbonClassName={TYPE_COLORS[job.type]}
      onClick={onClick}
      ariaLabel={`Open ${job.label}`}
    >
      <VerticalStack gap="gap-2">
        <HorizontalStack gap="gap-2" align="items-start" itemSizes={['flex', undefined]}>
          {/* The tags wrap under the title when they do not fit; the checkbox and the title stay together on their row (the title truncates). */}
          <TitleChipsRow
            title={job.label}
            leading={onSelect != null && (
              // aria-label because the box has no visible label: it was previously an unlabelled
              // raw input, announced as nothing at all.
              <Checkbox checked={selected ?? false} onChange={() => onSelect()} aria-label={`Select ${job.label}`} />
            )}
          >
            {(job.tags ?? []).map(tag => {
              const hue = tagHue(tag);
              return <Badge key={tag} label={tag} hue={hue} size="sm" data={{ 'job-tag': true, 'tag-hue': hue }} />;
            })}
          </TitleChipsRow>
          <EnableToggle job={job} onToggle={onToggle} />
        </HorizontalStack>

        {/*
          * First line only, one line, cut by Text (the line shows in a tooltip when it is cut). Not rendered at all without a
          * description, so a card without one is not a pixel taller.
          */}
        {descriptionLine !== undefined && (
          <Text text={descriptionLine} size="xs" tone="muted" truncate data={{ 'job-description': true }} />
        )}

        {/* Only when the limits depart from the defaults, so a default card gains nothing. The values are the tooltip. */}
        {job.resourceLimits !== undefined && hasCustomLimits(job.resourceLimits) && (
          <Tooltip content={(
            <VerticalStack gap="gap-0.5">
              {describeResourceLimits(job.resourceLimits).map(line => <Text key={line} text={line} size="xs" />)}
            </VerticalStack>
          )}
          >
            <Text text={limitsBadgeLabel(job.resourceLimits)} size="xs" tone="muted" data={{ 'resource-limits': true }} />
          </Tooltip>
        )}

        <HorizontalStack gap="gap-3">
          {jobListBadge(job, runHistory, now)}
          <NextFireCountdown job={job} nowMs={now} />
        </HorizontalStack>

        {/* A running job's progress has a row of its own, the full card width: next to the uptime bar its text wrapped into
            three lines. Nothing is rendered for an idle job, so its card keeps its height. */}
        {progress != null && isJobRunning(runHistory) && (
          <VerticalStack data-job-progress-row="">
            <JobProgress progress={progress} fill />
          </VerticalStack>
        )}

        {/* Last 5 runs as coloured dots, on the right. The tooltip is what makes them readable: five 6px dots with no legend
            told the reader nothing about what they were looking at. */}
        <HorizontalStack gap="gap-2" justify="justify-between">
          <HorizontalStack gap="gap-2">
            <Text text={lastRunText(runHistory)} size="xs" tone="muted" />
            {lateRun && <LateMarker />}
          </HorizontalStack>
          {runHistory.length > 0 && !isOnce && (
            <StatusDotRow dots={Array.from({ length: 5 }, (_, i) => DOT_OF[runDotState(runHistory[i])])} tooltip="Last 5 runs, newest first" />
          )}
        </HorizontalStack>

        {/* The whole row goes for a once job: with the streak, the uptime bar and the failure warning
            all suppressed it would be an empty row that still eats its gap. */}
        {!isOnce && (streak >= 2 || showUptime || showFailures) && (
          <HorizontalStack gap="gap-3">
            {streak >= 2 && (
              // The flame is decorative: the number and the word carry the meaning.
              <HorizontalStack gap="gap-1" align="items-center" data-job-streak="true">
                <Icon name="flame" size="xs" />
                <Text text={`${streak} streak`} size="xs" tone="muted" />
              </HorizontalStack>
            )}
            {/* A bar reads faster than a number in a grid; valueLabel keeps the decimal that the rounded percentage was hiding. */}
            {showUptime && (
              <Tooltip content="Share of recent runs that succeeded">
                <Progress
                  value={uptimePercent}
                  variant={uptimeVariant(uptimePercent)}
                  valueLabel={`${uptimePercent.toFixed(1)}% uptime`}
                  showValue
                  layout="inline"
                  size="sm"
                />
              </Tooltip>
            )}
            {showFailures && (
              <Badge
                label={`${consecutiveFailures} fails`}
                variant="warning"
                tone="subtle"
                size="xs"
                icon="triangle-alert"
                title={failuresTooltip(consecutiveFailures, failureStreakSince(runHistory, consecutiveFailures), now)}
              />
            )}
          </HorizontalStack>
        )}

        {/* Both controls at sm: a card footer is a compact context, and the two have to agree. */}
        <HorizontalStack gap="gap-2" justify="justify-end">
          {hasLogs && <ButtonLink to={appPath(`/jobs/${job.id}/logs`)} label="Logs" icon="file-text" variant="secondary" size="sm" />}
          <TriggerButton jobId={job.id} onTrigger={onTrigger} size="sm" />
        </HorizontalStack>
      </VerticalStack>
    </Card>
  );
}
