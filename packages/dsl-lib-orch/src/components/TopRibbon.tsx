import React from 'react';

export interface TopRibbonProps {
  /** The text of the ribbon. */
  label: string;
  /** Drawn before the label; decorative (the label already carries the meaning). */
  icon?: React.ReactNode;
  /** Colour classes (background and text tokens) of the ribbon; the shape and the position are the component's. */
  className?: string;
  /** Native tooltip. */
  title?: string;
}

/**
 * A small label that hangs, centred, from the top border of its container.
 *
 * The container must be `relative` and leave 16px of top padding free (the ribbon is 16px high: one 12px text line
 * plus 2 x 2px of padding), so its first row starts right under the ribbon and nothing is covered.
 *
 * @dsl-view-candidate status: incubating
 * Domain-free on purpose, so dsl-view can adopt it as it is: everything specific to the caller comes in through
 * `label`, `icon` and `className`.
 */
export function TopRibbon({ label, icon, className = '', title, ...rest }: TopRibbonProps): React.ReactElement {
  return (
    <span
      // data-* and aria-* attributes of the caller (JSX accepts hyphenated names on any component)
      {...rest}
      data-top-ribbon
      title={title}
      className={`absolute top-0 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-b text-xs leading-none font-medium whitespace-nowrap ${className}`}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}
