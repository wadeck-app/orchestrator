import React from 'react';
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { LogViewer } from './LogViewer.js';
import { tooltipOf } from './tooltip-test-helpers.js';

const renderInRouter = (ui: React.ReactElement) =>
  render(<MemoryRouter>{ui}</MemoryRouter>);

class MockEventSource {
  static instance: MockEventSource | null = null;
  onopen:   (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onerror:   (() => void) | null = null;
  private _listeners = new Map<string, (() => void)[]>();
  constructor(public url: string) { MockEventSource.instance = this; }
  close() {}
  addEventListener(type: string, fn: () => void) {
    const list = this._listeners.get(type) ?? [];
    list.push(fn);
    this._listeners.set(type, list);
  }
  emit(type: string) {
    for (const fn of this._listeners.get(type) ?? []) fn();
  }
}

describe('LogViewer', () => {
  afterEach(() => {
    MockEventSource.instance = null;
    vi.unstubAllGlobals();
  });

  it('shows "Connecting..." once in the header before connection opens', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="whatsapp-10h" />);

    // Only the header should say "Connecting..." - not the body
    expect(screen.getAllByText('Connecting...')).toHaveLength(1);
    // Body should be empty (no duplicate)
    expect(screen.getByRole('log').textContent?.trim()).toBe('');
  });

  // The widget keeps its dark terminal palette in both app themes, so it must not inherit the app's
  // color-scheme. The classes and the palette belong to the LogShell fork and are asserted in its own
  // test; here the page only has to sit inside that dark scope, scroll pane included.
  it('sits in a dark theme scope that holds the scroll pane and the toolbar', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    const { container } = renderInRouter(<LogViewer jobId="j1" />);

    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('data-theme-scope')).toBe('dark');
    expect(root.querySelector('[role="log"]')).not.toBeNull();
    expect(root.querySelector('[role="search"]')).not.toBeNull();
  });

  // fill is what the log page passes: it must reach the shell (which owns the height classes, see forks/LogShell.test.tsx).
  it('tells its shell whether it fills the page', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    const capped = renderInRouter(<LogViewer jobId="j1" />);
    expect(capped.container.querySelector('[data-log-fill]')?.getAttribute('data-log-fill')).toBe('capped');
    capped.unmount();

    const filled = renderInRouter(<LogViewer jobId="j1" fill />);
    expect(filled.container.querySelector('[data-log-fill]')?.getAttribute('data-log-fill')).toBe('page');
  });

  /*
   * Which run the stream follows.
   *
   * The pane used to auto-select the newest run on mount and send ?run=<it>, which made every reader
   * look pinned. The server then had to follow the newest file regardless of the pin to keep the tail
   * live, and that is what appended a NEW run's output to the run on screen - two runs interleaved,
   * nothing marking the seam. The pin now means what it says, so the default must not set one.
   */
  describe('which run the stream follows', () => {
    const runsResponse = [
      { name: '2026-09-18T11-00-00', file: 'j1-2026-09-18T11-00-00.log', sizeBytes: 10 },
      { name: '2026-09-18T10-00-00', file: 'j1-2026-09-18T10-00-00.log', sizeBytes: 10 },
    ];

    function stubFetch(): void {
      vi.stubGlobal('fetch', (url: string) => {
        if (url.includes('/runs')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve(runsResponse) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ job: {}, runHistory: [] }) });
      });
    }

    it('follows the live tail by default, sending no run pin', async () => {
      stubFetch();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      // Let the run list resolve: it used to pin the newest run at this point.
      await waitFor(() => { expect(screen.getByRole('combobox')).toBeInTheDocument(); });

      expect(MockEventSource.instance!.url).not.toMatch(/[?&]run=/);
    });

    it('pins the run the reader picks', async () => {
      stubFetch();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      const select = await screen.findByRole('combobox');
      await act(async () => {
        fireEvent.change(select, { target: { value: '2026-09-18T10-00-00' } });
      });

      expect(MockEventSource.instance!.url).toMatch(/run=2026-09-18T10-00-00/);
    });

    // Without a way back, pinning would be a trap: the reader could leave the live tail and not
    // return without editing the URL.
    it('clears the pane when the server signals a new run started', async () => {
      stubFetch();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);
      const es = MockEventSource.instance!;

      act(() => {
        es.onopen!();
        es.onmessage!({ data: '[info] run 1 output' });
      });

      expect(screen.getByText(/run 1 output/)).toBeInTheDocument();

      act(() => { es.emit('run-changed'); });

      // The previous run's lines are cleared; only the new run's output will appear.
      expect(screen.queryByText(/run 1 output/)).toBeNull();
    });

    it('offers a way back to the live tail, which clears the pin', async () => {
      stubFetch();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      const select = await screen.findByRole('combobox') as HTMLSelectElement;
      // The option has to exist: jsdom will accept a value no <option> offers, so asserting only on
      // the resulting URL would pass against a control a real reader could not operate.
      const live = [...select.options].find(o => o.value === '');
      expect(live, 'no option returns to the live tail').toBeDefined();
      // Named Live only while the job runs, Latest otherwise; LogViewerRunSelect.test.tsx pins which.
      expect(live!.textContent).toMatch(/live|latest/i);

      await act(async () => {
        fireEvent.change(select, { target: { value: '2026-09-18T10-00-00' } });
      });
      expect(MockEventSource.instance!.url).toMatch(/run=/);

      await act(async () => {
        fireEvent.change(select, { target: { value: '' } });
      });
      expect(MockEventSource.instance!.url).not.toMatch(/[?&]run=/);
    });
  });

  it('shows "N lines" in header and log content after lines arrive', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="j1" />);
    const es = MockEventSource.instance!;

    act(() => {
      es.onopen!();
      es.onmessage!({ data: '[info] started' });
      es.onmessage!({ data: '[info] done' });
    });

    expect(screen.getByText('2 lines')).toBeInTheDocument();
    expect(screen.getByText(/\[info\] started/)).toBeInTheDocument();
    expect(screen.queryByText('Connecting...')).toBeNull();
  });

  // A job that writes colour (vite, npm, most dev servers when their output is not a TTY but FORCE_COLOR or CI is
  // set) puts escape sequences in its log. The pane has its own palette and cannot paint them, so they showed
  // as "[90m[2m(client)[22m[39m" around the text.
  it('shows the text of a coloured line without its escape sequences', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="j1" />);
    const es = MockEventSource.instance!;

    act(() => {
      es.onopen!();
      es.onmessage!({ data: '[frontend] \u001b[2m20:38:39\u001b[22m \u001b[36m\u001b[1m[vite]\u001b[22m\u001b[39m \u001b[90m(client)\u001b[39m hmr update' });
    });

    expect(screen.getByText('[frontend] 20:38:39 [vite] (client) hmr update')).toBeInTheDocument();
  });

  it('shows "No log output yet" when connected but no lines received', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="j1" />);
    const es = MockEventSource.instance!;

    act(() => { es.onopen!(); });

    expect(screen.getByText('No log output yet')).toBeInTheDocument();
    expect(screen.queryByText('Connecting...')).toBeNull();
  });

  it('shows "Connecting..." again after connection error', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="j1" />);
    const es = MockEventSource.instance!;

    act(() => { es.onopen!(); });
    expect(screen.queryByText('Connecting...')).toBeNull();

    act(() => { es.onerror!(); });
    expect(screen.getByText('Connecting...')).toBeInTheDocument();
  });

  // Reported as "I have to click twice". Following the tail was held in three places -- the Auto
  // button's flag, a `paused` badge derived from the scroll position, and a ref that silently
  // vetoed the flag -- so scrolling up changed the badge and the veto while the button still
  // claimed following was on. The first click then only cleared that contradiction.
  describe('follow-tail toggle', () => {
    /*
     * The job status the chip reads, because "Live" is a claim about output arriving and not about the
     * follow flag.
     *
     * These tests asserted "Live" while stubbing no fetch at all, so the component never learned
     * whether anything was running - and they passed, because the label came from `autoScroll` alone.
     * That is the bug: the pane said "Live" in green on a job that had exited hours earlier.
     */
    function stubJobStatus(running: boolean): void {
      vi.stubGlobal('fetch', (url: string) => {
        if (url.includes('/runs')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }
        // isRunActive is "no finishedAt and no exitCode".
        const run = running
          ? { startedAt: '2026-09-19T10:00:00Z', exitCode: null, pid: 1 }
          : { startedAt: '2026-09-19T10:00:00Z', finishedAt: '2026-09-19T10:00:05Z', exitCode: 0, pid: 1 };
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ job: {}, runHistory: [run] }) });
      });
    }

    // jsdom gives every element zero height, so scroll position has to be imposed directly.
    function scrollPaneTo(atBottom: boolean): HTMLElement {
      const pane = screen.getByRole('log');
      Object.defineProperty(pane, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(pane, 'clientHeight', { value: 200, configurable: true });
      // 800 is exactly the bottom; 100 is well above it.
      pane.scrollTop = atBottom ? 800 : 100;
      act(() => { pane.dispatchEvent(new Event('scroll')); });
      return pane;
    }

    /*
     * One control, which is also the state indicator: it reads "Live" in green while following and
     * "Paused" in amber when not. It used to read "Auto" always, with a separate amber badge beside it
     * saying Paused - which is how the two came to disagree, since they read different variables.
     *
     * Matched on either label, so the helper finds the button in both states.
     */
    function autoButton(): HTMLElement {
      return screen.getByRole('button', { name: /Live|Paused|Ended|Following/ });
    }

    /**
     * Renders with output actually arriving, and waits for the status poll before asserting.
     *
     * Without the wait the chip is still in its "status not known yet" state, which deliberately does
     * not say Live.
     */
    async function renderLive(): Promise<void> {
      stubJobStatus(true);
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);
      await waitFor(() => { expect(screen.getByText('Live')).toBeInTheDocument(); });
    }

    it('follows by default, reading Live and pressed', async () => {
      await renderLive();

      expect(screen.getByText('Live')).toBeInTheDocument();
      expect(screen.queryByText('Paused')).toBeNull();
      expect(autoButton().getAttribute('aria-pressed')).toBe('true');
    });

    // Both states are coloured. The paused one used to be the chip's muted inactive grey, which reads
    // as switched off rather than paused.
    it('says following while live and paused when not, each with its own glyph', async () => {
      await renderLive();

      /*
       * A BACKGROUND in the hue, which only the chip's active palette sets - its inactive palette
       * mentions the hue on hover only. Matched on the hue rather than a token name because the
       * assertion is about the colour the reader sees either way, and dsl-ui renames the class
       * between versions: `bg-green-100` became `bg-hue-green-bg`.  // violations-suppress: tailwind/no-raw-color-class class name quoted in prose, not applied
       *
       * It used to say here that the absence of `text-muted` was unusable as an assertion, because the
       * ghost button underneath carried it in both states. That WAS the ChipButton bug: ghost's
       * `text-muted` was emitted after the palette's `text-hue-*` and so won, and every coloured chip
       * in the design system rendered grey. Fixed in dsl-ui by a `chip` variant that sets no colour,
       * and pinned there by ChipButton's own tests -- the background is still the clearer assertion to
       * make from here, but it is no longer the only one available.
       */
      // The hue itself is ChipButton's (color green / yellow); what the page owns is which state it says.
      expect(tooltipOf(autoButton())).toBe('Following the log - click to pause');
      expect(autoButton().querySelector('[data-glyph]')?.getAttribute('data-glyph')).toBe('arrow-down');

      scrollPaneTo(false);

      expect(tooltipOf(autoButton())).toBe('Paused - click to follow the log');
      expect(autoButton().querySelector('[data-glyph]')?.getAttribute('data-glyph')).toBe('pause');
    });

    it('scrolling up pauses, and the button agrees rather than still claiming to follow', async () => {
      await renderLive();

      scrollPaneTo(false);

      expect(screen.getByText('Paused')).toBeInTheDocument();
      // The whole defect: this used to still read "true" while the badge said Paused.
      expect(autoButton().getAttribute('aria-pressed')).toBe('false');
    });

    it('resumes on the FIRST click after scrolling up', async () => {
      await renderLive();

      const pane = scrollPaneTo(false);
      expect(screen.getByText('Paused')).toBeInTheDocument();

      act(() => { autoButton().click(); });

      expect(screen.queryByText('Paused')).toBeNull();
      expect(autoButton().getAttribute('aria-pressed')).toBe('true');
      // And it actually jumped to the tail, rather than only flipping a flag.
      expect(pane.scrollTop).toBe(pane.scrollHeight);
    });

    it('scrolling back to the bottom resumes on its own', async () => {
      await renderLive();

      scrollPaneTo(false);
      expect(screen.getByText('Paused')).toBeInTheDocument();

      scrollPaneTo(true);
      expect(screen.queryByText('Paused')).toBeNull();
      expect(autoButton().getAttribute('aria-pressed')).toBe('true');
    });

    it('one click pauses from the following state', async () => {
      await renderLive();

      act(() => { autoButton().click(); });

      expect(screen.getByText('Paused')).toBeInTheDocument();
      expect(autoButton().getAttribute('aria-pressed')).toBe('false');
    });

    it('badge and button never disagree across a sequence of interactions', async () => {
      await renderLive();

      const check = (label: string): void => {
        const paused = screen.queryByText('Paused') !== null;
        const pressed = autoButton().getAttribute('aria-pressed') === 'true';
        expect(paused, `${label}: badge says paused=${paused} while button says following=${pressed}`)
          .toBe(!pressed);
      };

      check('initial');
      act(() => { autoButton().click(); });   check('after click 1');
      scrollPaneTo(false);                    check('after scrolling up');
      act(() => { autoButton().click(); });   check('after click 2');
      scrollPaneTo(true);                     check('after scrolling to bottom');
      act(() => { autoButton().click(); });   check('after click 3');
    });

    /*
     * "Live" is a claim about output arriving, so it must not appear when none is.
     *
     * Reported from the dashboard: the chip read "Live" in green on a job that had exited hours
     * earlier. The label was derived from the follow flag alone, which says whether the pane scrolls
     * itself - a different question. Nothing pinned this, and the tests above even asserted "Live"
     * while telling the component nothing about the job.
     */
    describe('the label does not claim output is arriving when it is not', () => {
      it('reads Ended, not Live, once the job has finished', async () => {
        stubJobStatus(false);
        vi.stubGlobal('EventSource', MockEventSource);
        renderInRouter(<LogViewer jobId="j1" />);

        await waitFor(() => { expect(screen.getByText('Ended')).toBeInTheDocument(); });
        expect(screen.queryByText('Live')).toBeNull();
      });

      // Grey, not green: the colour is the other half of the claim.
      it('drops the following claim when nothing is arriving', async () => {
        stubJobStatus(false);
        vi.stubGlobal('EventSource', MockEventSource);
        renderInRouter(<LogViewer jobId="j1" />);

        await waitFor(() => { expect(screen.getByText('Ended')).toBeInTheDocument(); });
        expect(tooltipOf(autoButton())).toMatch(/^Nothing is arriving/);
        expect(autoButton().querySelector('[data-glyph]')?.getAttribute('data-glyph')).toBe('circle-off');
      });

      /*
       * "Not known yet" is not "not running". `isJobRunning` started as `false`, so the chip announced
       * Ended for the moment before the first status response - the same false signal, inverted.
       */
      it('claims neither state before the job status has arrived', () => {
        stubJobStatus(true);
        vi.stubGlobal('EventSource', MockEventSource);
        renderInRouter(<LogViewer jobId="j1" />);

        // Synchronous, so the status fetch has not resolved.
        expect(screen.queryByText('Live')).toBeNull();
        expect(screen.queryByText('Ended')).toBeNull();
        expect(screen.getByText('Following')).toBeInTheDocument();
      });

      // A pinned run that is NOT the newest is a finished file however busy the job is now, so this
      // needs no status at all. Pinning the newest run is a different claim - see the test below.
      it('reads Ended on a pinned historical run even while the job is running', async () => {
        vi.stubGlobal('fetch', (url: string) => {
          if (url.includes('/runs')) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve([
              { name: '2026-09-19T10-00-00', file: 'j1-2026-09-19T10-00-00.log', sizeBytes: 10 },
              { name: '2026-09-18T10-00-00', file: 'j1-2026-09-18T10-00-00.log', sizeBytes: 10 },
            ]) });
          }
          return Promise.resolve({ ok: true, json: () => Promise.resolve({
            job: {}, runHistory: [{ startedAt: '2026-09-19T10:00:00Z', exitCode: null, pid: 1 }],
          }) });
        });
        vi.stubGlobal('EventSource', MockEventSource);
        renderInRouter(<LogViewer jobId="j1" />);

        // The job IS running, so the live tail would say Live.
        await waitFor(() => { expect(screen.getByText('Live')).toBeInTheDocument(); });

        const select = await screen.findByRole('combobox');
        await act(async () => {
          fireEvent.change(select, { target: { value: '2026-09-18T10-00-00' } });
        });

        expect(screen.getByText('Ended')).toBeInTheDocument();
        expect(screen.queryByText('Live')).toBeNull();
      });

      // Pinning the newest run by its own id is not the same claim as pinning an older one: the
      // newest run file may be exactly what the job is writing to right now. Forcing Ended there
      // reported a running job as dead the moment its run id landed in the URL.
      it('still reads Live when the pinned run is the newest one and the job is running', async () => {
        vi.stubGlobal('fetch', (url: string) => {
          if (url.includes('/runs')) {
            return Promise.resolve({ ok: true, json: () => Promise.resolve([
              { name: '2026-09-19T10-00-00', file: 'j1-2026-09-19T10-00-00.log', sizeBytes: 10 },
            ]) });
          }
          return Promise.resolve({ ok: true, json: () => Promise.resolve({
            job: {}, runHistory: [{ startedAt: '2026-09-19T10:00:00Z', exitCode: null, pid: 1 }],
          }) });
        });
        vi.stubGlobal('EventSource', MockEventSource);
        renderInRouter(<LogViewer jobId="j1" />);

        await waitFor(() => { expect(screen.getByText('Live')).toBeInTheDocument(); });

        const select = await screen.findByRole('combobox');
        await act(async () => {
          fireEvent.change(select, { target: { value: '2026-09-19T10-00-00' } });
        });

        expect(screen.getByText('Live')).toBeInTheDocument();
        expect(screen.queryByText('Ended')).toBeNull();
      });

      // The follow preference survives, so output resuming picks up where the reader left it.
      it('still toggles following while nothing is arriving', async () => {
        stubJobStatus(false);
        vi.stubGlobal('EventSource', MockEventSource);
        renderInRouter(<LogViewer jobId="j1" />);

        await waitFor(() => { expect(screen.getByText('Ended')).toBeInTheDocument(); });
        expect(autoButton().getAttribute('aria-pressed')).toBe('true');

        act(() => { autoButton().click(); });

        expect(autoButton().getAttribute('aria-pressed')).toBe('false');
        // Still Ended: the toggle changes following, not whether output arrives.
        expect(screen.getByText('Ended')).toBeInTheDocument();
      });
    });
  });

  // The lines are LogPane's (dsl-ui); what is the page's own is what it feeds, how it links and how it counts.
  describe('log lines', () => {
    const API = 'http://orch.test';

    function feed(...messages: string[]): void {
      const es = MockEventSource.instance!;
      act(() => {
        es.onopen!();
        for (const m of messages) { es.onmessage!({ data: m }); }
      });
    }

    function open(props: Partial<React.ComponentProps<typeof LogViewer>> = {}): void {
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" apiBase={API} {...props} />);
    }

    function search(text: string): void {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } });
    }

    it('shows each message as its own line and drops an empty one', () => {
      open();
      feed('first', '', 'second');

      expect(screen.getByText('2 lines')).toBeInTheDocument();
      expect(screen.getByRole('log').querySelectorAll('[data-log-line]')).toHaveLength(2);
    });

    it('links an http(s) address, opening it directly in a new tab', () => {
      open();
      feed('see https://example.test/a?b=1 now');

      const link = screen.getByRole('link', { name: 'https://example.test/a?b=1' });
      expect(link.getAttribute('href')).toBe('https://example.test/a?b=1');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
      expect(screen.getByRole('log').textContent).toBe('see https://example.test/a?b=1 now');
    });

    // Chrome blocks file:// navigation from an http page: the dashboard server opens it.
    it('routes a Windows path through /api/open, as a file URL', () => {
      open();
      feed('report written to C:\\out\\report.html done');

      const link = screen.getByRole('link', { name: 'C:\\out\\report.html' });
      expect(link.getAttribute('href')).toBe(`${API}/api/open?path=${encodeURIComponent('file:///C:/out/report.html')}`);
      expect(link.getAttribute('target')).toBe('_self');
    });

    it('routes a file:/// URL through /api/open unchanged', () => {
      open();
      feed('file:///C:/out/data.json');

      const link = screen.getByRole('link');
      expect(link.getAttribute('href')).toBe(`${API}/api/open?path=${encodeURIComponent('file:///C:/out/data.json')}`);
    });

    it('does not link a path whose extension is not one of the known ones', () => {
      open();
      feed('C:\\out\\tool.exe');

      expect(screen.queryByRole('link')).toBeNull();
    });

    it('never links javascript: or data: text, only the addresses next to it', () => {
      open();
      feed('javascript:alert(1) data:text/html,x https://ok.test/');

      const links = screen.getAllByRole('link');
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe('https://ok.test/');
    });

    it('filters the lines by the search text, case-insensitively, and counts lines, not matches', () => {
      open();
      feed('Alpha beta beta', 'gamma', 'BETA again');
      expect(screen.getByText('3 lines')).toBeInTheDocument();

      search('beta');

      expect(screen.getByText('2 / 3 lines')).toBeInTheDocument();
      const log = screen.getByRole('log');
      expect(log.querySelectorAll('[data-log-line]')).toHaveLength(2);
      expect(log.textContent).not.toMatch(/gamma/);
      // Three occurrences in two lines: the header counts the lines.
      expect(log.querySelectorAll('mark')).toHaveLength(3);
      expect([...log.querySelectorAll('mark')].map(m => m.textContent)).toEqual(['beta', 'beta', 'BETA']);
    });

    it('marks the first match as the active one, and only that one', () => {
      open();
      feed('one two', 'two three');

      search('two');

      const marks = [...screen.getByRole('log').querySelectorAll('mark')];
      expect(marks).toHaveLength(2);
      expect(marks.map(m => m.getAttribute('data-active'))).toEqual(['true', null]);
      expect(marks.filter(m => m.getAttribute('aria-current') === 'true')).toHaveLength(1);
    });

    // The highlight is drawn by the page's own renderer, so a link must not swallow it.
    it('draws the highlight inside a link and around it', () => {
      open();
      feed('see https://example.test/page and example text', 'unrelated');

      search('example');

      expect(screen.getByText('1 / 2 lines')).toBeInTheDocument();
      const link = screen.getByRole('link');
      expect(link.getAttribute('href')).toBe('https://example.test/page');
      expect(link.textContent).toBe('https://example.test/page');
      expect(link.querySelectorAll('mark')).toHaveLength(1);
      expect(link.querySelector('mark')!.textContent).toBe('example');
      expect(screen.getByRole('log').querySelectorAll('mark')).toHaveLength(2);
      expect(screen.getByRole('log').textContent).toBe('see https://example.test/page and example text');
    });

    it('treats the search text literally, not as a pattern', () => {
      open();
      feed('a.b(c', 'axb(c');

      search('a.b(');

      expect(screen.getByText('1 / 2 lines')).toBeInTheDocument();
    });

    it('says so when the search matches no line, and counts zero', () => {
      open();
      feed('alpha');

      search('zzz');

      expect(screen.getByText('No matching lines.')).toBeInTheDocument();
      expect(screen.getByText('0 / 1 lines')).toBeInTheDocument();
    });

    it('shows the "No log output yet" text once connected with nothing received', () => {
      open();
      feed();

      expect(screen.getByRole('log').textContent).toBe('No log output yet');
    });

    it('shows nothing in the pane while connecting', () => {
      open();

      expect(screen.getByRole('log').textContent).toBe('');
    });

    it('names the log region after the job', () => {
      open();

      expect(screen.getByRole('log', { name: 'Log of job j1' })).toBeInTheDocument();
    });

    // The Live/Paused chip is the one follow control: LogPane's own chip is not drawn beside it.
    it('has no second follow control', () => {
      open();
      feed('x');

      // Ours is the only chip about following...
      expect(screen.getAllByRole('button', { name: /Live|Paused|Ended|Following/ })).toHaveLength(1);
      // ...and LogPane's (named exactly "Follow", titled in both states) is not drawn.
      expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
      expect(screen.queryByTitle(/new lines scroll into view/)).toBeNull();
      expect(screen.queryByTitle('Paused: click to follow new lines.')).toBeNull();
      // Paused too: the pane's chip must not appear in that state either.
      act(() => { screen.getByRole('button', { name: /Following/ }).click(); });
      expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
      expect(screen.queryByTitle('Paused: click to follow new lines.')).toBeNull();
    });

    // Searching is not a request to stop following: the pane scrolls to the first match and reports follow off, which the page ignores.
    describe('typing a search leaves following as the reader left it', () => {
      function sizePane(): HTMLElement {
        const pane = screen.getByRole('log');
        Object.defineProperty(pane, 'scrollHeight', { value: 1000, configurable: true });
        Object.defineProperty(pane, 'clientHeight', { value: 200, configurable: true });
        return pane;
      }
      function scrollAway(pane: HTMLElement): void {
        pane.scrollTop = 100;
        act(() => { pane.dispatchEvent(new Event('scroll')); });
      }
      const chip = (): HTMLElement => screen.getByRole('button', { name: /Live|Paused|Ended|Following/ });

      it('keeps following when a query is typed', () => {
        open();
        feed('alpha one', 'beta two', 'alpha three');
        sizePane();
        expect(chip().getAttribute('aria-pressed')).toBe('true');

        search('alpha');

        expect(screen.getByText('Following')).toBeInTheDocument();
        expect(screen.queryByText('Paused')).toBeNull();
        expect(chip().getAttribute('aria-pressed')).toBe('true');
      });

      it('keeps following when the query is typed key by key and then cleared', () => {
        open();
        feed('alpha one', 'beta two');
        sizePane();

        search('a');
        search('al');
        search('alp');
        search('');

        expect(screen.getByText('Following')).toBeInTheDocument();
        expect(chip().getAttribute('aria-pressed')).toBe('true');
      });

      it('still takes new lines to the tail after a query was typed', () => {
        open();
        feed('alpha one');
        const pane = sizePane();

        search('alpha');
        feed('alpha two');

        expect(pane.scrollTop).toBe(1000);
      });

      it('stays paused when the reader had paused and then types a query', () => {
        open();
        feed('alpha one', 'beta two');
        const pane = sizePane();
        scrollAway(pane);
        expect(screen.getByText('Paused')).toBeInTheDocument();

        search('alpha');

        expect(screen.getByText('Paused')).toBeInTheDocument();
        expect(chip().getAttribute('aria-pressed')).toBe('false');
      });

      it('pauses when the reader scrolls away after a query is already applied', () => {
        open();
        feed('alpha one', 'beta two');
        const pane = sizePane();
        search('alpha');
        expect(screen.getByText('Following')).toBeInTheDocument();

        scrollAway(pane);

        expect(screen.getByText('Paused')).toBeInTheDocument();
        expect(chip().getAttribute('aria-pressed')).toBe('false');
      });

      it('lets the reader pause with the chip while a query is applied, and resume', () => {
        open();
        feed('alpha one');
        sizePane();
        search('alpha');

        act(() => { chip().click(); });
        expect(screen.getByText('Paused')).toBeInTheDocument();
        act(() => { chip().click(); });
        expect(screen.getByText('Following')).toBeInTheDocument();
      });
    });

    // The pane's own filter and the count have to agree on what a match is.
    it('counts lines with the pane rule on non-ASCII text: "i" does not match a dotted capital I', () => {
      open();
      feed('\u0130stanbul', 'istanbul');

      search('i');

      expect(screen.getByRole('log').querySelectorAll('[data-log-line]')).toHaveLength(1);
      expect(screen.getByText('1 / 2 lines')).toBeInTheDocument();
    });

    it('counts lines with regex metacharacters in the query as plain text', () => {
      open();
      feed('cost (a+b) [x] * ?', 'cost a b', 'a.b');

      search('(a+b) [x] *');
      expect(screen.getByText('1 / 3 lines')).toBeInTheDocument();
      expect(screen.getByRole('log').querySelectorAll('[data-log-line]')).toHaveLength(1);

      search('a.b');
      expect(screen.getByText('1 / 3 lines')).toBeInTheDocument();
    });

    // A drive letter needs a boundary on its left: it is not the last letter of a word.
    it('does not link a path-looking tail of a word: ERROR:/tmp/x.log, javascript:/x.html', () => {
      open();
      feed('ERROR:/tmp/x.log', 'javascript:/x.html');

      expect(screen.queryByRole('link')).toBeNull();
    });

    it('still links a drive path after a space, a quote or a parenthesis', () => {
      open();
      feed('at C:\\a\\x.log', '"D:/b/y.json"', '(E:\\c\\z.txt)');

      const links = screen.getAllByRole('link');
      expect(links.map(l => l.textContent)).toEqual(['C:\\a\\x.log', 'D:/b/y.json', 'E:\\c\\z.txt']);
    });

    it('treats an upper-case FILE:/// URL as a local file, through /api/open', () => {
      open();
      feed('FILE:///C:/out/x.html');

      const link = screen.getByRole('link');
      expect(link.getAttribute('href')).toBe(`${API}/api/open?path=${encodeURIComponent('file:///C:/out/x.html')}`);
      expect(link.getAttribute('target')).toBe('_self');
    });

    it('says "No matching lines." when a query is typed and no line has arrived', () => {
      open();
      feed();

      search('zzz');

      expect(screen.getByRole('log').textContent).toBe('No matching lines.');
    });

    it('says "No matching lines." for a query while still connecting, and nothing without one', () => {
      open();

      expect(screen.getByRole('log').textContent).toBe('');
      search('zzz');
      expect(screen.getByRole('log').textContent).toBe('No matching lines.');
      search('');
      expect(screen.getByRole('log').textContent).toBe('');
    });

    it('stays at the bottom as lines arrive while following, and stops once the chip pauses it', () => {
      open();
      feed('one');
      const pane = screen.getByRole('log');
      Object.defineProperty(pane, 'scrollHeight', { value: 1000, configurable: true });
      Object.defineProperty(pane, 'clientHeight', { value: 200, configurable: true });

      feed('two');
      expect(pane.scrollTop).toBe(1000);

      act(() => { screen.getByRole('button', { name: /Following/ }).click(); });
      pane.scrollTop = 100;
      feed('three');

      expect(pane.scrollTop).toBe(100);
    });

    it('follows again from a new run, even when the reader had paused', () => {
      open();
      const es = MockEventSource.instance!;
      feed('one');
      act(() => { screen.getByRole('button', { name: /Following/ }).click(); });
      expect(screen.getByText('Paused')).toBeInTheDocument();

      act(() => { es.emit('run-changed'); });

      expect(screen.queryByText('Paused')).toBeNull();
      expect(screen.getByRole('button', { name: /Following/ }).getAttribute('aria-pressed')).toBe('true');
    });

    it('keeps every line: nothing is capped', () => {
      open();
      feed(...Array.from({ length: 5200 }, (_, i) => `line ${i}`));

      expect(screen.getByText('5200 lines')).toBeInTheDocument();
      expect(screen.getByRole('log').querySelectorAll('[data-log-line]')).toHaveLength(5200);
      expect(screen.queryByText(/older lines? hidden/)).toBeNull();
    });
  });

  describe('kill action', () => {
    function stubRunning(): void {
      vi.stubGlobal('fetch', (url: string) => {
        if (url.includes('/runs')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          job: {}, runHistory: [{ startedAt: '2026-09-19T10:00:00Z', exitCode: null, pid: 1 }],
        }) });
      });
    }

    // Kill shares the ChipButton geometry with Live/Ended and Wide rather than ButtonAction's own
    // sizing, so the three controls in the "job is running" row render at one consistent height
    // instead of ButtonAction's taller, differently-bordered box next to them.
    it('renders Kill as a chip of the toolbar, named by its tooltip', async () => {
      stubRunning();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      const kill = await screen.findByRole('button', { name: /kill/i });
      // A ChipButton (the toggle state is always written), same family as the Live/Ended and Wide chips.
      expect(kill.getAttribute('aria-pressed')).toBe('false');
      expect(tooltipOf(kill)).toBe('Kill running job "j1"');
    });

    it('does not render Kill once the job is not running', async () => {
      vi.stubGlobal('fetch', (url: string) => {
        if (url.includes('/runs')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          job: {}, runHistory: [{ startedAt: '2026-09-19T10:00:00Z', finishedAt: '2026-09-19T10:00:05Z', exitCode: 0, pid: 1 }],
        }) });
      });
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      await waitFor(() => { expect(screen.getByText('Ended')).toBeInTheDocument(); });
      expect(screen.queryByRole('button', { name: /kill/i })).toBeNull();
    });
  });

  // The log page offered only Kill: ending a run to start it again meant leaving the page.
  describe('restart action', () => {
    const calls: Array<{ url: string; method?: string }> = [];

    function stubRunning(restartAnswer: unknown = { started: true, pid: 4242, wasRunning: true }): void {
      calls.length = 0;
      vi.stubGlobal('fetch', (url: string, init?: { method?: string }) => {
        calls.push({ url, method: init?.method });
        if (url.endsWith('/restart')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve(restartAnswer) });
        }
        if (url.includes('/runs')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          job: {}, runHistory: [{ startedAt: '2026-09-19T10:00:00Z', exitCode: null, pid: 1 }],
        }) });
      });
    }

    it('renders Restart next to Kill as a chip while the job runs', async () => {
      stubRunning();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      const restart = await screen.findByRole('button', { name: /restart/i });
      expect(restart.getAttribute('aria-pressed')).toBe('false');
      expect(tooltipOf(restart)).toBe('Restart job "j1"');
      expect(screen.getByRole('button', { name: /kill/i })).toBeInTheDocument();
    });

    it('does not render Restart once the job is not running', async () => {
      vi.stubGlobal('fetch', (url: string) => {
        if (url.includes('/runs')) {
          return Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        }
        return Promise.resolve({ ok: true, json: () => Promise.resolve({
          job: {}, runHistory: [{ startedAt: '2026-09-19T10:00:00Z', finishedAt: '2026-09-19T10:00:05Z', exitCode: 0, pid: 1 }],
        }) });
      });
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      await waitFor(() => { expect(screen.getByText('Ended')).toBeInTheDocument(); });
      expect(screen.queryByRole('button', { name: /restart/i })).toBeNull();
    });

    it('asks first, and posts nothing when the question is dismissed', async () => {
      stubRunning();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      fireEvent.click(await screen.findByRole('button', { name: /restart/i }));

      expect(await screen.findByText('Restart this job?')).toBeInTheDocument();
      expect(calls.some(c => c.url.endsWith('/restart'))).toBe(false);
    });

    it('posts the restart once confirmed and says the new pid', async () => {
      stubRunning();
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      fireEvent.click(await screen.findByRole('button', { name: /restart/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'Yes, restart' }));

      expect(await screen.findByText(/new pid 4242/)).toBeInTheDocument();
      expect(calls.filter(c => c.url.endsWith('/api/jobs/j1/restart') && c.method === 'POST')).toHaveLength(1);
    });

    it('says why the job was not restarted instead of staying silent', async () => {
      stubRunning({ started: false, wasRunning: true, reason: 'liveness check failed: port 80 is closed' });
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      fireEvent.click(await screen.findByRole('button', { name: /restart/i }));
      fireEvent.click(await screen.findByRole('button', { name: 'Yes, restart' }));

      expect(await screen.findByText(/liveness check failed: port 80 is closed/)).toBeInTheDocument();
      expect(screen.getByText('Not restarted')).toBeInTheDocument();
    });
  });
});

// The log page of the app-core module shows the progress and the estimated end of the run in its toolbar, the same
// JobProgress the job page shows. It is a prop, so the standalone app's page (which does not pass it) is unchanged.
describe('LogViewer progress', () => {
  afterEach(() => {
    MockEventSource.instance = null;
    vi.unstubAllGlobals();
  });

  const estimate = {
    strategyId: 'history', progress: 0.42, etaAt: '2026-10-23T10:06:00.000Z', confidence: 'high' as const,
    confidenceScore: 0.9, reason: 'auto: history (median of the last 5 usable runs: 10 min)', serverNow: '2026-10-23T10:00:00.000Z',
  };

  it('shows the percentage and the end time of the running job in the toolbar', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="j1" progress={estimate} />);

    expect(screen.getByText(/ends ~/)).toBeInTheDocument();
    expect(document.querySelector('[data-progress-state="estimate"]')).not.toBeNull();
  });

  it('shows nothing about progress when there is no estimate', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="j1" progress={null} />);

    expect(document.querySelector('[data-progress-state]')).toBeNull();
  });

  it('says why there is no estimate instead of leaving the place blank', () => {
    vi.stubGlobal('EventSource', MockEventSource);
    renderInRouter(<LogViewer jobId="j1" progress={{ ...estimate, progress: null, etaAt: null, confidence: 'none', confidenceScore: 0, reason: 'needs 3 usable runs, has 1' }} />);

    // Shown, and repeated in the sr-only copy of the tooltip: only the visible one counts here.
    expect(screen.getAllByText('needs 3 usable runs, has 1').some(el => el.closest('[role="tooltip"]') === null)).toBe(true);
  });

  // The width preference: a chip that names what a click does, remembered per reader (log-pane-width.ts).
  describe('wide chip', () => {
    afterEach(() => { localStorage.removeItem('orch.logs.widePane'); });

    it('toggles between Wide and Narrow, with the state pressed and the tooltip naming the click', () => {
      vi.stubGlobal('EventSource', MockEventSource);
      renderInRouter(<LogViewer jobId="j1" />);

      const wide = screen.getByRole('button', { name: 'Wide' });
      expect(wide.getAttribute('aria-pressed')).toBe('false');
      expect(tooltipOf(wide)).toBe('Fixed width - click to use the full page');

      act(() => { wide.click(); });

      const narrow = screen.getByRole('button', { name: 'Narrow' });
      expect(narrow.getAttribute('aria-pressed')).toBe('true');
      expect(tooltipOf(narrow)).toBe('Full width - click for the fixed reading width');
      expect(narrow.querySelector('[data-glyph]')?.getAttribute('data-glyph')).toBe('minimize');
    });
  });
});
