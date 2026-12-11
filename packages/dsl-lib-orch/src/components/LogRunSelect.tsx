import React from 'react';
import { CompactSelect } from '@wadeck-app/dsl-ui';
import { fmtRunName, segmentNote, type RunEntry } from './log-viewer-model.js';

export interface LogRunSelectProps {
  runs: RunEntry[];
  latestRunName: string;
  selectedRun: string;
  isJobRunning: boolean | null;
  onSelect: (name: string) => void;
}

/** Which run the log shows; the placeholder is the way back to the live tail. Internal: not a DSL node type. */
export function LogRunSelect({ runs, latestRunName, selectedRun, isJobRunning, onSelect }: LogRunSelectProps): React.ReactElement {
  return (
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
      onChange={onSelect}
      ariaLabel="Which run to show"
      placeholder={`${isJobRunning === true ? 'Live' : 'Latest'}${latestRunName ? ` - ${fmtRunName(latestRunName, 0, runs.length)}${segmentNote(runs[0])}` : ''}`}
      options={runs.flatMap((r, i) => (r.name === latestRunName ? [] : [{ value: r.name, label: `${fmtRunName(r.name, i, runs.length)}${segmentNote(r)}` }]))}
    />
  );
}
