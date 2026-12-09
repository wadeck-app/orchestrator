import React from 'react';
import { Card, KeyValueList, Text, VerticalStack, type KeyValueItem } from '@wadeck-app/dsl-ui';
import type { Job } from '../types.js';
import { isLongRunning } from '../long-running.js';
import { describeRestartOnExit, duration } from '../restart-policy.js';
import { describeResourceLimits, hasCustomLimits } from '../resource-limits.js';

/** Mode of the progress setting for display, or null for auto. Options are not shown, only that there are some. */
function progressSummary(setting: Job['progress']): string | null {
  if (setting === undefined || setting === 'auto') {
    return null;
  }
  if (typeof setting === 'string') {
    return setting;
  }
  return setting.options === undefined ? setting.strategy : `${setting.strategy} (with options)`;
}

// What the daemon uses when liveness.timeoutSeconds is absent (LIVENESS_COMMAND_TIMEOUT_SECONDS).
const LIVENESS_DEFAULT_TIMEOUT_SECONDS = 30;

/** The log rotation in plain words; null when the job sets nothing (the daemon-wide values apply). */
function describeLogRotation(rotation: Job['logRotation']): string | null {
  if (rotation === undefined || (rotation.maxSizeMb === undefined && rotation.keepSegments === undefined)) {
    return null;
  }
  if (rotation.maxSizeMb === 0) {
    return 'Never rotated: one file per run';
  }
  const size = rotation.maxSizeMb === undefined ? 'the daemon-wide size' : `${rotation.maxSizeMb} MB`;
  const kept = rotation.keepSegments === undefined ? '' : `, newest ${rotation.keepSegments} kept`;
  return `Segments of ${size}${kept}`;
}

/** The retry settings in plain words; null when the job has no exit code to retry on. */
function describeRetries(codes: number[] | undefined, delays: number[] | undefined): string | null {
  if (codes === undefined || codes.length === 0) {
    return null;
  }
  const after = `After exit code ${codes.join(' or ')}`;
  if (delays === undefined || delays.length === 0) {
    return `${after}: no retry configured (retryDelays is empty)`;
  }
  const waits = delays.map((d, i) => (i === 0 ? `waiting ${duration(d)}` : `then ${duration(d)}`)).join(', ');
  return `${after}: ${delays.length} ${delays.length === 1 ? 'retry' : 'retries'}, ${waits}`;
}

/** The liveness check in plain words; null for none. The timeout only exists for the command strategy. */
function describeLiveness(liveness: Job['liveness']): string | null {
  if (!liveness || liveness.strategy === 'none') {
    return null;
  }
  if (liveness.strategy === 'portFile') {
    return `Port file: ${liveness.portFile ?? ''}`;
  }
  if (liveness.strategy === 'pidFile') {
    return 'PID file';
  }
  const timeout = liveness.timeoutSeconds === undefined ? `${LIVENESS_DEFAULT_TIMEOUT_SECONDS} s (default)` : `${liveness.timeoutSeconds} s`;
  return `Command: ${liveness.command ?? ''}, killed after ${timeout}`;
}

export interface JobConfigDisplayProps { job: Job; }

/**
 * The description as lines of text, blank lines kept (a non-breaking space holds the height of an empty line): dsl-ui's Text has no
 * preserve-line-breaks option, and a person wrote these lines to be read as written.
 */
function descriptionLines(description: string): React.ReactElement {
  return (
    <VerticalStack gap="gap-0.5">
      <Text text="Description" tone="muted" />
      {description.split('\n').map((line, i) => <Text key={i} text={line === '' ? '\u00a0' : line} wrap="words" />)}
    </VerticalStack>
  );
}

/**
 * @registryCategory composite
 * @registryTags job config display
 */
export function JobConfigDisplay({ job }: JobConfigDisplayProps): React.ReactElement | null {
  if (!job) {
    return null;
  }
  const restart = describeRestartOnExit(job.restartOnExit);
  const rotation = describeLogRotation(job.logRotation);
  const liveness = describeLiveness(job.liveness);
  const retries = describeRetries(job.retryOnExitCodes, job.retryDelays);
  const progress = progressSummary(job.progress);
  const items: KeyValueItem[] = [
    { label: 'Command', value: job.command, mono: true, breakAll: true },
  ];
  if (job.cwd) {
    items.push({ label: 'Working directory', value: job.cwd, mono: true, breakAll: true });
  }
  if (job.type === 'cron' && job.schedule) {
    items.push({ label: 'Schedule', value: job.schedule, mono: true, breakAll: true });
  }
  if (job.type === 'startup' && job.delaySeconds !== undefined) {
    items.push({ label: 'Startup delay', value: `${job.delaySeconds}s` });
  }
  if (job.type === 'manual') {
    items.push({ label: 'Schedule', value: 'None: runs only when triggered' });
  }
  items.push({ label: 'Trigger mode', value: job.triggerMode });
  if (job.missedFiring) {
    items.push({ label: 'Missed firing', value: job.missedFiring });
  }
  items.push({ label: 'Timeout', value: isLongRunning(job) ? 'Disabled' : `${job.timeoutSeconds ?? 300}s` });
  if (job.resourceLimits !== undefined && hasCustomLimits(job.resourceLimits)) {
    // One value for the lines: a key/value list holds one string per label.
    items.push({ label: 'Resource limits', value: describeResourceLimits(job.resourceLimits).join('; ') });
  }
  if (restart !== null) {
    items.push({ label: 'Restart on exit', value: restart });
  }
  if (retries !== null) {
    items.push({ label: 'Retries', value: retries });
  }
  if (job.skipExitCodes !== undefined && job.skipExitCodes.length > 0) {
    items.push({ label: 'Skipped exit codes', value: `${job.skipExitCodes.join(', ')}: recorded as skipped, never counted as a failure` });
  }
  if (rotation !== null) {
    items.push({ label: 'Log rotation', value: rotation });
  }
  if (liveness !== null) {
    items.push({ label: 'Liveness check', value: liveness });
  }
  if (progress !== null) {
    items.push({ label: 'Progress', value: progress });
  }
  if (job.maxConcurrency !== undefined) {
    items.push({ label: 'Max concurrent runs', value: job.maxConcurrency });
  }
  return (
    <Card shadow={false}>
      {job.description && descriptionLines(job.description)}
      <KeyValueList items={items} ariaLabel="Job configuration" />
    </Card>
  );
}
