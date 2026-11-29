import React, { useState, useEffect } from 'react';
import { Zap } from 'lucide-react';
import { getErrorMessage, isJobRunning, liveOrLatestRun, type Job, type ProgressEstimate, type RuntimeEntry } from '../types.js';
import { postTrigger, readErrorSentence } from '../trigger-job.js';
import { TriggerButton } from './TriggerButton.js';
import { DryRunButton } from './DryRunButton.js';
import { RestartButton } from './RestartButton.js';
import { JobToggle } from './JobToggle.js';
import { JobProgress } from './JobProgress.js';
import { ButtonAction, ButtonCancel, ButtonLink, useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
import { TYPE_BADGE_BASE, TYPE_COLORS } from './JobCard.js';
import { deleteJob } from '../job-delete.js';
import { formatElapsed } from '../relative-time.js';
import { appPath, getApiBase } from '../runtime-config.js';

// @formatter:off
// violations-suppress: tailwind/no-raw-color-class blue running banner -- no semantic token for info/running state
const BANNER_CLS   = 'mb-4 flex items-center gap-4 px-4 py-3 rounded-lg border-l-4 border-blue-500 bg-blue-50 dark:bg-blue-950';
// @formatter:on

export interface RunningBannerDetailProps {
  job: Job;
  jobId: string;
  runHistory?: RuntimeEntry[];
  /** The `progress` of the job source: shown next to the elapsed time while the job runs, nothing otherwise. */
  progress?: ProgressEstimate | null;
  /**
   * Fired once a Run now this component ran itself has settled, started or refused. The component
   * posts the trigger itself because a page-owned brain cannot see a refusal (a 200 body, not a
   * status); this lets the page reload.
   */
  onAfterTrigger?: () => void;
  onDelete?: () => void;
  onDryRun?: () => void;
  /** Fired, after the confirmation, instead of the component posting the restart itself. Only a running job with no timeout offers Restart. */
  onRestart?: () => void;
  onViewLogs?: () => void;
  onEdit?: () => void;
  onKill?: () => void;
}

/**
 * @registryCategory composite
 * @registryTags job detail running banner design-a
 */
export function RunningBannerDetail({ job, jobId, runHistory, progress, onAfterTrigger, onKill, onDelete, onDryRun, onRestart, onViewLogs, onEdit }: RunningBannerDetailProps): React.ReactElement | null {
  const [, setTick] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [killing, setKilling] = useState(false);
  const { confirm, notify, dialog } = useConfirmNotifyDialog();
  const [justKilled, setJustKilled] = useState(false);

  // The instance that is alive, not a newer one that already ended.
  const currentRun = liveOrLatestRun(runHistory);
  const isRunning = isJobRunning(runHistory) && !justKilled;

  // A new run must clear the optimistic hide, otherwise the banner stays hidden forever.
  useEffect(() => { setJustKilled(false); }, [currentRun?.pid]);

  useEffect(() => {
    if (!isRunning) {
      return;
    }
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [isRunning]);

  const handleTrigger = async (id: string, opts?: { force: true }) => {
    try {
      return await postTrigger(id, opts);
    } finally {
      onAfterTrigger?.();
    }
  };

  // Asks, then kills. The gate used to be a native confirm(), which blocks the page and cannot be
  // styled -- on a kill prompt that is exactly when the reader should be able to tell they are still
  // in the dashboard. See useConfirmNotifyDialog (dsl-ui).
  const handleKill = (): void => {
    const pid = currentRun?.pid;
    void confirm({
      title: 'Kill this process?',
      message: pid != null ? `PID ${pid}. The job stops immediately.` : 'The job stops immediately.',
      confirmLabel: 'Kill',
    }).then((yes) => {
      if (yes) { void killNow(); }
    });
  };

  const killNow = async (): Promise<void> => {
    setKilling(true);
    try {
      if (onKill) {
        /*
         * The page owns the kill, so the outcome is not ours to claim.
         *
         * `onKill` is the DSL's publishOutput: synchronous, returns undefined, never rejects. The old
         * `await (onKill as () => Promise<void>)()` was a cast to a promise that does not exist, so
         * control always fell through to setJustKilled and the banner vanished as if the kill had
         * worked. A kill the daemon refused looked exactly like one that succeeded. Confirmed in the
         * browser with the request blocked: the process was still alive, the run still open, and the
         * page showed "Run now".
         *
         * The page reloads its job source on the same event, and that reload is what tells the truth.
         * The failure itself surfaces through the brain's `$error`, via MutationFeedback on the page.
         */
        onKill();
        return;
      }
      const res = await fetch(`${getApiBase()}/api/jobs/${jobId}/kill`, { method: 'POST' });
      if (!res.ok) {
        // The app's own dialog, for the same reason as the confirmation above. See useConfirmNotifyDialog (dsl-ui).
        void notify({ title: 'Could not kill the process', message: await readErrorSentence(res, `Failed to kill job (HTTP ${res.status})`) });
        return;
      }
      setJustKilled(true);
    } catch (err) {
      void notify({ title: 'Could not kill the process', message: getErrorMessage(err) });
    } finally {
      setKilling(false);
    }
  };

  const handleDelete = () => {
    if (onDelete) { onDelete(); return; }
    if (!confirmDelete) { setConfirmDelete(true); return; }
    // Only a deletion that happened leaves the page: a refused PIN or a refused route is said, not followed by a page that no longer has its job.
    void deleteJob(jobId).then(() => { window.location.href = appPath('/'); }, (err: unknown) => { void notify({ title: 'Could not delete the job', message: getErrorMessage(err) }); });
  };

  // After every hook: the page mounts this before its data arrives, and a return ahead of the hooks
  // makes the first render call none and the next call all of them.
  if (!job) {
    return null;
  }

  const typeBadgeCls = `${TYPE_BADGE_BASE} ${TYPE_COLORS[job.type as keyof typeof TYPE_COLORS] ?? 'bg-tag-once-bg text-tag-once'}`;

  return (
    <div>
      {isRunning && currentRun && (
        <div className={BANNER_CLS}>
          <span className="flex items-center gap-2 flex-1 min-w-0">
            {/* violations-suppress: tailwind/no-raw-color-class blue pulse dot for running state */}
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 animate-pulse shrink-0" />
            <span className="font-semibold text-content">Running</span>
            <span className="text-muted text-sm">&middot;</span>
            <span className="text-sm text-content font-mono">{formatElapsed(currentRun.startedAt, Date.now())}</span>
            {currentRun.pid != null && (
              <>
                <span className="text-muted text-sm">&middot;</span>
                <span className="text-xs text-muted">PID {currentRun.pid}</span>
              </>
            )}
            {progress != null && (
              <>
                <span className="text-muted text-sm">&middot;</span>
                <JobProgress progress={progress} />
              </>
            )}
          </span>
          <RestartButton job={job} jobId={jobId} running={isRunning} onRestart={onRestart} />
          <ButtonAction label="Kill process" variant="danger" onClick={handleKill} disabled={killing} loading={killing} />
        </div>
      )}

      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <span className={typeBadgeCls}>{job.type}</span>
        <JobToggle job={job} />
        {!isRunning && <TriggerButton jobId={jobId} onTrigger={handleTrigger} />}
        <DryRunButton job={job} jobId={jobId} onDryRun={onDryRun} />
        {onViewLogs
          ? <ButtonAction label="View logs" variant="secondary" onClick={onViewLogs} />
          : <ButtonLink to={appPath(`/jobs/${jobId}/logs`)} label="View logs" variant="neutral" />}
        {onEdit
          ? <ButtonAction label="Edit" variant="secondary" onClick={onEdit} />
          : <ButtonLink to={appPath(`/jobs/${jobId}/edit`)} label="Edit" variant="neutral" />}
        {!confirmDelete
          ? <ButtonAction label="Delete" variant="danger" onClick={() => setConfirmDelete(true)} />
          : <div className="flex items-center gap-2">
              <span className="text-sm text-content">Are you sure?</span>
              <ButtonAction label="Yes, delete" variant="danger" onClick={handleDelete} />
              <ButtonCancel onCancel={() => setConfirmDelete(false)} />
            </div>}
      </div>
      {dialog}
    </div>
  );
}
