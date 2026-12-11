import React from 'react';
import { ButtonAction, Checkbox, HorizontalStack } from '@wadeck-app/dsl-ui';
import type { ViewMode } from './job-grid-model.js';

export interface JobGridToolbarProps {
  filters?: React.ReactNode;
  /** Whether any job is visible (the select-all box is absent otherwise). */
  hasVisible: boolean;
  allVisibleSelected: boolean;
  onToggleSelectAll: () => void;
  viewMode: ViewMode;
  onToggleView: () => void;
  onAddJob: () => void;
  onExport?: () => void;
  onImport?: () => void;
}

/** One toolbar: filters left, actions right. Internal: not a DSL node type. */
export function JobGridToolbar({ filters, hasVisible, allVisibleSelected, onToggleSelectAll, viewMode, onToggleView, onAddJob, onExport, onImport }: JobGridToolbarProps): React.ReactElement {
  return (
    // The filters arrive as a slot so they share this row instead of stacking above it - the actions alone used 85px of a 1152px row.
    <HorizontalStack gap="gap-3" justify="justify-between" wrap>
      <HorizontalStack gap="gap-3" wrap>
        {filters}
        {/* Select-all lives here rather than in a header cell, because TableColumn.label is a
            string. It therefore also covers grid view, which never had one.

            Visibly labelled, not just aria-labelled: a bare checkbox sitting beside the filter
            chips reads as one more filter. The checked state carries the select/deselect sense,
            which is what a checkbox is for. */}
        {hasVisible && <Checkbox label="Select all" checked={allVisibleSelected} onChange={onToggleSelectAll} />}
      </HorizontalStack>
      <HorizontalStack gap="gap-2">
        {onExport && <ButtonAction variant="secondary" label="Export" onClick={onExport} />}
        {onImport && <ButtonAction variant="secondary" label="Import" onClick={onImport} />}
        <ButtonAction label="Add job" onClick={onAddJob} />
        {/* The label (accessible name and tooltip) and the icon both name where the click goes. */}
        <ButtonAction variant="ghost" iconOnly icon={viewMode === 'grid' ? 'layout-list' : 'layout-grid'} label={viewMode === 'grid' ? 'List view' : 'Grid view'} onClick={onToggleView} />
      </HorizontalStack>
    </HorizontalStack>
  );
}
