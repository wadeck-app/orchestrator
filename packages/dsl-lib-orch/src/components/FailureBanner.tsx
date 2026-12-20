import React, { useState } from 'react';
import { Badge, ButtonAction, Card, HorizontalStack, Text } from '@wadeck-app/dsl-ui';
import type { RuntimeEntry } from '../types.js';
import { FloatingStack } from './forks/FloatingStack.js';
import { RunLogLink } from './RunLogLink.js';

export interface FailureEntry {
  jobId: string;
  entry: RuntimeEntry;
  jobLabel?: string;
}

export interface FailureBannerProps {
  failures: FailureEntry[];
  onAcknowledge: (jobId: string) => void;
  onAcknowledgeAll: () => void;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

const HIDDEN_KEY = 'orchestrator.failures.hidden';

// One failed run: the job and the start of the run (a later failure of the same job is a new notice).
function failureKey(f: FailureEntry): string {
  return `${f.jobId}@${f.entry.startedAt ?? ''}`;
}

function readHidden(): string[] {
  try {
    const raw = window.localStorage.getItem(HIDDEN_KEY);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === 'string') : [];
  } catch (e) {
    // A browser with storage off keeps the choice for this page only: the notices still hide, they just come back on reload.
    console.warn('[FailureBanner] cannot read the hidden failures from localStorage; Hide lasts until the page reloads.', e);
    return [];
  }
}

function hideAll(failures: FailureEntry[]): string[] {
  const keys = failures.map(failureKey);
  try {
    window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(keys));
  } catch (e) {
    console.warn('[FailureBanner] cannot remember the hidden failures in localStorage; Hide lasts until the page reloads.', e);
  }
  return keys;
}

export function FailureBanner({ failures, onAcknowledge, onAcknowledgeAll }: FailureBannerProps): React.ReactElement | null {
  // The notices float over the page of any module and can sit on what the user is working with (a composer's send button).
  // Hide removes them, without acknowledging a failure nobody has looked at: the navbar figures still count it, and a failure
  // that is not one of the hidden ones brings the notices back. The hidden set is remembered, so a page change does not undo it.
  const [hidden, setHidden] = useState<string[]>(readHidden);
  if (failures.length === 0) {
    return null;
  }
  if (failures.every(f => hidden.includes(failureKey(f)))) {
    return null;
  }

  return (
    <FloatingStack label="Failed jobs">
      {failures.map(f => {
        const time = f.entry.startedAt ? formatTime(f.entry.startedAt) : '';
        return (
          <Card
            key={f.jobId}
            padding="sm"
            shadow
            header={
              <HorizontalStack gap="gap-2" align="items-center" justify="justify-between">
                <Text text={f.jobLabel ?? f.jobId} weight="medium" truncate />
                <Text text={time} tone="muted" size="xs" wrap="never" />
              </HorizontalStack>
            }
          >
            <HorizontalStack gap="gap-2" align="items-center" justify="justify-between">
              <Badge label={`exit ${f.entry.exitCode ?? '?'}`} variant="danger" tone="subtle" size="xs" />
              {/* A run without a start time cannot be addressed, so it gets no link rather than a dead one. */}
              {f.entry.startedAt && (
                <RunLogLink jobId={f.jobId} startedAt={f.entry.startedAt} icon="file-text">Log</RunLogLink>
              )}
              <ButtonAction label="Acknowledge" variant="secondary" size="xs" onClick={() => onAcknowledge(f.jobId)} />
            </HorizontalStack>
          </Card>
        );
      })}
      <HorizontalStack justify="justify-end">
        <ButtonAction label="Hide" variant="ghost" size="xs" onClick={() => setHidden(hideAll(failures))} />
      </HorizontalStack>
      {failures.length > 1 && (
        <ButtonAction label={`Acknowledge all (${failures.length})`} variant="secondary" size="xs" onClick={onAcknowledgeAll} />
      )}
    </FloatingStack>
  );
}
