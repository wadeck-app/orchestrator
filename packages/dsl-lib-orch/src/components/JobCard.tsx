import React from 'react';
import { Badge, ButtonLink, Card, Checkbox, HorizontalStack, Icon, Progress, Text, Tooltip, VerticalStack } from '@wadeck-app/dsl-ui';
import { isJobRunning, latestRun, type Job, type ProgressEstimate, type RuntimeEntry, type TriggerRefused } from '../types.js';
import { descriptionFirstLine } from '../job-description.js';
import { describeResourceLimits, hasCustomLimits, limitsBadgeLabel } from '../resource-limits.js';
import { tagHue } from '../tag-hue.js';
import { JobStatusPill } from './JobStatusPill.js';
import { JobProgress } from './JobProgress.js';
import { LateMarker } from './LateMarker.js';
import { NextFireCountdown } from './NextFireCountdown.js';
import { TriggerButton } from './TriggerButton.js';
import { EnableToggle } from './EnableToggle.js';
import { StatusDotRow } from './forks/StatusDotRow.js';
import { TitleChipsRow } from './TitleChipsRow.js';
import { appPath } from '../runtime-config.js';
import {
  DOT_OF, failureStreakSince, failuresTooltip, jobListStatus, lastRunText, runDotState, successStreak, TYPE_ICONS, TYPE_RIBBON, uptimeVariant,
} from './job-card-model.js';

// Kept importable from here: the grid, the tests and other code reach them through this file.
export { relativeTime, runDotState, TYPE_RIBBON, type RunDotState } from './job-card-model.js';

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

/**
 * @registryCategory composite
 * @registryTags job card
 */
export function JobCard({ job, runHistory, uptimePercent, progress, consecutiveFailures, onTrigger, onToggle, onClick, selected, onSelect, nowMs }: JobCardProps): React.ReactElement {
  const streak = successStreak(runHistory);
  const now = nowMs ?? Date.now();
  const status = jobListStatus(job, runHistory, now);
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
      ribbonVariant={TYPE_RIBBON[job.type]}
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
          <JobStatusPill kind={status.kind} label={status.label} />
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
