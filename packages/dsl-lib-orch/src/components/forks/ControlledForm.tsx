import React from 'react';

/**
 * @fork
 * @upstream ControlledForm
 * @lacks a form element whose state the caller holds: onSubmit receives the submit event and no collected data; Form owns the state of its fields and submits their values
 * @considered Form, FormMessages, ButtonSubmit, VerticalStack
 */
export interface ControlledFormProps {
  /** The submit event, already known to the caller: it validates and sends its own state. */
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  children: React.ReactNode;
}

export function ControlledForm({ onSubmit, children }: ControlledFormProps): React.ReactElement {
  return <form onSubmit={onSubmit}>{children}</form>;
}
