import React from 'react';
import { Divider, HorizontalStack, SearchBar, Text } from '@wadeck-app/dsl-ui';
import type { ProgressEstimate } from '../types.js';
import { JobProgress } from './JobProgress.js';
import { LogRunSelect, type LogRunSelectProps } from './LogRunSelect.js';
import { LogJobChips, type LogJobChipsProps } from './LogJobChips.js';
import { LogViewChips, type LogViewChipsProps } from './LogViewChips.js';

export interface LogViewerHeaderProps {
  runSelect: LogRunSelectProps;
  jobChips: LogJobChipsProps;
  viewChips: LogViewChipsProps;
  /** The text of the line count ("12 / 40 lines", "Connecting..."). */
  countText: string;
  search: string;
  onSearch: (value: string) => void;
  progress?: ProgressEstimate | null;
}

/** The toolbar above the log pane. Internal: not a DSL node type. */
export function LogViewerHeader({ runSelect, jobChips, viewChips, countText, search, onSearch, progress }: LogViewerHeaderProps): React.ReactElement {
  return (
    // The count takes the free room (it shrinks first), which pushes the controls to the right edge.
    <HorizontalStack gap="gap-2" itemSizes={[undefined, 'flex', undefined]}>
      {/* One child whatever the run list holds: itemSizes is positional, and an absent child would shift every size. */}
      <>
        {runSelect.runs.length > 0 && <LogRunSelect {...runSelect} />}
      </>
      <Text tone="muted" size="xs" text={countText} />
      {/* The room left in the toolbar goes to the estimate: its text is cut with an ellipsis there instead of running off the edge. */}
      <HorizontalStack gap="gap-3" itemSizes={[undefined, undefined, undefined, 'flex']}>
        {/* The destructive action and the status/view controls, all ChipButton: one component means one geometry. */}
        <HorizontalStack gap="gap-1.5">
          <LogJobChips {...jobChips} />
          <LogViewChips {...viewChips} />
        </HorizontalStack>
        <Divider orientation="vertical" />
        {/* The same SearchBar the job list uses: its own search icon, clear button and role=search. debounceMs 0 keeps
            filtering per keystroke, which a log tail needs. */}
        <SearchBar value={search} onChange={onSearch} placeholder="Search..." debounceMs={0} size="sm" />
        {/* Nothing is drawn without an estimate, so a page that passes none keeps its toolbar as it was. */}
        <JobProgress progress={progress} />
      </HorizontalStack>
    </HorizontalStack>
  );
}
