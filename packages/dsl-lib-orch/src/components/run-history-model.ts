import { isRunActive, type RuntimeEntry } from '../types.js';

/** The average peak of the job's recent successful runs, as the daemon computes it; null while it has fewer than 3. */
export interface Baseline {
  cpuPct: number;
  ramMb: number;
}

/** The daemon kills a run that stays over this multiple of the baseline (scheduler.ts, hardThreshold). */
const HARD_BUDGET_FACTOR = 2;

export type BaselineState = { state: 'loading' } | { state: 'ready'; baseline: Baseline | null } | { state: 'failed'; message: string };

/** How a peak compares with the job's budget, and what to say about it. */
export interface PeakVerdict {
  over: boolean;
  tooltip: string | undefined;
}

/**
 * Holds one peak against the job's budget. No baseline means no verdict and a tooltip that says so: a
 * guessed budget would flag runs by a rule the daemon does not apply.
 */
export function judgePeak(label: string, shown: string, peak: number | null | undefined, baselineValue: number | null | undefined, format: (n: number) => string, baseline: BaselineState): PeakVerdict {
  if (peak == null) {
    return { over: false, tooltip: undefined };
  }
  if (baseline.state === 'loading') {
    return { over: false, tooltip: undefined };
  }
  if (baseline.state === 'failed') {
    return { over: false, tooltip: `The budget could not be loaded (${baseline.message}), so this peak is not compared with it. Reload the page to retry.` };
  }
  if (baseline.baseline === null || baselineValue == null) {
    return { over: false, tooltip: 'no budget yet (needs 3 measured runs)' };
  }
  const budget = baselineValue * HARD_BUDGET_FACTOR;
  const over = peak > budget;
  const how = `budget of ${format(budget)} (twice the ${format(baselineValue)} average peak of its recent successful runs)`;
  return {
    over,
    tooltip: over
      ? `Peak ${label} ${shown} is above this job's ${how}. A run that stays over it is killed.`
      : `Peak ${label} ${shown} is within this job's ${how}.`,
  };
}

/*
 * How long a FINISHED run took, which is a different question from how long a running one has been
 * going -- that is `formatElapsed` in relative-time.ts.
 *
 * Named apart on purpose. Both were called `formatDuration`, in four files, so the three that were
 * genuinely identical copies of the elapsed formatter and this one, which is not a copy of anything,
 * all read as the same helper. Sub-second precision matters here and nowhere else: a 40ms run and a
 * 900ms run are both "0s" to the other formatter.
 */
function formatFinishedDuration(entry: RuntimeEntry): string {
  // Liveness is finishedAt: a killed run has no exit code but did finish, and must
  // show its real duration rather than "running...".
  if (isRunActive(entry)) {
    return 'running...';
  }
  if (!entry.finishedAt) {
    return '-';
  }
  const ms = new Date(entry.finishedAt).getTime() - new Date(entry.startedAt).getTime();
  if (ms < 0) {
    return '-';
  }
  if (ms < 1000) {
    return `${ms}ms`;
  }
  const s = ms / 1000;
  if (s < 60) {
    return `${s.toFixed(1)}s`;
  }
  const m = Math.floor(s / 60);
  const rem = Math.round(s % 60);
  return `${m}m ${rem}s`;
}

/**
 * One run, flattened for DataTable.
 *
 * A type alias rather than an interface: DataTable is generic over `T extends Record<string,
 * unknown>`, and only an object type literal gets the implicit index signature that satisfies it.
 *
 * The text columns are pre-formatted strings because that is what they display -- a column sorting on
 * "1.4s" would sort lexically and lie. `entry` rides along so the badge columns can classify the run
 * from the real values rather than re-parse the strings.
 */
export type RunRow = {
  started: string;
  duration: string;
  peakCpu: string;
  peakRam: string;
  pid: string;
  entry: RuntimeEntry;
};

export function toRow(entry: RuntimeEntry): RunRow {
  const date = new Date(entry.startedAt);
  // violations-suppress: ts/no-locale-date no shared formatter in dsl-lib-orch; toLocaleString acceptable here because run timestamps are display-only and test assertions use DOM presence, not text content, so locale does not affect test correctness
  const started = isNaN(date.getTime()) ? entry.startedAt : date.toLocaleString();
  return {
    started,
    duration: formatFinishedDuration(entry),
    peakCpu: entry.peakCpuPct != null ? `${entry.peakCpuPct.toFixed(1)}%` : '-',
    peakRam: entry.peakRamMb != null ? `${entry.peakRamMb.toFixed(0)}MB` : '-',
    pid: entry.pid != null ? String(entry.pid) : '-',
    entry,
  };
}
