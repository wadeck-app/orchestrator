import { useEffect, useState } from 'react';
// The pane paints with its own palette: a colour sequence a job wrote (older run files still hold some) would show
// up as "[90m[2m(client)[22m[39m" around the text.
import { stripEscapeSequences } from '../strip-ansi.js';

/** The log lines of the pinned run ('' = the live tail) over SSE; `followAgain` (stable) is called when a new run starts at the tail. */
export function useLogStream(jobId: string, apiBase: string, selectedRun: string, followAgain: () => void): { lines: string[]; connected: boolean } {
  const [lines, setLines] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    setLines([]);
    setConnected(false);
    // A new run starts at the tail again.
    followAgain();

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
      followAgain();
    });
    es.onerror = () => { setConnected(false); };
    return () => { es.close(); };
  }, [jobId, apiBase, selectedRun, followAgain]);

  return { lines, connected };
}
