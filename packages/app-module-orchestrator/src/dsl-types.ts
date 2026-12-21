/*
 * The types of the data the module's views read, named by the `response:` key of their `$type: http` sources (app-core-cli
 * `check` compiles the props bound to `$sources.<name>...` against them). They describe the answers of the dashboard routes
 * of orch-core (`packages/orch-core/src/routes/jobs.ts`); the full job type lives in dsl-lib-orch, which does not export it, so
 * only the fields a view binds to a typed prop are spelled out and the rest stays open.
 */

/** One job as the daemon describes it; the views bind its `label` and hand the whole object to domain components. */
export interface JobSummary {
  id: string;
  label: string;
  type: 'cron' | 'startup' | 'once' | 'manual';
  enabled: boolean;
  [key: string]: unknown;
}

/** One run of a job; domain components read the other fields. */
export interface RunEntry {
  startedAt?: string;
  finishedAt?: string | null;
  [key: string]: unknown;
}

/** A job and its runs: `GET /api/jobs/:id`, and each item of `GET /api/jobs`. `progress` is null when no run is open. */
export interface JobWithHistory {
  job: JobSummary;
  runHistory: RunEntry[];
  progress?: Record<string, unknown> | null;
}

/** `GET /api/jobs`. */
export type JobList = JobWithHistory[];

/** `GET /api/schedule`: the next firings of each job, ISO timestamps. */
export type ScheduleList = Array<{ jobId: string; label: string; next: string[] }>;

/** `GET /api/audit`: newest entries, each with the event and its own fields. */
export type AuditList = Array<{ ts: string; event: string; [key: string]: unknown }>;

/** `GET /api/health`: the figures are null when the daemon does not answer (status `daemon-down`). */
export interface HealthFigures {
  status: 'ok' | 'busy' | 'degraded' | 'daemon-down';
  totalJobs: number | null;
  runningJobs: number | null;
  recentFailures: number | null;
  uptime: number | null;
  timestamp: string;
}
