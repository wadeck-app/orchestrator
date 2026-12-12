import React, { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AppLink, AppShell, HorizontalStack, ToggleButton, type ShellItem, type ShellLinkProps } from '@wadeck-app/dsl-ui';
import { NavStats } from './NavStats.js';

const THEME_KEY = 'orch-theme';

export interface OrchAppShellProps {
  /** The page under the top bar. */
  children: React.ReactNode;
}

// The shell hands each link its look (className, style, aria-current): spreading keeps it whole and the link a router link.
function renderLink(props: ShellLinkProps): React.ReactElement {
  // dsl-ui 561 types ShellLinkProps 'aria-current' as 'page' | 'true' but AppLinkProps only as 'true' (a typing gap of dsl-ui, to report to dsl-owner): the
  // value is passed through to the anchor unchanged, hence the cast.
  return <AppLink {...props} aria-current={props['aria-current'] as 'true' | undefined} />;
}

function currentOf(pathname: string, href: string): ShellItem['current'] {
  const here = href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
  return here ? 'page' : undefined;
}

/**
 * The top bar of orch-app (Jobs, Schedule, Audit, the job counters and the light/dark toggle) around the page, built on dsl-ui's
 * AppShell with its side menu hidden. The chosen theme is kept in localStorage under `orch-theme`, where index.html reads it before
 * the first paint.
 *
 * Deliberately unannotated for the component registry: the frame of the standalone app, not a DSL node type.
 */
export function OrchAppShell({ children }: OrchAppShellProps): React.ReactElement {
  const { pathname } = useLocation();
  const [dark, setDark] = useState<boolean>(() => {
    try { return localStorage.getItem(THEME_KEY) === 'dark'; } catch { return false; }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    try { localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch { /* ignore */ }
  }, [dark]);

  const onToggle = useCallback((next: boolean) => setDark(next), []);

  const tabs: ShellItem[] = [
    { id: 'jobs', label: 'Jobs', href: '/', current: currentOf(pathname, '/') },
    { id: 'schedule', label: 'Schedule', href: '/schedule', current: currentOf(pathname, '/schedule') },
    { id: 'audit', label: 'Audit', href: '/audit', current: currentOf(pathname, '/audit') },
  ];

  return (
    <AppShell
      brand={<AppLink href="/" title="Orchestrator" aria-label="Orchestrator">Orchestrator</AppLink>}
      tabs={tabs}
      tabsLabel="Pages"
      // No side menu: three pages fit in the bar. The shell still wants the menu's names.
      menu={{ title: 'Orchestrator', label: 'Orchestrator', items: [] }}
      menuHidden
      renderLink={renderLink}
      actions={
        <HorizontalStack gap="gap-3" align="items-center" justify="justify-end">
          {/* Inline stats - always visible, compact */}
          <NavStats />
          <ToggleButton label="Dark mode" checked={dark} onChange={onToggle} size="xs" />
        </HorizontalStack>
      }
    >
      {children}
    </AppShell>
  );
}
