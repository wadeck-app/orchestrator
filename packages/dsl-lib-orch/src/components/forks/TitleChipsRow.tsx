import React from 'react';
import { Text } from '@wadeck-app/dsl-ui';

/**
 * @fork
 * @upstream TitleChipsRow
 * @lacks a title line with a leading control and trailing chips: the title truncates, the leading control stays with it, and the chips wrap under them when they do not fit; HorizontalStack has no min-w-0 so a long title pushes the rest out
 * @considered HorizontalStack, Text, Badge, Tag, Card
 */
export interface TitleChipsRowProps {
  /** A control kept on the title's line whatever its length (a selection checkbox). */
  leading?: React.ReactNode;
  title: string;
  /** The chips after the title (badges); they wrap under it when the line is full. */
  children?: React.ReactNode;
}

/** The title (semibold, cut with an ellipsis), its leading control on the same line, then the chips. Marked `data-title-row`. */
export function TitleChipsRow({ leading, title, children }: TitleChipsRowProps): React.ReactElement {
  return (
    <div data-title-row="" className="flex flex-wrap items-center gap-2 min-w-0">
      <div className="flex flex-nowrap items-center gap-2 min-w-0">
        {leading}
        <Text text={title} weight="semibold" truncate />
      </div>
      {children}
    </div>
  );
}
