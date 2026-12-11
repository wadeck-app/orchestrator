import { useCallback, useEffect, useRef, useState } from 'react';

export interface LogFollow {
  search: string;
  handleSearch: (value: string) => void;
  autoScroll: boolean;
  /** Stable: follows the tail again (a new run started). */
  followAgain: () => void;
  toggleFollow: () => void;
  /** True for the one render in which the pane is told to follow again after a search. */
  resyncPane: boolean;
  handlePaneFollowChange: (follow: boolean) => void;
}

/** The follow state of the pane and the search query, which have to agree (typing a search must not change following). */
export function useLogFollow(): LogFollow {
  const [search, setSearch] = useState('');
  // Single source of truth for following the tail, and it is the one LogPane follows: it is handed over as `follow`, and the
  // pane reports the reader scrolling away from / back to the bottom through `onFollowChange`, which lands here. It used to be
  // three variables (this flag, a `paused` state derived from the scroll position, a `userScrolledUp` ref that vetoed the flag),
  // which is how the button claimed auto-scroll was on while the pane was paused ("I have to click twice").
  const [autoScroll, setAutoScroll] = useState(true);
  const followAgain = useCallback((): void => setAutoScroll(true), []);

  // LogPane jumps to the tail by itself when follow turns on (resuming included): no scrolling to do here. It is told to follow
  // through the one flag, so the chip and the pane cannot read different variables.
  const toggleFollow = (): void => {
    setAutoScroll(!autoScroll);
  };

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

  return { search, handleSearch, autoScroll, followAgain, toggleFollow, resyncPane, handlePaneFollowChange };
}
