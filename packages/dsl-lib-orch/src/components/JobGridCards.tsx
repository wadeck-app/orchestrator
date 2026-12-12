import React from 'react';
import type { TriggerRefused } from '../types.js';
import { JobCard } from './JobCard.js';
import { HorizontalStack } from '@wadeck-app/dsl-ui';
import { getConsecutiveFailures, type JobWithUptime } from './job-grid-model.js';

export interface JobGridCardsProps {
  items: JobWithUptime[];
  uptimeMap?: Record<string, number | null>;
  selected: Set<string>;
  onToggleSelect: (id: string) => void;
  onOpen: (id: string) => void;
  onTrigger: (id: string, opts?: { force: true }) => Promise<void | TriggerRefused>;
  onToggle: (id: string, enabled: boolean) => Promise<void>;
}

/** The card view of the grid. Internal: not a DSL node type. */
export function JobGridCards({ items, uptimeMap, selected, onToggleSelect, onOpen, onTrigger, onToggle }: JobGridCardsProps): React.ReactElement {
  return (
    <HorizontalStack minColumn={20} gap="gap-4" align="items-stretch">
      {items.map((item) => (
        <JobCard key={item.job.id} job={item.job} runHistory={item.runHistory}
          uptimePercent={uptimeMap?.[item.job.id] ?? item.uptimePercent}
          progress={item.progress}
          consecutiveFailures={getConsecutiveFailures(item.runHistory)}
          onClick={() => onOpen(item.job.id)}
          onTrigger={onTrigger} onToggle={onToggle}
          selected={selected.has(item.job.id)}
          onSelect={() => onToggleSelect(item.job.id)} />
      ))}
    </HorizontalStack>
  );
}
