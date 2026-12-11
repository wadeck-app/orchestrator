import React from 'react';
import { ChipButton } from '@wadeck-app/dsl-ui';
import { followChipOf } from './log-viewer-model.js';

export interface LogViewChipsProps {
  logIsLive: boolean | null;
  autoScroll: boolean;
  selectedRun: string;
  onToggleFollow: () => void;
  widePane: boolean;
  onToggleWide: () => void;
}

/** The status/view chips of the log toolbar: the follow state and the pane width. Internal: not a DSL node type. */
export function LogViewChips({ logIsLive, autoScroll, selectedRun, onToggleFollow, widePane, onToggleWide }: LogViewChipsProps): React.ReactElement {
  const chip = followChipOf(logIsLive, autoScroll, selectedRun);
  return (
    <>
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
        color={chip.color}
        // The real toggle state, overriding the one ChipButton derives from `active`: without it the control would report
        // itself as permanently pressed.
        aria-pressed={autoScroll}
        shape="square"
        icon={chip.icon}
        onClick={onToggleFollow}
        title={chip.title}
      >
        {chip.label}
      </ChipButton>
      {/* Width, remembered per reader. A log line is long, and the reading column that suits the rest of the dashboard
          is the one place it works against you - but it stays a preference, which is why the choice is stored. The icon
          and label name what a click does. `active` tracks the mode: full width is plainly on or off. */}
      <ChipButton
        active={widePane}
        color="blue"
        aria-pressed={widePane}
        shape="square"
        icon={widePane ? 'minimize' : 'maximize'}
        onClick={onToggleWide}
        title={widePane ? 'Full width - click for the fixed reading width' : 'Fixed width - click to use the full page'}
      >
        {widePane ? 'Narrow' : 'Wide'}
      </ChipButton>
    </>
  );
}
