import React from 'react';
import { Badge, type BadgeProps } from '@wadeck-app/dsl-ui';
import type { AuditEntry } from './AuditEntryRow.js';

export interface AuditEntryIconProps {
  event: string;
  entry: AuditEntry;
}

interface Look {
  /** A name of the shared dsl-ui icon list (the list has no power, ban, square, clock or toggle: the nearest names stand in). */
  icon: string;
  variant: NonNullable<BadgeProps['variant']>;
}

const NEUTRAL: Look = { icon: 'info', variant: 'default' };

// @formatter:off
const LOOKS: Record<string, Look> = {
  'daemon.start':         { icon: 'rocket',         variant: 'primary' },
  'daemon.restart':       { icon: 'refresh-cw',     variant: 'primary' },
  // Nothing was started: the job's own exit-code skip, or a firing refused (concurrency, adopted, liveness).
  // Neutral on purpose, it asks for nothing.
  'job.skipped':          { icon: 'chevron-right',  variant: 'default' },
  // A manual trigger the daemon turned down (job at its concurrency limit): somebody asked, nothing ran.
  'job.trigger_refused':  { icon: 'lock',           variant: 'warning' },
  // The daemon died with runs open and closed them at the next start: worth a look, not the job's fault.
  'runs.orphaned_closed': { icon: 'triangle-alert', variant: 'warning' },
  'job.triggered_manual': { icon: 'play',           variant: 'primary' },
  'job.killed_manual':    { icon: 'x',              variant: 'warning' },
  'job.started':          { icon: 'arrow-right',    variant: 'default' },
  'job.added':            { icon: 'plus',           variant: 'success' },
  'job.deleted':          { icon: 'trash',          variant: 'danger' },
  'job.edited':           { icon: 'pencil',         variant: 'default' },
  'job.enabled':          { icon: 'unlock',         variant: 'success' },
  'job.disabled':         { icon: 'archive',        variant: 'default' },
};
// @formatter:on

/** The icon and the tone of an audit event; the neutral one for an event this file does not know. */
function lookOf(event: string, entry: AuditEntry): Look {
  if (event === 'job.completed') {
    // A run flagged skipped keeps the child's real exit code and is not a failure (same rule as the daemon).
    if (entry.skipped === true) {
      return LOOKS['job.skipped']!;
    }
    return entry.exitCode === 0 ? { icon: 'check', variant: 'success' } : { icon: 'x', variant: 'danger' };
  }
  // A restart asked for by hand. A warning when the old instance was ended and nothing took its place.
  if (event === 'job.restarted') {
    return { icon: 'rotate-ccw', variant: entry.started === false ? 'warning' : 'primary' };
  }
  return LOOKS[event] ?? NEUTRAL;
}

/**
 * The icon of an audit event, drawn by dsl-ui: a Badge with no text, in the variant that carries the tone.
 *
 * @registryCategory atomic
 * @registryTags audit icon event
 */
export function AuditEntryIcon({ event, entry }: AuditEntryIconProps): React.ReactElement {
  const { icon, variant } = lookOf(event, entry);
  return <Badge label="" icon={icon} variant={variant} tone="subtle" size="xs" data={{ tone: variant }} />;
}
