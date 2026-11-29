import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { X, RotateCw, ArrowDown, Pause, CircleOff, ChevronsLeftRight, ChevronsRightLeft, Maximize2, Minimize2 } from 'lucide-react';
import { ChipButton, CompactSelect, SearchBar, ThemeScope, useConfirmNotifyDialog } from '@wadeck-app/dsl-ui';
// Aliased: `isJobRunning` is already this component's state value.
import { getErrorMessage, isJobRunning as jobHasOpenRun, type ProgressEstimate, type RuntimeEntry } from '../types.js';
import { JobProgress } from './JobProgress.js';
import { LOG_FILL_HEIGHT_CLASS } from './log-fill-height.js';
import { useWidePane, widthClass } from './log-pane-width.js';
import { getApiBase } from '../runtime-config.js';
import { postRestart, readErrorSentence } from '../trigger-job.js';
// The pane paints with its own palette: a colour sequence a job wrote (older run files still hold some) would show
// up as "[90m[2m(client)[22m[39m" around the text.
import { stripEscapeSequences } from '../strip-ansi.js';

// violations-suppress-start: tailwind/no-raw-color-class,tailwind/no-inline-classname,react/no-raw-button terminal/console pane must stay dark regardless of app theme; semantic surface tokens would invert on light mode; Button component doesn't support icon+label in compact terminal header style
// @formatter:off
// How far from the bottom still counts as "at the tail". Sub-pixel scroll heights and the browser
// clamping scrollTop mean an exact comparison flickers between following and paused.
const BOTTOM_SLACK_PX = 20;
// How often the run list is refreshed. Matches the job-status poll below: a new run is exactly the
// event that changes both, so refreshing at different rates would let the two disagree on screen.
const RUN_LIST_POLL_MS = 2000;
/*
 * The terminal palette, handed to dsl-ui's ThemeScope.
 *
 * This used to be a string of Tailwind arbitrary properties plus a separate `[color-scheme:dark]`,
 * maintained here. ThemeScope generalises exactly that: it carries the palette AND the UA
 * colour-scheme together, so the two cannot drift - and it is the same component any other app
 * uses for a console, a code viewer or a print preview.
 *
 * Declared at module scope, not inline in the render, because changing a custom property
 * invalidates computed style for the whole subtree. A frozen object can never do that.
 */
const TERMINAL_TOKENS: Record<string, string> = {
  '--color-surface': '#374151',
  '--color-bg': '#111827',
  '--color-content': '#e5e7eb',
  '--color-muted': '#9ca3af',
  '--color-muted-bg': '#4b5563',
  '--color-border': '#4b5563',
  '--color-bg-secondary': '#4b5563',
  '--color-primary': '#60a5fa',
  '--color-primary-solid': '#2563eb',
  '--color-primary-solid-hover': '#1d4ed8',
};
// @formatter:on
// min-h-0 lets the pane shrink inside a flex parent; without it a flex child is min-height:auto,
// never overflows, and follow-tail silently does nothing.
const CONTAINER_BASE_CLS = 'flex flex-col min-h-0';
// Fallback for hosts that give the widget no height: h-full would resolve to
// auto, so the pane would never overflow and follow-tail would silently do
// nothing. 75vh keeps it scrollable without the host's help.
const CONTAINER_CAPPED_CLS = `${CONTAINER_BASE_CLS} h-full max-h-[75vh]`;
// Claims the viewport minus the log page's chrome, term by term - see log-fill-height.ts. It was
// a single hand-written 6.75rem, which covered the chrome above the pane and forgot the container's
// padding below it, so the page grew a scrollbar of its own.
// DSL sections stack in a plain space-y container rather than a flex column, so flex-1 would
// collapse to nothing here and the viewport has to be measured against instead.
const CONTAINER_FILL_CLS = `${CONTAINER_BASE_CLS} ${LOG_FILL_HEIGHT_CLASS}`;
// Semantic tokens, resolved to the terminal palette by TERMINAL_TOKENS above. These were
// bg-gray-800/700/900 literals, which is what locked every design-system component out.
const LOG_HEADER_CLS     = 'flex items-center gap-2 px-3 py-1.5 bg-surface text-muted text-xs rounded-t';
const LOG_BODY_CLS       = 'flex-1 overflow-auto bg-bg text-green-400 font-mono text-sm p-4 rounded-b';
// The console green stays literal: it is the terminal's own ink, not a themed surface.
// @formatter:on
// violations-suppress-end: tailwind/no-raw-color-class,tailwind/no-inline-classname

// Matches file:/// URLs, http(s) URLs, and Windows absolute paths with known extensions.
const URL_RE = /(file:\/\/\/[^\s\r\n]+|https?:\/\/[^\s\r\n]+|[A-Za-z]:[\\\/][^\s\r\n]+\.(?:html?|json|csv|txt|log))/gi;

function toFileUrl(raw: string): string {
  if (raw.startsWith('file:///') || raw.startsWith('http')) {
    return raw;
  }
  // Convert Windows path: C:\foo\bar.html -> file:///C:/foo/bar.html
  return 'file:///' + raw.replace(/\\/g, '/');
}

function isLocalFile(raw: string): boolean {
  return raw.startsWith('file:///') || /^[A-Za-z]:[\\\/]/.test(raw);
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

function linkify(line: string, highlight: string | undefined, apiBase: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  URL_RE.lastIndex = 0;

  const pushText = (text: string): void => {
    if (!highlight || !text) {
      parts.push(text);
      return;
    }
    const re = new RegExp(`(${highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const sub = text.split(re);
    sub.forEach((s, i) => {
      if (re.test(s)) {
        // violations-suppress: tailwind/no-raw-color-class search highlight uses yellow which has no semantic token
        parts.push(<mark key={`h${i}`} className="bg-yellow-400 text-gray-900 rounded-sm">{s}</mark>);
      } else {
        parts.push(s);
      }
    });
  };

  while ((m = URL_RE.exec(line)) !== null) {
    if (m.index > last) {
      pushText(line.slice(last, m.index));
    }
    const href = openHref(m[0], apiBase);
    parts.push(
      // violations-suppress: tailwind/no-raw-color-class link inside dark terminal - no semantic token for terminal-link color
      <a key={m.index} href={href} target={isLocalFile(m[0]) ? '_self' : '_blank'} rel="noopener noreferrer"
        className="underline opacity-80 hover:opacity-100">{m[0]}</a>
    );
    last = m.index + m[0].length;
  }
  if (last < line.length) {
    pushText(line.slice(last));
  }
  return parts.length > 0 ? parts : line;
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
  // Single source of truth for following the tail. It used to be three: this flag, a `paused`
  // state derived from the scroll position, and a `userScrolledUp` ref that silently vetoed the
  // flag. Scrolling up set the veto and the label without touching the flag, so the button still
  // claimed auto-scroll was on; the first click then merely turned the flag off and a second was
  // needed to actually resume. That is the "I have to click twice" -- the button and the behaviour
  // were reading different variables.
  const [autoScroll, setAutoScroll] = useState(true);
  const [killing, setKilling] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const { confirm, notify, dialog } = useConfirmNotifyDialog();
  const [widePane, toggleWidePane] = useWidePane();
  const containerRef = useRef<HTMLPreElement>(null);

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

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !autoScroll) {
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [lines, autoScroll]);

  const handleScroll = (): void => {
    const el = containerRef.current;
    if (!el) {
      return;
    }
    // Scrolling away from the tail IS switching following off, and scrolling back to it switches
    // following on. Expressing it as the one flag is what keeps the button honest: it can no
    // longer show a state that the scroll handler has quietly overridden.
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLACK_PX;
    setAutoScroll(atBottom);
  };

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

  const handleAutoScrollToggle = (): void => {
    // The next value is computed once and used for both the state and the scroll. Branching on
    // `autoScroll` after calling the setter read the value from before the click, so resuming
    // skipped the jump to the tail and only the second click ever scrolled.
    const next = !autoScroll;
    setAutoScroll(next);
    if (next) {
      const el = containerRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }
  };

  const filtered = search
    ? lines.filter(l => l.toLowerCase().includes(search.toLowerCase()))
    : lines;
  const matchCount = search ? filtered.length : null;

  return (
    // theme="dark" for the UA chrome - the scrollbar and the run select are browser-painted, and in
    // a light app they would come out white over a near-black pane. surface="none" because the
    // palette below supplies the background itself.
    <ThemeScope
      theme="dark"
      surface="none"
      tokens={TERMINAL_TOKENS}
      // The width preference lands on the pane's own container, so the page shell does not have to
      // know about it - job-logs.yaml asks PageContent for `full` and delegates the decision here.
      className={`${fill ? CONTAINER_FILL_CLS : CONTAINER_CAPPED_CLS} ${widthClass(widePane)}`}
    >
      {/* violations-suppress-start: tailwind/no-raw-color-class terminal palette - intentional dark theme separate from app theme tokens */}
      <div className={LOG_HEADER_CLS}>
        {runs.length > 0 && (
          /*
           * dsl-ui's CompactSelect, not a raw select. The suppression this replaces claimed the
           * terminal palette was incompatible with the design system, which was not so: the classes
           * here were semantic tokens all along and the pane is already inside a ThemeScope, so tokens
           * resolve against the terminal theme. What was genuinely missing was a compact label-less
           * select - PageSizeSelect is locked to pagination and FieldSelect renders a visible label.
           *
           * The placeholder IS the way back to the tail: it carries '', which is what keeps the
           * stream unpinned, while showing the run the tail is on so it never reads as a blank choice.
           * Pinning with no way back is a trap - the reader leaves the tail and cannot return without
           * editing the URL.
           *
           * It says "Live" only while the job is running. The tail is the newest run either way, but
           * "Live" names output that is arriving, and on a job that stopped (or whose status has not
           * come back yet) that is untrue - the same false signal the status chip was fixed for.
           */
          <span className="mr-2">
            {/* The tail option names the newest run, so the list holds the older ones only: listing the newest again
                showed the same run twice, once to follow and once to pin, with nothing to tell the two apart. A pin on
                the newest run (a link carrying ?run=) has no option of its own and shows the tail option, which is it. */}
            <CompactSelect
              value={selectedRun === latestRunName ? '' : selectedRun}
              onChange={handleSelectRun}
              ariaLabel="Which run to show"
              placeholder={`${isJobRunning === true ? 'Live' : 'Latest'}${latestRunName ? ` - ${fmtRunName(latestRunName, 0, runs.length)}${segmentNote(runs[0])}` : ''}`}
              options={runs.flatMap((r, i) => (r.name === latestRunName ? [] : [{ value: r.name, label: `${fmtRunName(r.name, i, runs.length)}${segmentNote(r)}` }]))}
            />
          </span>
        )}
        <span className="flex-1">
          {connected
            ? matchCount !== null ? `${matchCount} / ${lines.length} lines` : `${lines.length} lines`
            : 'Connecting...'}
        </span>
        <div className="flex min-w-0 items-center gap-3">
          {/* Button group for the destructive action and the status/view controls. All three are
              ChipButton, not a mix of ChipButton and ButtonAction: ButtonAction owns its own
              padding and height by design (dsl-ui's `size` is a fixed geometry, never a custom
              one), so sitting it next to a chip put a 2px-taller, differently-bordered button in
              the same row as the others. One component means one geometry, which is the point of
              going through the design system rather than hand-tuning each control to match. */}
          <div className="flex items-center gap-1.5">
            {isJobRunning && (
              <ChipButton
                active={false}
                aria-pressed={false}
                shape="square"
                onClick={() => { if (!restarting) { handleRestartJob(); } }}
                title={restarting ? 'Restarting...' : `Restart job "${jobId}"`}
                className={restarting ? 'gap-1 opacity-50 cursor-not-allowed' : 'gap-1'}
              >
                <RotateCw size={12} />
                {restarting ? 'Restarting...' : 'Restart'}
              </ChipButton>
            )}
            {isJobRunning && (
              <ChipButton
                active
                color="red"
                aria-pressed={false}
                shape="square"
                onClick={() => { if (!killing) { handleKillJob(); } }}
                title={killing ? 'Killing...' : `Kill running job "${jobId}"`}
                className={killing ? 'gap-1 opacity-50 cursor-not-allowed' : 'gap-1'}
              >
                <X size={12} />
                {killing ? 'Killing...' : 'Kill'}
              </ChipButton>
            )}
            {/* One control, and it IS the state indicator: green "Live" while output is arriving and the
                pane is following it, amber "Paused" when the reader has stopped following, grey "Ended"
                when there is nothing arriving at all. There used to be a separate amber badge beside it
                saying Paused while the button still read "Auto", which is how the two came to disagree -
                the badge and the button were reading different variables. Saying it once means they
                cannot.

                "Live" rather than "Auto" because it names what the reader sees - the pane is showing the
                log as it arrives - where "Auto" named the mechanism. Which is exactly why it must not be
                shown for a log that is not arriving: it read "Live" in green on a job that had exited
                hours earlier, and on a historical run the reader had pinned. A state indicator that
                names something untrue is worse than no indicator.

                The colour comes from ChipButton's own palettes, which resolve hue tokens, so it is
                correct inside the terminal's ThemeScope rather than a hard-coded yellow.

                ChipButton carries aria-pressed itself, which keeps the state readable rather than only
                visible, and is the only thing a test can hold it to. */}
            <ChipButton
              // Always `active`, because every state is a filled chip - a chip's inactive palette is
              // the muted grey one, so `active={autoScroll}` would drop the amber and leave Paused
              // looking switched off rather than paused. The colour carries the state.
              active
              // No hue unless we know output is arriving: the default palette is the grey one, which is
              // what "this log is not moving" should look like beside a green one that is. `null` - the
              // status not yet in - takes the same grey, because green would be a guess.
              color={logIsLive === true ? (autoScroll ? 'green' : 'yellow') : undefined}
              // The real toggle state, overriding the one ChipButton derives from `active`. Without this
              // the control would report itself as permanently pressed, which is the accessibility half
              // of the bug where the badge and the button disagreed.
              aria-pressed={autoScroll}
              shape="square"
              onClick={handleAutoScrollToggle}
              title={logIsLive === true
                ? (autoScroll ? 'Following the log - click to pause' : 'Paused - click to follow the log')
                : logIsLive === false
                ? `Nothing is arriving${selectedRun ? ' on this run' : ' - the job is not running'}. Following is ${autoScroll ? 'on' : 'off'} for when it resumes.`
                : `Checking whether the job is running. Following is ${autoScroll ? 'on' : 'off'}.`}
              // chipBaseClass carries no icon/label gap - every other chip in this row needs it too,
              // but this one is the only state with no icon at all (the `null` branch below), so it
              // cannot rely on an icon's own margin and has to ask for the gap itself.
              className="gap-1"
            >
              {logIsLive === true && autoScroll && <ArrowDown size={12} />}
              {logIsLive === true && !autoScroll && <Pause size={12} />}
              {/* CircleOff, not Square: an empty outline square at 12px reads as a broken image
                  icon, not as "stopped". CircleOff is lucide's actual off/disabled glyph. */}
              {logIsLive === false && <CircleOff size={12} />}
              {/* `null` carries no icon: every glyph here would be a claim about a state not yet known. */}
              {logIsLive === true ? (autoScroll ? 'Live' : 'Paused')
                : logIsLive === false ? 'Ended'
                // Names the follow setting only, which is the one thing that IS known before the status
                // lands. "Live" here would be the guess this whole branch exists to avoid.
                : (autoScroll ? 'Following' : 'Paused')}
            </ChipButton>
            {/* Width, remembered per reader. A log line is long, and the reading column that suits the
                rest of the dashboard is the one place it works against you - but it stays a preference,
                which is why the choice is stored rather than decided here.

                The icon names the current state: maximize icon when narrow (shows what clicking will do),
                minimize icon when wide (shows what clicking will do).

                `active` tracks the mode here, unlike the Live/Paused chip beside it. There both states
                are meaningful and the colour carries which one, so it is always filled; full width is
                plainly on or off, and the muted inactive palette says "off" correctly. */}
            <ChipButton
              active={widePane}
              color="blue"
              aria-pressed={widePane}
              shape="square"
              onClick={toggleWidePane}
              title={widePane ? 'Full width - click for the fixed reading width' : 'Fixed width - click to use the full page'}
              className="gap-1"
            >
              {widePane ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              {widePane ? 'Narrow' : 'Wide'}
            </ChipButton>
          </div>
          {/* Subtle separator between button group and search */}
          <div className="h-5 w-px bg-border opacity-50" />
          {/* The same SearchBar the job list uses. It brings its own search icon, clear button
              and role=search, and the scoped tokens make it terminal-dark. debounceMs 0 keeps
              filtering per keystroke, which a log tail needs. */}
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search..."
            debounceMs={0}
            size="sm"
          />
          {/* Nothing is drawn without an estimate, so a page that passes none keeps its toolbar as it was. */}
          {/* The room left in the toolbar: the estimate's text is cut with an ellipsis there instead of running off the edge. */}
          <div className="min-w-0 flex-1">
            <JobProgress progress={progress} />
          </div>
        </div>
      </div>
      <pre ref={containerRef} onScroll={handleScroll} className={LOG_BODY_CLS}>
        {filtered.length === 0 && connected
          ? <span className="text-muted">{search ? 'No matching lines.' : 'No log output yet'}</span>
          : filtered.map((line, i) => (
            <React.Fragment key={i}>
              {linkify(line, search || undefined, apiBase)}
              {i < filtered.length - 1 ? '\n' : null}
            </React.Fragment>
          ))}
      </pre>
      {/* violations-suppress-end: tailwind/no-raw-color-class */}
      {dialog}
    </ThemeScope>
  );
}
