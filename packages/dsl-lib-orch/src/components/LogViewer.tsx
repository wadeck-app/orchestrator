import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ChipButton, CompactSelect, Divider, HighlightMark, HorizontalStack, LogPane, SearchBar, Text, useConfirmNotifyDialog,
} from '@wadeck-app/dsl-ui';
// Aliased: `isJobRunning` is already this component's state value.
import { getErrorMessage, isJobRunning as jobHasOpenRun, type ProgressEstimate, type RuntimeEntry } from '../types.js';
import { JobProgress } from './JobProgress.js';
import { LogGlyph } from './forks/LogGlyph.js';
import { LogLink } from './forks/LogLink.js';
import { LOG_INK_CLS, LogShell } from './forks/LogShell.js';
import { useWidePane } from './log-pane-width.js';
import { getApiBase } from '../runtime-config.js';
import { postRestart, readErrorSentence } from '../trigger-job.js';
// The pane paints with its own palette: a colour sequence a job wrote (older run files still hold some) would show
// up as "[90m[2m(client)[22m[39m" around the text.
import { stripEscapeSequences } from '../strip-ansi.js';

// How often the run list is refreshed. Matches the job-status poll below: a new run is exactly the
// event that changes both, so refreshing at different rates would let the two disagree on screen.
const RUN_LIST_POLL_MS = 2000;

// Matches file:/// URLs, http(s) URLs, and Windows absolute paths with known extensions.
// The drive letter must not be the end of a word (the tail of "ERROR" is not a drive): nothing alphanumeric before it.
const URL_RE = /(file:\/\/\/[^\s\r\n]+|https?:\/\/[^\s\r\n]+|(?<![A-Za-z0-9])[A-Za-z]:[\\\/][^\s\r\n]+\.(?:html?|json|csv|txt|log))/gi;

function toFileUrl(raw: string): string {
  if (/^http/i.test(raw)) {
    return raw;
  }
  // The scheme is case-insensitive (the regex above is): normalise it so the server sees one spelling.
  if (/^file:\/\/\//i.test(raw)) {
    return 'file:///' + raw.slice('file:///'.length);
  }
  // Convert Windows path: C:\foo\bar.html -> file:///C:/foo/bar.html
  return 'file:///' + raw.replace(/\\/g, '/');
}

function isLocalFile(raw: string): boolean {
  return /^file:\/\/\//i.test(raw) || /^[A-Za-z]:[\\\/]/.test(raw);
}

// Chrome blocks file:// navigation from http:// pages.
// Route local file opens through the dashboard server's /api/open endpoint instead.
function openHref(raw: string, apiBase: string): string {
  if (!isLocalFile(raw)) {
    return raw;
  } // http(s) URLs open directly
  const fileUrl = toFileUrl(raw);
  return `${apiBase}/api/open?path=${encodeURIComponent(fileUrl)}`;
}

/**
 * The text of one line for LogPane's `renderLineText`: links, with the highlight LogPane computed (`ranges`) drawn on top, also
 * inside a link. The active match is drawn in an element carrying `data-active="true"` (what the pane scrolls to); a match that
 * crosses the edge of a link is drawn in two pieces, only the first carries `aria-current`.
 *
 * Why not dsl-ui's `linkifyLine`: it links http(s) only, strips trailing punctuation off the address and rewrites the href through
 * the URL parser, and it has no file:/// or Windows path. This keeps what the page always linked, and routes local files through /api/open.
 */
export function renderLogLine(
  text: string,
  ranges: ReadonlyArray<readonly [number, number]>,
  activeRange: readonly [number, number] | null | undefined,
  apiBase: string,
): React.ReactNode {
  let key = 0;
  let currentGiven = false;
  // The part [from, to) of the text, with the marks that fall in it.
  const piece = (from: number, to: number): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    let at = from;
    for (const range of ranges) {
      const start = Math.max(range[0], from);
      const end = Math.min(range[1], to);
      if (start >= end || start < at) {
        continue;
      }
      if (start > at) {
        parts.push(text.slice(at, start));
      }
      const active = activeRange !== null && activeRange !== undefined && range[0] === activeRange[0] && range[1] === activeRange[1];
      const current = active && !currentGiven;
      if (current) {
        currentGiven = true;
      }
      parts.push(
        <HighlightMark key={key++} active={active} current={current}>{text.slice(start, end)}</HighlightMark>,
      );
      at = end;
    }
    if (at < to) {
      parts.push(text.slice(at, to));
    }
    return parts;
  };

  const nodes: React.ReactNode[] = [];
  let at = 0;
  // matchAll works on its own copy of the (global) regex: no lastIndex shared between lines.
  for (const m of text.matchAll(URL_RE)) {
    nodes.push(...piece(at, m.index));
    nodes.push(
      <LogLink key={key++} href={openHref(m[0], apiBase)} target={isLocalFile(m[0]) ? '_self' : '_blank'}>
        {piece(m.index, m.index + m[0].length)}
      </LogLink>,
    );
    at = m.index + m[0].length;
  }
  nodes.push(...piece(at, text.length));
  return nodes;
}

// `segments` and `droppedSegments` come from /api/logs/<id>/runs; an older server leaves them out.
interface RunEntry { name: string; file: string; sizeBytes: number; segments?: number; droppedSegments?: number; }

/** " - 3 segments (+2 dropped)" for a rotated run, like `orch job <id> logs --list`; empty for a run in one file. */
function segmentNote(run: RunEntry | undefined): string {
  const segments = run?.segments ?? 1;
  const dropped = run?.droppedSegments ?? 0;
  if (segments <= 1 && dropped === 0) {
    return '';
  }
  return ` - ${segments} ${segments === 1 ? 'segment' : 'segments'}${dropped > 0 ? ` (+${dropped} dropped)` : ''}`;
}

function fmtRunName(name: string, index: number, total: number): string {
  const m = name.match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})$/);
  if (m) {
    return `${m[1]} ${m[2]}:${m[3]}:${m[4]} #${total - index}`;
  }
  return name; // legacy daily format: already yyyy-mm-dd
}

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
  const [lines, setLines] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [search, setSearch] = useState('');
  const [runs, setRuns] = useState<RunEntry[]>([]);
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
  // What the selector shows while nothing is pinned: the newest run is what the live tail is on.
  const [latestRunName, setLatestRunName] = useState<string>('');
  /*
   * `null` until the first status response: "not known yet" is not the same answer as "not running".
   *
   * Conflating them made the chip below claim "Ended" for the moment before the first poll returned,
   * on a job that was in fact running - the same false signal it exists to avoid, pointing the other
   * way. Anything reading this has to decide what to do with `null` rather than get `false` by default.
   */
  const [isJobRunning, setIsJobRunning] = useState<boolean | null>(null);
  // Single source of truth for following the tail, and it is the one LogPane follows: it is handed over as `follow`, and the
  // pane reports the reader scrolling away from / back to the bottom through `onFollowChange`, which lands here. It used to be
  // three variables (this flag, a `paused` state derived from the scroll position, a `userScrolledUp` ref that vetoed the flag),
  // which is how the button claimed auto-scroll was on while the pane was paused ("I have to click twice").
  const [autoScroll, setAutoScroll] = useState(true);
  const [killing, setKilling] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const { confirm, notify, dialog } = useConfirmNotifyDialog();
  const [widePane, toggleWidePane] = useWidePane();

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
   * The chip below used to read `autoScroll` alone, and so announced "Live" in green on a job that had
   * exited hours earlier and on a historical run the reader had pinned.
   */
  const logIsLive: boolean | null =
    selectedRun !== '' && selectedRun !== latestRunName ? false : isJobRunning;

  const handleSelectRun = (name: string): void => {
    setSelectedRun(name);
    setSearchParams(name ? { run: name } : {}, { replace: true });
  };

  // Fetch available run list. Re-fetched while the page is open so a run that starts now appears in
  // the selector instead of needing a reload.
  useEffect(() => {
    const load = (): void => {
      fetch(`${apiBase}/api/logs/${jobId}/runs`)
        .then(r => r.ok ? r.json() as Promise<RunEntry[]> : [])
        .then(data => {
          setRuns(data);
          // Newest first, per the endpoint. Display only - it does not pin.
          setLatestRunName(data[0]?.name ?? '');
        })
        .catch(() => {});
    };
    load();
    const interval = setInterval(load, RUN_LIST_POLL_MS);
    return () => { clearInterval(interval); };
  }, [jobId, apiBase]);

  // Check if job is currently running
  useEffect(() => {
    const checkJobStatus = (): void => {
      fetch(`${apiBase}/api/jobs/${jobId}`)
        .then(r => r.ok ? r.json() as Promise<{ job: unknown; runHistory: RuntimeEntry[] }> : null)
        .then(data => {
          if (data?.runHistory) {
            setIsJobRunning(jobHasOpenRun(data.runHistory));
          }
        })
        .catch(() => {});
    };

    checkJobStatus();
    const interval = setInterval(checkJobStatus, 2000);
    return () => { clearInterval(interval); };
  }, [jobId, apiBase]);

  useEffect(() => {
    setLines([]);
    setConnected(false);
    // A new run starts at the tail again.
    setAutoScroll(true);

    const url = selectedRun
      ? `${apiBase}/api/logs/${jobId}/stream?run=${encodeURIComponent(selectedRun)}`
      : `${apiBase}/api/logs/${jobId}/stream`;
    const es = new EventSource(url);
    es.onopen = () => { setConnected(true); };
    es.onmessage = (ev) => {
      setConnected(true);
      if (ev.data) {
        setLines((prev) => [...prev, stripEscapeSequences(ev.data as string)]);
      }
    };
    // The server sends this when the live tail switches to a new run file. Clear the pane so the
    // previous run's output is not concatenated with the new run's output.
    es.addEventListener('run-changed', () => {
      setLines([]);
      setAutoScroll(true);
    });
    es.onerror = () => { setConnected(false); };
    return () => { es.close(); };
  }, [jobId, apiBase, selectedRun]);

  // Asks, then kills. The gate used to be a bare confirm(), which blocks the page and cannot be
  // styled -- inside a terminal pane it also arrives in the browser's chrome, nothing like what the
  // reader is looking at. See useConfirmNotifyDialog (dsl-ui).
  const handleKillJob = (): void => {
    void confirm({
      title: `Kill running job "${jobId}"?`,
      message: 'The process and its children stop immediately. The run is recorded as cancelled.',
      confirmLabel: 'Kill',
    }).then((yes) => {
      if (yes) { void killNow(); }
    });
  };

  const killNow = async (): Promise<void> => {
    setKilling(true);
    try {
      const res = await fetch(`${apiBase}/api/jobs/${jobId}/kill`, { method: 'POST' });
      if (!res.ok) {
        // The app's own dialog, for the same reason as the confirmation above. See useConfirmNotifyDialog (dsl-ui).
        void notify({ title: 'Could not kill the process', message: await readErrorSentence(res, `Failed to kill job (HTTP ${res.status})`) });
        return;
      }
      // Hide the button right away; the status poll re-shows it if a new run starts.
      setIsJobRunning(false);
    } catch (err) {
      void notify({ title: 'Could not kill the process', message: getErrorMessage(err) });
    } finally {
      setKilling(false);
    }
  };

  // Ends the running instance and starts the job again, the same daemon call as the job page's Restart. Asks first,
  // like Kill: the run in progress is lost.
  const handleRestartJob = (): void => {
    void confirm({
      title: 'Restart this job?',
      message: `Restart "${jobId}"? The running instance is ended, then started again.`,
      confirmLabel: 'Yes, restart',
      confirmVariant: 'primary',
    }).then((yes) => {
      if (yes) { void restartNow(); }
    });
  };

  const restartNow = async (): Promise<void> => {
    setRestarting(true);
    try {
      const result = await postRestart(jobId, apiBase);
      if (result.started) {
        void notify({ title: 'Restarted', message: `"${jobId}" was restarted (new pid ${result.pid ?? 'unknown'}).` });
      } else {
        void notify({
          title: 'Not restarted',
          message: `${result.wasRunning ? 'The running instance was ended but the job was not started again. ' : ''}${result.reason ?? 'The daemon gave no reason.'}`,
        });
      }
    } catch (err) {
      void notify({ title: 'Restart failed', message: getErrorMessage(err) });
    } finally {
      setRestarting(false);
    }
  };

  // LogPane jumps to the tail by itself when follow turns on (resuming included): no scrolling to do here. It is told to follow
  // through the one flag, so the chip and the pane cannot read different variables.
  const handleAutoScrollToggle = (): void => {
    setAutoScroll(!autoScroll);
  };

  // The number of lines the pane shows for the query, by the pane's own rule (a case-insensitive RegExp of the escaped query: not
  // toLowerCase().includes, which disagrees on text like a dotted capital I). LogPane counts matches (several per line), not lines,
  // hence not its onMatchCountChange. Memoised: a render that changes neither the lines nor the query does not scan them again.
  const matchCount = useMemo(() => {
    if (!search) {
      return null;
    }
    const re = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    return lines.filter(l => re.test(l)).length;
  }, [lines, search]);

  /*
   * Typing a search must not change following. LogPane goes to the first match when the query changes and reports follow off, as it
   * does for Enter in its own search box; here the reader never asked to stop following, and the page never did that. For the commit
   * that applies a new query that report is ignored (our flag is left as the reader set it), and the pane is then told to follow
   * again for one render: its own "last reported" state says "off" after that report, and a later scroll away from the bottom would
   * not be reported (it reports transitions only) and so would not pause the chip.
   */
  const searchJustChanged = useRef(false);
  const [resyncPane, setResyncPane] = useState(false);
  const handleSearch = (value: string): void => {
    if (value !== search) {
      searchJustChanged.current = true;
    }
    setSearch(value);
  };
  // Runs after LogPane's own effects of the same commit (children first), which is where it reports: the window is that commit.
  useEffect(() => {
    searchJustChanged.current = false;
  }, [search]);
  useEffect(() => {
    if (resyncPane) {
      setResyncPane(false);
    }
  }, [resyncPane]);
  const handlePaneFollowChange = (follow: boolean): void => {
    if (!follow && searchJustChanged.current) {
      setResyncPane(true);
      return;
    }
    setAutoScroll(follow);
  };

  const renderLineText = useCallback(
    (text: string, ranges: ReadonlyArray<readonly [number, number]>, activeRange?: readonly [number, number] | null) =>
      renderLogLine(text, ranges, activeRange, apiBase),
    [apiBase],
  );

  // The glyph names what the chip says: following (arrow), paused, nothing arriving. `null` carries no icon: every glyph there
  // would be a claim about a state not yet known.
  const followGlyph = logIsLive === true
    ? <LogGlyph name={autoScroll ? 'arrow-down' : 'pause'} />
    : logIsLive === false ? <LogGlyph name="circle-off" /> : undefined;

  return (
    <LogShell
      fill={fill}
      wide={widePane}
      header={
        // The count takes the free room (it shrinks first), which pushes the controls to the right edge.
        <HorizontalStack gap="gap-2" itemSizes={[undefined, 'flex', undefined]}>
          {/* One child whatever the run list holds: itemSizes is positional, and an absent child would shift every size. */}
          <>
            {runs.length > 0 && (
              /*
               * The placeholder IS the way back to the tail: it carries '', which is what keeps the stream unpinned, while showing
               * the run the tail is on so it never reads as a blank choice. Pinning with no way back is a trap - the reader leaves
               * the tail and cannot return without editing the URL.
               *
               * It says "Live" only while the job is running. The tail is the newest run either way, but "Live" names output that
               * is arriving, and on a job that stopped (or whose status has not come back yet) that is untrue - the same false
               * signal the status chip was fixed for.
               *
               * The tail option names the newest run, so the list holds the older ones only: listing the newest again showed the
               * same run twice, once to follow and once to pin, with nothing to tell the two apart. A pin on the newest run (a link
               * carrying ?run=) has no option of its own and shows the tail option, which is it.
               */
              <CompactSelect
                value={selectedRun === latestRunName ? '' : selectedRun}
                onChange={handleSelectRun}
                ariaLabel="Which run to show"
                placeholder={`${isJobRunning === true ? 'Live' : 'Latest'}${latestRunName ? ` - ${fmtRunName(latestRunName, 0, runs.length)}${segmentNote(runs[0])}` : ''}`}
                options={runs.flatMap((r, i) => (r.name === latestRunName ? [] : [{ value: r.name, label: `${fmtRunName(r.name, i, runs.length)}${segmentNote(r)}` }]))}
              />
            )}
          </>
          <Text
            tone="muted"
            size="xs"
            text={connected
              ? matchCount !== null ? `${matchCount} / ${lines.length} lines` : `${lines.length} lines`
              : 'Connecting...'}
          />
          {/* The room left in the toolbar goes to the estimate: its text is cut with an ellipsis there instead of running off the edge. */}
          <HorizontalStack gap="gap-3" itemSizes={[undefined, undefined, undefined, 'flex']}>
            {/* The destructive action and the status/view controls, all ChipButton: one component means one geometry. */}
            <HorizontalStack gap="gap-1.5">
              {isJobRunning && (
                <ChipButton
                  active={false}
                  shape="square"
                  icon="rotate-ccw"
                  onClick={handleRestartJob}
                  disabled={restarting}
                  disabledReason="Restarting..."
                  title={`Restart job "${jobId}"`}
                >
                  {restarting ? 'Restarting...' : 'Restart'}
                </ChipButton>
              )}
              {isJobRunning && (
                <ChipButton
                  active
                  color="red"
                  aria-pressed={false}
                  shape="square"
                  icon="x"
                  onClick={handleKillJob}
                  disabled={killing}
                  disabledReason="Killing..."
                  title={`Kill running job "${jobId}"`}
                >
                  {killing ? 'Killing...' : 'Kill'}
                </ChipButton>
              )}
              {/* One control, and it IS the state indicator: green "Live" while output is arriving and the pane is following it,
                  amber "Paused" when the reader has stopped following, grey "Ended" when there is nothing arriving at all. A
                  separate badge beside a button saying "Auto" is how the two once came to disagree: they read different variables.

                  "Live" names what the reader sees (the log as it arrives), so it must not be shown for a log that is not
                  arriving: it read "Live" in green on a job that had exited hours earlier. A state indicator that names something
                  untrue is worse than no indicator. */}
              <ChipButton
                // Always `active`, because every state is a filled chip - a chip's inactive palette is the muted grey one, so
                // `active={autoScroll}` would drop the amber and leave Paused looking switched off rather than paused.
                active
                // No hue unless we know output is arriving: the default palette is the grey one, which is what "this log is not
                // moving" should look like beside a green one. `null` - the status not yet in - takes the same grey, because
                // green would be a guess.
                color={logIsLive === true ? (autoScroll ? 'green' : 'yellow') : undefined}
                // The real toggle state, overriding the one ChipButton derives from `active`: without it the control would report
                // itself as permanently pressed.
                aria-pressed={autoScroll}
                shape="square"
                icon={followGlyph}
                onClick={handleAutoScrollToggle}
                title={logIsLive === true
                  ? (autoScroll ? 'Following the log - click to pause' : 'Paused - click to follow the log')
                  : logIsLive === false
                  ? `Nothing is arriving${selectedRun ? ' on this run' : ' - the job is not running'}. Following is ${autoScroll ? 'on' : 'off'} for when it resumes.`
                  : `Checking whether the job is running. Following is ${autoScroll ? 'on' : 'off'}.`}
              >
                {logIsLive === true ? (autoScroll ? 'Live' : 'Paused')
                  : logIsLive === false ? 'Ended'
                  // Names the follow setting only, which is the one thing that IS known before the status lands. "Live" here
                  // would be the guess this whole branch exists to avoid.
                  : (autoScroll ? 'Following' : 'Paused')}
              </ChipButton>
              {/* Width, remembered per reader. A log line is long, and the reading column that suits the rest of the dashboard
                  is the one place it works against you - but it stays a preference, which is why the choice is stored. The icon
                  and label name what a click does. `active` tracks the mode: full width is plainly on or off. */}
              <ChipButton
                active={widePane}
                color="blue"
                aria-pressed={widePane}
                shape="square"
                icon={<LogGlyph name={widePane ? 'minimize' : 'maximize'} />}
                onClick={toggleWidePane}
                title={widePane ? 'Full width - click for the fixed reading width' : 'Fixed width - click to use the full page'}
              >
                {widePane ? 'Narrow' : 'Wide'}
              </ChipButton>
            </HorizontalStack>
            <Divider orientation="vertical" />
            {/* The same SearchBar the job list uses: its own search icon, clear button and role=search. debounceMs 0 keeps
                filtering per keystroke, which a log tail needs. */}
            <SearchBar value={search} onChange={handleSearch} placeholder="Search..." debounceMs={0} size="sm" />
            {/* Nothing is drawn without an estimate, so a page that passes none keeps its toolbar as it was. */}
            <JobProgress progress={progress} />
          </HorizontalStack>
        </HorizontalStack>
      }
    >
      <LogPane
        lines={lines}
        ariaLabel={`Log of job ${jobId}`}
        variant="bare"
        textClassName={LOG_INK_CLS}
        // Under the toolbar, in a frame that takes what is left. Without `fill` the pane keeps its own 75vh cap and shrinks with the frame.
        fillHeight={fill ? 'parent' : false}
        // Our chip is the follow control and the only one: it drives the pane, the pane reports the reader's scrolling back to it.
        showFollowToggle={false}
        follow={autoScroll && !resyncPane}
        onFollowChange={handlePaneFollowChange}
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
