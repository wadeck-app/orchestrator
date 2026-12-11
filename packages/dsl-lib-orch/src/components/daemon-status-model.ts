/** The daemon status is re-read this often. */
export const DAEMON_STATUS_REFRESH_MS = 30_000;

/** How many jobs with a timer problem the compact line names before "+N more". */
export const COMPACT_NAMED_PROBLEMS = 2;

/**
 * What GET /api/daemon answers (the daemon's get-daemon-info). Duplicated here on purpose, like the other
 * domain types of this package: dsl-lib-orch has no dependency on orchestrator-cli.
 */
export interface DaemonInfo {
  version: string;
  pid: number;
  port: number;
  startedAt: string;
  uptimeSeconds: number;
  config: {
    supervisedJobs: boolean;
    lateActionWindowMinutes: number;
    autoUpdate: boolean;
    appCore: boolean;
    catchUpInitialDelaySeconds: number;
    catchUpStaggerSeconds: number;
  };
  supervisor: { requested: boolean; active: boolean; note?: string };
  runs: { running: number; supervised: number; followedAgain: number };
  scheduler: { armed: number; desired: number; problems: Array<{ jobId: string; problem: string }> };
}

export type DaemonLoad =
  | { state: 'loading' }
  | { state: 'ready'; info: DaemonInfo; refreshError?: string }
  | { state: 'error'; message: string };

/** The server answered, with a refusal worded for the reader (as opposed to not answering at all). */
export class DaemonStatusRefusal extends Error {}

/** Every timer the daemon should arm is armed and none reported a problem. */
export function timersOk(info: DaemonInfo): boolean {
  const { armed, desired, problems } = info.scheduler;
  return problems.length === 0 && armed === desired;
}

/** What failed and what to try, from the HTTP answer. */
export async function failureMessage(res: Response): Promise<string> {
  if (res.status === 503) {
    return 'The orchestrator daemon is not running, so its status cannot be read. Start it with "orch start", then reload this page.';
  }
  let detail = '';
  try {
    detail = ((await res.json()) as { error?: string }).error ?? '';
  } catch {
    // Not JSON: the status line alone will do.
  }
  return `The server answered HTTP ${res.status}${detail ? ` (${detail})` : ''} when asked for the daemon status. Check "orch logs" for the daemon's side, then reload.`;
}
