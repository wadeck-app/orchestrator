import React, { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LogPane, useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
import type { ProgressEstimate } from '../types.js';
import { LogShell } from './forks/LogShell.js';
import { useWidePane } from './log-pane-width.js';
import { getApiBase } from '../runtime-config.js';
import { renderLogLine } from './log-line.js';
import { countMatchingLines, logIsLiveOf } from './log-viewer-model.js';
import { useLogRuns } from './useLogRuns.js';
import { useJobRunning } from './useJobRunning.js';
import { useLogStream } from './useLogStream.js';
import { useLogFollow } from './useLogFollow.js';
import { useJobKillRestart } from './useJobKillRestart.js';
import { LogViewerHeader } from './LogViewerHeader.js';

// Kept importable from here.
export { renderLogLine } from './log-line.js';

export interface LogViewerProps {
  jobId: string;
  apiBase?: string;
  /** Grow to the host's height instead of stopping at the 75vh fallback cap. */
  fill?: boolean;
  /** The job's `progress` (GET /api/jobs/{id}), shown at the end of the toolbar. Both log pages (the module's and the standalone app's) pass it. */
  progress?: ProgressEstimate | null;
}

/**
 * @registryCategory composite
 * @registryTags log viewer streaming sse
 */
export function LogViewer({ jobId, apiBase = getApiBase(), fill = false, progress }: LogViewerProps): React.ReactElement {
  const [searchParams, setSearchParams] = useSearchParams();
  /*
   * The run the READER pinned. '' means the live tail, and that is the default.
   *
   * It used to be seeded with the newest run as soon as the run list arrived, so every reader looked
   * pinned to the server. The server could then only keep the tail live by following the newest file
   * whatever the pin said - which appended a NEW run's output to the run on screen, two runs
   * interleaved in one pane with nothing marking the seam. Only an explicit choice pins now.
   */
  const [selectedRun, setSelectedRun] = useState<string>(searchParams.get('run') ?? '');
  const { confirm, notify, dialog } = useConfirmNotifyDialog();
  const [widePane, toggleWidePane] = useWidePane();
  const follow = useLogFollow();
  const { search, autoScroll } = follow;
  const { runs, latestRunName } = useLogRuns(jobId, apiBase);
  const [isJobRunning, setIsJobRunning] = useJobRunning(jobId, apiBase);
  const { lines, connected } = useLogStream(jobId, apiBase, selectedRun, follow.followAgain);
  // Hide the button right away after a kill; the status poll re-shows it if a new run starts.
  const { killing, restarting, handleKillJob, handleRestartJob } = useJobKillRestart(jobId, apiBase, () => setIsJobRunning(false), { confirm, notify });

  // Whether the pane can still receive output (three-valued, see logIsLiveOf).
  const logIsLive = logIsLiveOf(selectedRun, latestRunName, isJobRunning);

  const handleSelectRun = (name: string): void => {
    setSelectedRun(name);
    setSearchParams(name ? { run: name } : {}, { replace: true });
  };

  // Memoised: a render that changes neither the lines nor the query does not scan them again.
  const matchCount = useMemo(() => countMatchingLines(lines, search), [lines, search]);

  const renderLineText = useCallback(
    (text: string, ranges: ReadonlyArray<readonly [number, number]>, activeRange?: readonly [number, number] | null) =>
      renderLogLine(text, ranges, activeRange, apiBase),
    [apiBase],
  );

  return (
    <LogShell
      fill={fill}
      wide={widePane}
      header={
        <LogViewerHeader
          runSelect={{ runs, latestRunName, selectedRun, isJobRunning, onSelect: handleSelectRun }}
          jobChips={{ jobId, isJobRunning, restarting, killing, onRestart: handleRestartJob, onKill: handleKillJob }}
          viewChips={{ logIsLive, autoScroll, selectedRun, onToggleFollow: follow.toggleFollow, widePane, onToggleWide: toggleWidePane }}
          countText={connected
            ? matchCount !== null ? `${matchCount} / ${lines.length} lines` : `${lines.length} lines`
            : 'Connecting...'}
          search={search}
          onSearch={follow.handleSearch}
          progress={progress}
        />
      }
    >
      <LogPane
        lines={lines}
        ariaLabel={`Log of job ${jobId}`}
        variant="bare"
        // The console green: the `success` tone, which the terminal palette of LogShell sets to green-400.
        ink="success"
        // Under the toolbar, in a frame that takes what is left. Without `fill` the pane keeps its own 75vh cap and shrinks with the frame.
        fillHeight={fill ? 'parent' : false}
        // Our chip is the follow control and the only one: it drives the pane, the pane reports the reader's scrolling back to it.
        showFollowToggle={false}
        follow={autoScroll && !follow.resyncPane}
        onFollowChange={follow.handlePaneFollowChange}
        // Our SearchBar owns the input and the count. The pane only marks and filters, as the page always did.
        search="external"
        searchMode="filter"
        query={search}
        renderLineText={renderLineText}
        // The stream is stripped on ingest (see stripEscapeSequences): nothing left for the pane to strip, and nothing capped.
        stripAnsi={false}
        maxLines={Infinity}
        // With a query and no line at all the pane would say "No log output yet": the answer to the query is that nothing matches.
        // While connecting the pane stays blank otherwise, the header says "Connecting...".
        emptyText={search ? 'No matching lines.' : connected ? 'No log output yet' : ''}
      />
      {/* Asks before killing or restarting: the app's own dialog, not the browser's confirm(). See useConfirmNotifyDialog (dsl-ui). */}
      {dialog}
    </LogShell>
  );
}
