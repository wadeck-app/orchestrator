import React from 'react';

/**
 * @fork
 * @upstream CardGrid
 * @lacks a grid of equal cards that goes from one to two to three columns with the width of the page; HorizontalStack columns are fixed tracks and its wrap keeps each child at its own width
 * @considered HorizontalStack, VerticalStack, DataTable, Card
 */
export interface CardGridProps {
  children: React.ReactNode;
}

/** One column on a phone, two from 640px, three from 1024px, 16px apart. */
export function CardGrid({ children }: CardGridProps): React.ReactElement {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}
