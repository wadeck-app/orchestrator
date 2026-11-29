import React, { useState, useEffect } from 'react';
import { AlertTriangle, Clock } from 'lucide-react';
import { getErrorMessage, isJobRunning, liveOrLatestRun, type Job, type ProgressEstimate, type RuntimeEntry } from '../types.js';
import { JobProgress } from './JobProgress.js';
import { postTrigger, readErrorSentence } from '../trigger-job.js';
import { TriggerButton } from './TriggerButton.js';
import { DryRunButton } from './DryRunButton.js';
import { RestartButton } from './RestartButton.js';
import { JobToggle } from './JobToggle.js';
import { ButtonAction, ButtonCancel, ButtonLink, useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
import { TYPE_BADGE_BASE, TYPE_COLORS } from './JobCard.js';
import { deleteJob } from '../job-delete.js';
import { formatElapsed } from '../relative-time.js';
import { appPath, getApiBase } from '../runtime-config.js';

// @formatter:off
// violations-suppress: tailwind/no-raw-color-class amber alert for running state -- no semantic token for warning/running state
const ALERT_CARD_CLS = 'mb-4 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950 overflow-hidden';
// @formatter:on

function fmtTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  // violations-suppress: ts/no-locale-date display-only time, locale-aware formatting acceptable
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export interface RunningAlertDetailProps {
  job: Job;
  jobId: string;
  runHistory?: RuntimeEntry[];
  /** The `progress` of the job source: shown while the job runs, nothing otherwise. */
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
 * @registryTags job detail running alert design-b
 */
export function RunningAlertDetail({ job, jobId, runHistory, progress, onAfterTrigger, onKill, onDelete, onDryRun, onRestart, onViewLogs, onEdit }: RunningAlertDetailProps): React.ReactElement | null {
  const [, setTick] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [killing, setKilling] = useState(false);
  const { confirm, dialog } = useConfirmNotifyDialog();
  const [justKilled, setJustKilled] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The instance that is alive, not a newer one that already ended: with several instances the
  // newest run says nothing about whether the job is still running.
  const currentRun = liveOrLatestRun(runHistory);
  const isRunning = isJobRunning(runHistory) && !justKilled;

  // A new run must clear the optimistic hide, otherwise it stays hidden forever.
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
        // The page owns the kill, so the outcome is not ours to claim. See the long note in
        // RunningBannerDetail: `onKill` never rejects, so the old await fell through to setJustKilled
        // and a refused kill looked exactly like a successful one.
        onKill();
        return;
      }
      const res = await fetch(`${getApiBase()}/api/jobs/${jobId}/kill`, { method: 'POST' });
      if (!res.ok) {
        setError(await readErrorSentence(res, `Failed to kill job (HTTP ${res.status})`));
        return;
      }
      setJustKilled(true);
    } catch (err) {
      // A network failure is a refused kill too: say so instead of leaving an unhandled rejection and a silent button.
      setError(getErrorMessage(err));
    } finally { setKilling(false); }
  };

  const handleDelete = () => {
    if (onDelete) { onDelete(); return; }
    if (!confirmDelete) { setConfirmDelete(true); return; }
    // Only a deletion that happened leaves the page: a refused PIN or a refused route is said, not followed by a page that no longer has its job.
    void deleteJob(jobId).then(() => { window.location.href = appPath('/'); }, (err: unknown) => { setError(getErrorMessage(err)); });
  };

  // After every hook: the page mounts this before its data arrives, and a return ahead of the hooks
  // makes the first render call none and the next call all of them.
  if (!job) {
    return null;
  }

  const typeBadgeCls = `${TYPE_BADGE_BASE} ${TYPE_COLORS[job.type as keyof typeof TYPE_COLORS] ?? 'bg-tag-once-bg text-tag-once'}`;

  return (
    <div>
      <div className="flex items-center gap-3 mb-3 flex-wrap">
        <span className={typeBadgeCls}>{job.type}</span>
        <JobToggle job={job} />
      </div>

      {isRunning && currentRun ? (
        <div className={ALERT_CARD_CLS}>
          <div className="flex items-center gap-3 px-4 py-3">
            {/* violations-suppress: tailwind/no-raw-color-class amber icon for alert card running state */}
            <AlertTriangle size={16} className="text-amber-600 dark:text-amber-400 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm text-content">Job is currently running</p>
              <div className="flex items-center gap-3 mt-0.5 text-xs text-muted flex-wrap">
                <span className="flex items-center gap-1">
                  <Clock size={11} />
                  {formatElapsed(currentRun.startedAt, Date.now())} elapsed
                </span>
                <span>&middot; started {fmtTime(currentRun.startedAt)}</span>
                {currentRun.pid != null && <span>&middot; PID {currentRun.pid}</span>}
              </div>
              {progress != null && (
                <div className="mt-1.5">
                  <JobProgress progress={progress} />
                </div>
              )}
            </div>
            <RestartButton job={job} jobId={jobId} running={isRunning} onRestart={onRestart} />
            <ButtonAction label="Kill" variant="danger" onClick={handleKill} disabled={killing} loading={killing} />
          </div>
        </div>
      ) : (
        <div className="mb-4">
          <TriggerButton jobId={jobId} onTrigger={handleTrigger} />
        </div>
      )}

      <div className="flex gap-3 flex-wrap mb-4">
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
      {error && <p className="mt-2 text-danger text-sm">{error}</p>}
      {dialog}
    </div>
  );
}
