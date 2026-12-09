import React from 'react';

/**
 * @fork
 * @upstream FloatingNoticeStack
 * @lacks a stack of notices pinned to the bottom-right corner of the viewport above the page; NoticeList is an inline list and Toast has no actions
 * @considered NoticeList, Banner, Notice, ToastProvider, Card
 */
export interface FloatingStackProps {
  /** Accessible name of the region (read by a screen reader as it appears). */
  label: string;
  children: React.ReactNode;
}

// The positioning is the whole point of this fork: nothing in dsl-ui pins content to a corner of the viewport.
// @formatter:off
const STACK_CLS = 'fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-72';
// @formatter:on

/** A fixed bottom-right column that holds persistent notices; it renders only its children. */
export function FloatingStack({ label, children }: FloatingStackProps): React.ReactElement {
  return (
    <div className={STACK_CLS} role="alert" aria-live="polite" aria-label={label}>
      {children}
    </div>
  );
}
