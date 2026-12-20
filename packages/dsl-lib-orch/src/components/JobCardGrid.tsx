import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HorizontalStack, Spinner, Text, VerticalStack, useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
import { CannotBeRead } from '../cannot-be-read.js';
import type { SourceFailure } from '../source-failure.js';
import { appPath } from '../runtime-config.js';
import { filterJobs, readViewMode, writeViewMode, type JobWithUptime, type ViewMode } from './job-grid-model.js';
import { useRefreshPastEta } from './useRefreshPastEta.js';
import { useJobSelection } from './useJobSelection.js';
import { useJobActions } from './useJobActions.js';
import { useBulkActions } from './useBulkActions.js';
import { JobGridToolbar } from './JobGridToolbar.js';
import { JobGridBulkBar } from './JobGridBulkBar.js';
import { JobGridCards } from './JobGridCards.js';
import { JobGridList } from './JobGridList.js';

// Kept importable from here: the tests and other code reach them through this file.
export { getConsecutiveFailures, type JobWithUptime } from './job-grid-model.js';

export interface JobCardGridProps {
  items?: JobWithUptime[];
  /** Set by the page from `$ctx.$sourceErrors.<source>` when the jobs failed to load: said instead of a spinner that never ends. */
  loadError?: SourceFailure;
  // Filter props -- driven by DSL $vars (SearchBar + JobFilterChips)
  search?: string;
  filter?: string;
  /**
   * The filter controls, rendered on the left of this component's own toolbar.
   *
   * Same arrangement as dsl-ui's DataTable, which takes its filters as a slot for the same
   * reason: the toolbar has to hold the filters and the actions, and only this component can
   * host the view toggle, whose state and persistence live here. Without the slot the page
   * stacked its filters above, leaving the toolbar alone on a row that used 7% of the page
   * width for an 85px button.
   *
   * @slot tag:filter, tag:atomic, tag:composite, tag:layout
   */
  filters?: React.ReactNode;
  uptimeMap?: Record<string, number | null>;
  // DSL $outputs callbacks -- injected via registry-overrides when $id is declared
  onToggle?: (id: string, enabled: boolean) => void;
  /**
   * Same event as onToggle, with ONE plain object, which is what a named `$actions` handler takes as its body
   * (positional arguments never reach an action): `POST /jobs/{id}/{action}`. Wins over onToggle when both are set.
   */
  onToggleJob?: (payload: { id: string; action: 'enable' | 'disable' }) => void;
  onJobClick?: (id: string) => void;
  /** Same event as onJobClick, with one plain object, for a named `$actions` handler. Wins over onJobClick. */
  onOpenJob?: (payload: { id: string }) => void;
  onAddJob?: () => void;
  onBulkEnable?: (ids: string[]) => void;
  onBulkDisable?: (ids: string[]) => void;
  onBulkTrigger?: (ids: string[]) => void;
  onBulkDelete?: (ids: string[]) => void;
  /**
   * Fired once a bulk action this component ran itself has finished.
   *
   * A bulk action cannot be a single DSL brain -- an `$http` brain takes one URL, so "delete these
   * four" has no expression -- so the fan-out stays here. Without this the page's job source only
   * catches up on its next poll, and for up to 30s the deleted cards are still on screen.
   */
  onAfterBulk?: () => void;
  /**
   * Fired once a Run now this component ran itself has settled, whether the job started or was
   * refused for being at its concurrency limit.
   *
   * The page cannot own the POST: a brain sees a status, never the 200 body that says the run was
   * refused, so a refusal on a page-owned trigger looked exactly like a started run. The component
   * posts itself and uses this to ask the page to reload.
   */
  onAfterTrigger?: () => void;
  /**
   * Fired every few seconds while a running job's estimate says it should be over by now.
   *
   * The list only learns that a run ended from its next poll (30 s), so a 5 s job sat on "Running 99% (due now)" for up
   * to 25 s after it had finished. The page answers by reloading its job source. Jobs with no estimate (no history yet,
   * long-running servers) never fire it: there is no end time to wait for.
   */
  onRefreshWanted?: () => void;
  onExport?: () => void;
  onImport?: () => void;
}

/**
 * @registryCategory composite
 * @registryTags job grid cards list
 */
export function JobCardGrid({ items, loadError, search = '', filter = 'all', filters, uptimeMap, onExport, onImport, onToggle, onToggleJob, onJobClick, onOpenJob, onAddJob, onBulkEnable, onBulkDisable, onBulkTrigger, onBulkDelete, onAfterBulk, onAfterTrigger, onRefreshWanted }: JobCardGridProps): React.ReactElement {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState<ViewMode>(readViewMode);
  const { selected, toggle: toggleSelect, toggleAll, clear } = useJobSelection();
  const { confirm, notify, dialog } = useConfirmNotifyDialog();
  useRefreshPastEta(items, onRefreshWanted);
  const { handleTrigger, handleRowTrigger, handleToggle } = useJobActions({ onToggle, onToggleJob, onAfterTrigger }, { confirm, notify });
  const bulk = useBulkActions(selected, clear, { onBulkEnable, onBulkDisable, onBulkTrigger, onBulkDelete, onAfterBulk }, { confirm, notify });

  const toggleView = () => {
    const next = viewMode === 'grid' ? 'list' : 'grid';
    setViewMode(next);
    writeViewMode(next);
  };
  const openJob = (id: string) => {
    if (onOpenJob) { onOpenJob({ id }); return; }
    if (onJobClick) { onJobClick(id); return; }
    navigate(appPath(`/jobs/${id}`));
  };

  // dsl-ui's Spinner rather than a hand-rolled div, for the accessible name the raw one lacked.
  if (!items && loadError !== undefined) {
    return <CannotBeRead failure={loadError} />;
  }
  if (!items) {
    return <HorizontalStack justify="justify-center"><Spinner size="lg" /></HorizontalStack>;
  }

  const visible = filterJobs(items, search, filter);
  const allVisibleSelected = visible.length > 0 && visible.every(i => selected.has(i.job.id));

  return (
    <VerticalStack gap="gap-4">
      <JobGridToolbar
        filters={filters}
        hasVisible={visible.length > 0}
        allVisibleSelected={allVisibleSelected}
        onToggleSelectAll={() => toggleAll(visible.map(i => i.job.id), allVisibleSelected)}
        viewMode={viewMode}
        onToggleView={toggleView}
        onAddJob={() => (onAddJob ? onAddJob() : navigate(appPath('/jobs/new')))}
        onExport={onExport}
        onImport={onImport}
      />

      <JobGridBulkBar
        selectedCount={selected.size}
        onClear={clear}
        onEnable={bulk.handleBulkEnable}
        onDisable={bulk.handleBulkDisable}
        onTrigger={bulk.handleBulkTrigger}
        onDelete={bulk.handleBulkDelete}
      />

      {items.length === 0 && <HorizontalStack justify="justify-center"><Text text="No jobs registered yet." tone="muted" /></HorizontalStack>}
      {/* List view gets this from DataTable's emptyMessage; saying it twice there is worse than
          saying it once in each place. */}
      {viewMode === 'grid' && items.length > 0 && visible.length === 0 && <HorizontalStack justify="justify-center"><Text text="No jobs match the current filter." tone="muted" /></HorizontalStack>}

      {viewMode === 'grid' ? (
        <JobGridCards
          items={visible}
          uptimeMap={uptimeMap}
          selected={selected}
          onToggleSelect={toggleSelect}
          onOpen={openJob}
          onTrigger={handleTrigger}
          onToggle={handleToggle}
        />
      ) : (
        <JobGridList
          items={visible}
          selected={selected}
          onToggleSelect={toggleSelect}
          onRunNow={(id, label) => { void handleRowTrigger(id, label); }}
          onOpen={openJob}
        />
      )}
      {dialog}
    </VerticalStack>
  );
}
