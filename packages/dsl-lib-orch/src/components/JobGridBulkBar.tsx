import React from 'react';
import { BulkActionsToolbar, ButtonAction } from '@wadeck-app/dsl-ui';

export interface JobGridBulkBarProps {
  selectedCount: number;
  onClear: () => void;
  onEnable: () => void;
  onDisable: () => void;
  onTrigger: () => void;
  onDelete: () => void;
}

/** The floating bulk bar of the selection. Internal: not a DSL node type. */
export function JobGridBulkBar({ selectedCount, onClear, onEnable, onDisable, onTrigger, onDelete }: JobGridBulkBarProps): React.ReactElement {
  return (
    <BulkActionsToolbar floating selectedCount={selectedCount} onClearSelection={onClear}>
      <ButtonAction label="Enable" icon="check" variant="secondary" onClick={onEnable} />
      <ButtonAction label="Disable" icon="x" variant="secondary" onClick={onDisable} />
      <ButtonAction label="Run now" icon="play" variant="primary" onClick={onTrigger} />
      <ButtonAction label="Delete" icon="trash" variant="danger" onClick={onDelete} />
    </BulkActionsToolbar>
  );
}
