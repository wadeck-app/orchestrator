import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { GenericPageRunner } from '@wadeck-app/dsl-renderer';
import { AbExperiments, ToastProvider } from '@wadeck-app/dsl-ui';
import { appRegistry } from './registry.js';
import { fetcher } from './fetcher.js';
import { createActionTypes, createHttpSourceType } from '@wadeck-app/app-core-sdk/host-types';
import { ToastNotifier } from './ToastNotifier.js';
import { dslRoutes } from './generated/routes.js';
import { shouldNotifyLoadFailureFor } from './daemon-down-notice.js';
import { FailureBanner, OrchAppShell, useFailures } from '@wadeck-app/dsl-lib-orch/ui';

// The `$type: http` source and the `http` / `navigate` actions of the pages: the app-core SDK's own, the same the shell runs,
// so a view written for the module runs here unchanged.
const sourceTypes = { http: createHttpSourceType(fetcher) };

function Pages(): React.ReactElement {
  const navigate = useNavigate();
  // The action types are built once: a new object would restart the page. react-router's navigate changes with the location,
  // so the types call the latest one through a ref.
  const navigateRef = React.useRef(navigate);
  navigateRef.current = navigate;
  const actionTypes = React.useMemo(
    () => createActionTypes(fetcher, { navigate: (path, options) => { void navigateRef.current(path, options); } }),
    [],
  );
  return (
    <Routes>
      {dslRoutes.map(r => (
        <Route key={r.route} path={r.route} element={<GenericPageRunner yamlText={r.yamlText} registry={appRegistry} fetcher={fetcher} sourceTypes={sourceTypes} actionTypes={actionTypes} shouldNotifyLoadFailure={shouldNotifyLoadFailureFor(r.yamlText)} />} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App(): React.ReactElement {
  const { failures, acknowledgeOne, acknowledgeAll } = useFailures();
  return (
    // ToastProvider wraps the router, so a toast raised by any page - including one raised on mount
    // from a flash left behind by a redirect - has somewhere to render. MutationFeedback throws
    // without it, which is deliberate: a silent no-op notification is worse than none.
    <ToastProvider>
      <ToastNotifier>
      {/* The A/B dock (development builds only): experiments declared with useAbTest in dsl-lib-orch (the job form's Tags field). */}
      <AbExperiments>
      <BrowserRouter>
      <div className="min-h-screen bg-bg">
        <OrchAppShell>
        <FailureBanner failures={failures} onAcknowledge={acknowledgeOne} onAcknowledgeAll={acknowledgeAll} />
        <Pages />
        </OrchAppShell>
      </div>
      </BrowserRouter>
      </AbExperiments>
      </ToastNotifier>
    </ToastProvider>
  );
}
