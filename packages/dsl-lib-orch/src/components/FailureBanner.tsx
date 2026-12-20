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

export function FailureBanner({ failures, onAcknowledge, onAcknowledgeAll }: FailureBannerProps): React.ReactElement | null {
  // Collapsed, the stack is one small button: the notices sit over the page of any module, so the user can get them out of the
  // way of what they are doing (a composer, a send button) without acknowledging a failure they have not looked at yet.
  const [collapsed, setCollapsed] = useState(false);
  if (failures.length === 0) {
    return null;
  }
  if (collapsed) {
    return (
      <FloatingStack label="Failed jobs">
        <div className="self-end">
          <ButtonAction label={`${failures.length} failed`} variant="danger-outline" size="xs" ariaExpanded={false} onClick={() => setCollapsed(false)} />
        </div>
      </FloatingStack>
    );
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
      <div className="self-end">
        <ButtonAction label="Hide" variant="ghost" size="xs" ariaExpanded onClick={() => setCollapsed(true)} />
      </div>
      {failures.length > 1 && (
        <ButtonAction label={`Acknowledge all (${failures.length})`} variant="secondary" size="xs" onClick={onAcknowledgeAll} />
      )}
    </FloatingStack>
  );
}
