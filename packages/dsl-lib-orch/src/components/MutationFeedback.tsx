import React from 'react';
import { flash, useToast, useToastFlash } from '@wadeck-app/dsl-ui';

export interface MutationFeedbackProps {
  /** `$brains.<id>.$pending` - true while the request is in flight. */
  pending?: boolean;
  /** `$brains.<id>.$error` - the failure message, or null. */
  error?: string | null;
  /** Announced once the mutation completes without error. */
  successMessage?: string;
}

/**
 * Turns a brain's progress into something the user can actually see.
 *
 * Renders nothing. It exists because a DSL page had no way to react to its own mutations: the brain
 * owns the request, so a rejection reached only the console and a success was indistinguishable from
 * a click that did nothing at all. dsl-renderer now publishes `$pending` and `$error` per brain, and
 * this is what a page binds them to.
 *
 * Generic rather than orchestrator-specific - nothing here knows what a job is - so it belongs in
 * dsl-ui once a second consumer wants it. Kept local until then, deliberately.
 *
 * @registryCategory composite
 * @registryTags toast feedback mutation notification
 */
export function MutationFeedback({ pending, error, successMessage }: MutationFeedbackProps): null {
  const toast = useToast();
  // Refs, not state: these drive an effect and must never themselves cause a render.
  const wasPending = React.useRef(false);
  const reportedError = React.useRef<string | null>(null);

  // A message left by the page we navigated away from. The wait across the full page load (sessionStorage, dropped when
  // older than 10 s, shown once) is dsl-ui's flash; it is stored under dsl-ui's default key.
  useToastFlash();

  React.useEffect(() => {
    if (error && error !== reportedError.current) {
      // No navigation happens on failure, so this toast is seen where it is raised.
      reportedError.current = error;
      toast.error(error);
    }
    if (!error) {
      reportedError.current = null;
    }

    // The completion edge, not the pending state: firing on `!pending` alone would announce success
    // on first mount, before anything had been submitted.
    const justFinished = wasPending.current && pending === false;
    wasPending.current = pending === true;
    if (justFinished && !error && successMessage) {
      flash('success', successMessage);
    }
  }, [pending, error, successMessage, toast]);

  return null;
}
