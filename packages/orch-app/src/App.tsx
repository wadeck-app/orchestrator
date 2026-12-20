import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { GenericPageRunner } from '@wadeck-app/dsl-renderer';
import { AbExperiments, ToastProvider } from '@wadeck-app/dsl-ui';
import { appRegistry } from './registry.js';
import { fetcher } from './fetcher.js';
import { createHttpSourceType } from './httpSource.js';
import { dslRoutes } from './generated/routes.js';
import { shouldNotifyLoadFailureFor } from './daemon-down-notice.js';
import { FailureBanner, OrchAppShell, useFailures } from '@wadeck-app/dsl-lib-orch/ui';

// The `$type: http` source of the pages (same entry as the app-core module views).
const sourceTypes = { http: createHttpSourceType(fetcher) };

export default function App(): React.ReactElement {
  const { failures, acknowledgeOne, acknowledgeAll } = useFailures();
  return (
    // ToastProvider wraps the router, so a toast raised by any page - including one raised on mount
    // from a flash left behind by a redirect - has somewhere to render. MutationFeedback throws
    // without it, which is deliberate: a silent no-op notification is worse than none.
    <ToastProvider>
      {/* The A/B dock (development builds only): experiments declared with useAbTest in dsl-lib-orch (the job form's Tags field). */}
      <AbExperiments>
      <BrowserRouter>
      <div className="min-h-screen bg-bg">
        <OrchAppShell>
        <FailureBanner failures={failures} onAcknowledge={acknowledgeOne} onAcknowledgeAll={acknowledgeAll} />
        <Routes>
          {dslRoutes.map(r => (
            <Route key={r.route} path={r.route} element={<GenericPageRunner yamlText={r.yamlText} registry={appRegistry} fetcher={fetcher} sourceTypes={sourceTypes} shouldNotifyLoadFailure={shouldNotifyLoadFailureFor(r.yamlText)} />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </OrchAppShell>
      </div>
      </BrowserRouter>
      </AbExperiments>
    </ToastProvider>
  );
}
