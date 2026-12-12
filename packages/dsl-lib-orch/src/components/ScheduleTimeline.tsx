import React, { useState, useCallback } from 'react';
import { ButtonAction, HorizontalStack, Notice, Section, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { describeMoment } from '../relative-time.js';
import { postTriggerEarly } from '../trigger-job.js';
import { getErrorMessage, type TriggerRefused } from '../types.js';
import { CannotBeRead } from '../cannot-be-read.js';
import type { SourceFailure } from '../source-failure.js';

export interface ScheduleEntry {
  jobId: string;
  label: string;
  next: string[];
}

interface FlatFiring {
  ts: string;
  label: string;
  jobId: string;
}

interface DayGroup {
  date: string;
  firings: FlatFiring[];
}

export interface ScheduleTimelineProps {
  firings?: ScheduleEntry[];
  /**
   * Fired once a Run early this component ran itself has settled, started or refused, so the page
   * can reload the schedule. The component posts itself because a page-owned brain sees a status,
   * never the 200 body that says the job was already running and nothing started.
   */
  onAfterRunEarly?: () => void;
  /** Set by the page from `$ctx.$sourceErrors.<source>` when the firings failed to load: said instead of "No upcoming cron jobs". */
  loadError?: SourceFailure;
}

type RunEarlyState =
  | { kind: 'pending' }
  | { kind: 'ok' }
  | { kind: 'error'; message: string }
  | { kind: 'refused'; refusal: TriggerRefused };

// How long each outcome stays on the button. A refusal stays longest: it carries a question.
const FEEDBACK_MS = { ok: 2000, error: 3000, refused: 5000 } as const;

/*
 * Was the last of three private relative-time functions in dsl-lib-orch, and the only future-facing one.
 * `precise` exists in the shared module for this call site: without it the minutes go, and on a list
 * of upcoming firings the minutes are what is being read.
 *
 * One wording change comes with it. The old version said "now" for anything already past, which hid
 * a firing the daemon missed behind the same word it uses for one about to happen; describeMoment
 * says "overdue by 5m". That is the distinction the schedule page exists to show.
 */
function fmtTime(iso: string): string {
  const d = new Date(iso);
  // violations-suppress: ts/no-locale-date display-only time formatting, locale acceptable
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  // violations-suppress: ts/no-locale-date display-only date formatting, locale acceptable
  return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

const OS_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The wording and the variant of the Run early button for each outcome. */
function runEarlyLook(state: RunEarlyState | undefined): { label: string; variant: 'secondary' | 'success' | 'danger-outline' | 'neutral' } {
  if (state?.kind === 'ok') {
    return { label: 'Triggered', variant: 'success' };
  }
  if (state?.kind === 'error') {
    return { label: 'Error', variant: 'danger-outline' };
  }
  if (state?.kind === 'refused') {
    return { label: `Already running (${state.refusal.running}/${state.refusal.maxConcurrency}) - run anyway?`, variant: 'neutral' };
  }
  if (state?.kind === 'pending') {
    return { label: 'Running...', variant: 'secondary' };
  }
  return { label: 'Run early', variant: 'secondary' };
}

/** The firings, already sorted by time, in one group per calendar day (the order is kept). */
function groupByDay(flat: FlatFiring[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const f of flat) {
    const date = fmtDate(f.ts);
    const last = groups[groups.length - 1];
    if (last !== undefined && last.date === date) {
      last.firings.push(f);
    } else {
      groups.push({ date, firings: [f] });
    }
  }
  return groups;
}

/**
 * @registryCategory composite
 * @registryTags schedule timeline cron firings
 */
export function ScheduleTimeline({ firings = [], onAfterRunEarly, loadError }: ScheduleTimelineProps): React.ReactElement {
  // key = `${jobId}:${ts}`
  const [btnState, setBtnState] = useState<Record<string, RunEarlyState>>({});

  const handleRunEarly = useCallback(async (jobId: string, key: string) => {
    const current = btnState[key];
    if (current?.kind === 'pending') {
      return;
    }
    // Clicking while the refusal is showing is the answer to "run anyway?".
    const force = current?.kind === 'refused';
    const settle = (next: RunEarlyState, ms: number): void => {
      setBtnState(s => ({ ...s, [key]: next }));
      setTimeout(() => setBtnState(s => { const n = { ...s }; delete n[key]; return n; }), ms);
    };
    setBtnState(s => ({ ...s, [key]: { kind: 'pending' } }));
    try {
      const refused = await postTriggerEarly(jobId, force ? { force: true } : undefined);
      if (refused) {
        settle({ kind: 'refused', refusal: refused }, FEEDBACK_MS.refused);
      } else {
        settle({ kind: 'ok' }, FEEDBACK_MS.ok);
      }
    } catch (err) {
      settle({ kind: 'error', message: getErrorMessage(err) }, FEEDBACK_MS.error);
    } finally {
      onAfterRunEarly?.();
    }
  }, [onAfterRunEarly, btnState]);

  const flat: FlatFiring[] = (firings as ScheduleEntry[]).flatMap(e =>
    (e.next ?? []).map(ts => ({ ts, label: e.label, jobId: e.jobId }))
  ).sort((a, b) => a.ts.localeCompare(b.ts));

  if (flat.length === 0 && loadError !== undefined) {
    return <CannotBeRead failure={loadError} />;
  }
  if (flat.length === 0) {
    return (
      <VerticalStack gap="gap-4">
        <Text tone="muted" size="xs" text={`Times shown in: ${OS_TZ}`} />
        <Text tone="muted" text="No upcoming cron jobs in the next 24h." />
      </VerticalStack>
    );
  }

  const now = Date.now();
  return (
    <VerticalStack gap="gap-2">
      <Text tone="muted" size="xs" text={`Times shown in: ${OS_TZ}`} />
      {groupByDay(flat).map(day => (
        <Section key={day.date} title={day.date}>
          <VerticalStack gap="gap-1">
            {day.firings.map(f => {
              const key = `${f.jobId}:${f.ts}`;
              const state = btnState[key];
              const { label, variant } = runEarlyLook(state);
              return (
                <VerticalStack key={key} gap="gap-1">
                  {/* One line: the time keeps its size, the name takes the room and is cut with an ellipsis, the actions sit at the end. */}
                  <HorizontalStack gap="gap-3" paddingX="sm" paddingY="sm" itemSizes={['auto', 'flex', 'end']}>
                    <Text tone="muted" size="xs" mono text={fmtTime(f.ts)} />
                    <Text text={f.label} truncate />
                    <HorizontalStack gap="gap-3">
                      <Text tone="muted" size="xs" text={describeMoment(f.ts, now, { precise: true })} />
                      <ButtonAction
                        label={label}
                        variant={variant}
                        size="xs"
                        disabled={state?.kind === 'pending'}
                        onClick={() => { void handleRunEarly(f.jobId, key); }}
                      />
                    </HorizontalStack>
                  </HorizontalStack>
                  {/* The error text is the only place the reason for a failed run is shown. */}
                  {state?.kind === 'error' && <Notice variant="danger" label={state.message} />}
                </VerticalStack>
              );
            })}
          </VerticalStack>
        </Section>
      ))}
    </VerticalStack>
  );
}
