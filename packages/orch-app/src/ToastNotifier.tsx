import React from 'react';
import { NotifierProvider } from '@wadeck-app/dsl-renderer';
import type { Notify } from '@wadeck-app/dsl-renderer';
import { useToast } from '@wadeck-app/dsl-ui';

/**
 * Shows the outcome of a page action (and a failed source load) as a toast. Without a notifier the page runner draws its own
 * banner above the page, which a client-side move to another page would take away together with the success it announced:
 * the toast stack sits above the router and stays.
 */
export function ToastNotifier({ children }: { children: React.ReactNode }): React.ReactElement {
  const toast = useToast();
  const notify = React.useCallback<Notify>((n) => {
    if (n.kind === 'success') {
      toast.success(n.message);
      return;
    }
    // `transient`: the failure is also shown on the page itself (a failed source), so it may leave by itself.
    toast.error(n.message, n.transient ? { autoDismiss: true } : undefined);
  }, [toast]);
  return <NotifierProvider notify={notify}>{children}</NotifierProvider>;
}
