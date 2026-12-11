import React from 'react';
import { HorizontalStack, Text } from '@wadeck-app/dsl-ui';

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
    <HorizontalStack gap="gap-2" align="items-center" wrap data-title-row="">
      <HorizontalStack gap="gap-2" align="items-center">
        {leading}
        <Text text={title} weight="semibold" truncate />
      </HorizontalStack>
      {children}
    </HorizontalStack>
  );
}
