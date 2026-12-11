// How often the run list is refreshed. Matches the job-status poll below: a new run is exactly the
// event that changes both, so refreshing at different rates would let the two disagree on screen.
export const RUN_LIST_POLL_MS = 2000;

// `segments` and `droppedSegments` come from /api/logs/<id>/runs; an older server leaves them out.
export interface RunEntry { name: string; file: string; sizeBytes: number; segments?: number; droppedSegments?: number; }

/** " - 3 segments (+2 dropped)" for a rotated run, like `orch job <id> logs --list`; empty for a run in one file. */
export function segmentNote(run: RunEntry | undefined): string {
  const segments = run?.segments ?? 1;
  const dropped = run?.droppedSegments ?? 0;
  if (segments <= 1 && dropped === 0) {
    return '';
  }
  return ` - ${segments} ${segments === 1 ? 'segment' : 'segments'}${dropped > 0 ? ` (+${dropped} dropped)` : ''}`;
}

export function fmtRunName(name: string, index: number, total: number): string {
  const m = name.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})$/);
  if (m) {
    return `${m[1]} ${m[2]}:${m[3]}:${m[4]} #${total - index}`;
  }
  return name; // legacy daily format: already yyyy-mm-dd
}

/*
 * Whether the pane can still receive output, which is a different question from whether it is
 * scrolling itself. Three-valued, because "not known yet" must not be reported as either.
 *
 * A pinned run that is NOT the newest one is a finished file however busy the job is now, so
 * that answer needs no status at all. But pinning the newest run (its own id, not the blank
 * live-tail choice) is still the run the job may be writing to right now - forcing Ended there
 * reported a running job as dead the moment its run id landed in the URL. Only that case still
 * has to wait for the poll, same as the live tail.
 *
 * The chip used to read `autoScroll` alone, and so announced "Live" in green on a job that had
 * exited hours earlier and on a historical run the reader had pinned.
 */
export function logIsLiveOf(selectedRun: string, latestRunName: string, isJobRunning: boolean | null): boolean | null {
  return selectedRun !== '' && selectedRun !== latestRunName ? false : isJobRunning;
}

// The number of lines the pane shows for the query, by the pane's own rule (a case-insensitive RegExp of the escaped query: not
// toLowerCase().includes, which disagrees on text like a dotted capital I). LogPane counts matches (several per line), not lines,
// hence not its onMatchCountChange.
export function countMatchingLines(lines: string[], search: string): number | null {
  if (!search) {
    return null;
  }
  const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  return lines.filter(l => re.test(l)).length;
}

/** What the follow chip shows: one control that IS the state indicator. */
export interface FollowChip {
  /** A dsl-ui icon name; `undefined` carries no icon: every icon there would be a claim about a state not yet known. */
  icon: 'arrow-down' | 'pause' | 'circle-off' | undefined;
  color: 'green' | 'yellow' | undefined;
  title: string;
  label: string;
}

export function followChipOf(logIsLive: boolean | null, autoScroll: boolean, selectedRun: string): FollowChip {
  return {
    icon: logIsLive === true ? (autoScroll ? 'arrow-down' : 'pause') : logIsLive === false ? 'circle-off' : undefined,
    // No hue unless we know output is arriving: the default palette is the grey one, which is what "this log is not
    // moving" should look like beside a green one. `null` - the status not yet in - takes the same grey, because
    // green would be a guess.
    color: logIsLive === true ? (autoScroll ? 'green' : 'yellow') : undefined,
    title: logIsLive === true
      ? (autoScroll ? 'Following the log - click to pause' : 'Paused - click to follow the log')
      : logIsLive === false
      ? `Nothing is arriving${selectedRun ? ' on this run' : ' - the job is not running'}. Following is ${autoScroll ? 'on' : 'off'} for when it resumes.`
      : `Checking whether the job is running. Following is ${autoScroll ? 'on' : 'off'}.`,
    label: logIsLive === true ? (autoScroll ? 'Live' : 'Paused')
      : logIsLive === false ? 'Ended'
      // Names the follow setting only, which is the one thing that IS known before the status lands. "Live" here
      // would be the guess this whole branch exists to avoid.
      : (autoScroll ? 'Following' : 'Paused'),
  };
}
