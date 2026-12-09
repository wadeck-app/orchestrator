import React from 'react';
import { HorizontalStack, Text, Tooltip } from '@wadeck-app/dsl-ui';
import { AuditEntryIcon } from './AuditEntryIcon.js';
import { describeAgo } from '../relative-time.js';

export interface AuditEntry {
  ts: string;
  event: string;
  [key: string]: unknown;
}

export interface AuditEntryRowProps {
  entry: AuditEntry;
}

function formatSeconds(ms: number): string {
  const s = ms / 1000;
  return s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
}

/**
 * How long the run took. The daemon writes `durationMs` (audit-wiring.ts); startedAt/finishedAt are
 * what older entries carried and are still read when that is all there is. Null when neither says.
 */
function durationOf(entry: AuditEntry): number | null {
  if (typeof entry.durationMs === 'number') {
    return entry.durationMs;
  }
  if (entry.finishedAt && entry.startedAt) {
    const ms = new Date(entry.finishedAt as string).getTime() - new Date(entry.startedAt as string).getTime();
    return ms >= 0 ? ms : null;
  }
  return null;
}

// Fields rendered as words by formatDetails; the rest of the entry falls through as key=value.
const RENDERED_FIELDS = new Set([
  'ts', 'event', 'label', 'jobId', 'userAgent',
  'exitCode', 'finishedAt', 'startedAt', 'durationMs', 'trigger', 'reason', 'late', 'ip',
]);

function formatDetails(entry: AuditEntry): string {
  const parts: string[] = [];
  if (entry.label) {
    parts.push(String(entry.label));
  }
  else if (entry.jobId) {
    parts.push(String(entry.jobId));
  }

  // null is a run that never produced a code (nothing spawned, or killed): nothing to print.
  if ((entry.event === 'job.completed' || entry.event === 'job.skipped') && typeof entry.exitCode === 'number') {
    parts.push(`exit ${entry.exitCode}`);
  }
  const ms = durationOf(entry);
  // A refusal has a duration of 0 by construction (nothing ran): "0.0s" would suggest a run that took no time.
  if (ms !== null && !(ms === 0 && entry.event === 'job.skipped')) {
    parts.push(formatSeconds(ms));
  }
  if (entry.trigger) {
    parts.push(String(entry.trigger));
  }
  if (entry.reason) {
    parts.push(String(entry.reason));
  }
  // The entry's time is when the daemon noticed; the run itself ended earlier, while the daemon was down.
  if (entry.late === true) {
    parts.push('late');
  }
  if (entry.ip) {
    parts.push(`from ${entry.ip}`);
  }
  for (const [k, v] of Object.entries(entry)) {
    if (RENDERED_FIELDS.has(k) || v === undefined || v === null) {
      continue;
    }
    parts.push(`${k}=${v}`);
  }
  return parts.join(' | ');
}

// Was a private copy of "how long ago", one of three in dsl-lib-orch with three different wordings.
// describeAgo is the shared one; it differs only below two minutes, where it keeps saying seconds
// ("90s ago") instead of rounding to "1m ago".

/**
 * @registryCategory atomic
 * @registryTags audit row entry
 */
export function AuditEntryRow({ entry }: AuditEntryRowProps): React.ReactElement {
  return (
    <HorizontalStack gap="gap-4" align="items-center" justify="justify-between">
      <HorizontalStack gap="gap-2" align="items-center">
        <AuditEntryIcon event={entry.event} entry={entry} />
        <Text text={entry.event} />
        <Text text={formatDetails(entry)} tone="muted" />
      </HorizontalStack>
      {/* The exact timestamp stays one hover away, as the native title it replaces. */}
      <Tooltip content={entry.ts}>
        <Text text={describeAgo(entry.ts, Date.now())} tone="muted" size="xs" />
      </Tooltip>
    </HorizontalStack>
  );
}
