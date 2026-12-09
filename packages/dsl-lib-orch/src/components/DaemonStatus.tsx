import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Banner, Card, HorizontalStack, Notice, Text, VerticalStack } from '@wadeck-app/dsl-ui';
import { getErrorMessage } from '../types.js';
import { getApiBase } from '../runtime-config.js';
import { JobLink } from './JobLink.js';
import { PageLink } from './PageLink.js';
import { describeAgo } from '../relative-time.js';

/** The daemon status is re-read this often. */
export const DAEMON_STATUS_REFRESH_MS = 30_000;

/**
 * What GET /api/daemon answers (the daemon's get-daemon-info). Duplicated here on purpose, like the other
 * domain types of this package: dsl-lib-orch has no dependency on orchestrator-cli.
 */
export interface DaemonInfo {
  version: string;
  pid: number;
  port: number;
  startedAt: string;
  uptimeSeconds: number;
  config: {
    supervisedJobs: boolean;
    lateActionWindowMinutes: number;
    autoUpdate: boolean;
    appCore: boolean;
    catchUpInitialDelaySeconds: number;
    catchUpStaggerSeconds: number;
  };
  supervisor: { requested: boolean; active: boolean; note?: string };
  runs: { running: number; supervised: number; followedAgain: number };
  scheduler: { armed: number; desired: number; problems: Array<{ jobId: string; problem: string }> };
}

export interface DaemonStatusProps {
  /** How often the status is read again, in milliseconds (default 30 s). */
  refreshMs?: number;
  /**
   * One line for a dashboard tile: "Supervised, all 8 timers armed", or the problem in warning colour. The details
   * (version, uptime, runs, late-action window) stay on the Jobs page, which the line links to.
   */
  compact?: boolean;
}

const STARTED_AT_FORMAT = new Intl.DateTimeFormat([], { dateStyle: 'medium', timeStyle: 'short' });

/** The server answered, with a refusal worded for the reader (as opposed to not answering at all). */
class DaemonStatusRefusal extends Error {}

type Load =
  | { state: 'loading' }
  | { state: 'ready'; info: DaemonInfo; refreshError?: string }
  | { state: 'error'; message: string };

/** What failed and what to try, from the HTTP answer. */
async function failureMessage(res: Response): Promise<string> {
  if (res.status === 503) {
    return 'The orchestrator daemon is not running, so its status cannot be read. Start it with "orch start", then reload this page.';
  }
  let detail = '';
  try {
    detail = ((await res.json()) as { error?: string }).error ?? '';
  } catch {
    // Not JSON: the status line alone will do.
  }
  return `The server answered HTTP ${res.status}${detail ? ` (${detail})` : ''} when asked for the daemon status. Check "orch logs" for the daemon's side, then reload.`;
}

// A render helper, not a component: one component per file.
function supervisorLines(info: DaemonInfo): React.ReactElement {
  const { supervisor, config } = info;
  if (supervisor.active) {
    const minutes = config.lateActionWindowMinutes;
    return (
      <VerticalStack gap="gap-0.5">
        <Text tone="success" text="Jobs run under a supervisor: they keep running while the daemon restarts or updates." />
        <Text
          tone="muted"
          size="xs"
          text={minutes === 0
            ? 'A run that ended while the daemon was down never retries (late-action window: 0).'
            : `A run that ended while the daemon was down still retries if it ended less than ${minutes} min before it came back.`}
        />
      </VerticalStack>
    );
  }
  if (supervisor.requested) {
    return (
      <Banner variant="warning">
        <VerticalStack gap="gap-0.5">
          <Text text="Jobs run without a supervisor: a daemon restart will stop them." />
          {supervisor.note !== undefined && <Text size="xs" text={supervisor.note} />}
        </VerticalStack>
      </Banner>
    );
  }
  return <Text tone="muted" text="Supervisor: off (supervisedJobs: false in config.yml). A daemon restart stops running jobs." />;
}

// A render helper, not a component: one component per file.
function schedulerLines(info: DaemonInfo): React.ReactElement {
  const { armed, desired, problems } = info.scheduler;
  if (problems.length === 0 && armed === desired) {
    return <Text tone="success" text={`All ${desired} timers armed.`} />;
  }
  return (
    <Banner variant="warning">
      <VerticalStack gap="gap-0.5">
        <Text text={`${armed} of ${desired} timers armed.`} />
        {problems.map(p => (
          <HorizontalStack key={p.jobId} gap="gap-0" align="items-baseline">
            <JobLink jobId={p.jobId} />
            <Text size="xs" text={`: ${p.problem}`} />
          </HorizontalStack>
        ))}
      </VerticalStack>
    </Banner>
  );
}

/** How many jobs with a timer problem the compact line names before "+N more". */
const COMPACT_NAMED_PROBLEMS = 2;

// A render helper, not a component: one component per file.
function compactLines(info: DaemonInfo): React.ReactElement {
  const { supervisor } = info;
  const { armed, desired, problems } = info.scheduler;
  const timersOk = problems.length === 0 && armed === desired;
  if (supervisor.active && timersOk) {
    return (
      <HorizontalStack gap="gap-2" align="items-baseline" wrap>
        <Text tone="success" text={`Supervised, all ${desired} timers armed`} />
        <PageLink path="/">Details</PageLink>
      </HorizontalStack>
    );
  }
  const named = problems.slice(0, COMPACT_NAMED_PROBLEMS);
  const more = problems.length - named.length;
  return (
    <VerticalStack gap="gap-1">
      {supervisor.active && <Text tone="success" text="Supervised" />}
      {!supervisor.active && supervisor.requested && (
        <Banner variant="warning">Not supervised: a daemon restart stops running jobs</Banner>
      )}
      {!supervisor.active && !supervisor.requested && (
        <Banner variant="warning">Supervisor off: a daemon restart stops running jobs</Banner>
      )}
      {timersOk
        ? <Text tone="success" text={`All ${desired} timers armed`} />
        : (
          <Banner variant="warning">
            <HorizontalStack gap="gap-1" align="items-baseline" wrap>
              <Text text={`${armed} of ${desired} timers armed${named.length > 0 ? ':' : ''}`} />
              {named.map((p, i) => (
                <HorizontalStack key={p.jobId} gap="gap-0" align="items-baseline">
                  <JobLink jobId={p.jobId} />
                  {(i < named.length - 1 || more > 0) && <Text text="," />}
                </HorizontalStack>
              ))}
              {more > 0 && <Text text={`+${more} more`} />}
            </HorizontalStack>
          </Banner>
        )}
      <PageLink path="/">Details</PageLink>
    </VerticalStack>
  );
}


/**
 * The daemon itself on one card: its version and since when it is up, whether jobs run under a supervisor
 * (and what the late-action window means), the runs going now, and whether every timer is armed. Read every
 * 30 s; a failed refresh keeps the last answer and says so.
 *
 * @registryCategory composite
 * @registryTags daemon status supervisor version scheduler timers
 */
export function DaemonStatus({ refreshMs = DAEMON_STATUS_REFRESH_MS, compact = false }: DaemonStatusProps): React.ReactElement {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const generation = useRef(0);

  const fetchOnce = useCallback(async (): Promise<void> => {
    const mine = ++generation.current;
    try {
      const res = await fetch(`${getApiBase()}/api/daemon`);
      if (!res.ok) {
        throw new DaemonStatusRefusal(await failureMessage(res));
      }
      const info = (await res.json()) as DaemonInfo;
      if (mine === generation.current) {
        setLoad({ state: 'ready', info });
      }
    } catch (err) {
      if (mine !== generation.current) {
        return;
      }
      const message = err instanceof DaemonStatusRefusal
        ? getErrorMessage(err)
        : `Could not reach the dashboard server (${getErrorMessage(err)}). Check that it is running, then reload this page.`;
      setLoad(prev => (prev.state === 'ready' ? { ...prev, refreshError: message } : { state: 'error', message }));
    }
  }, []);

  useEffect(() => {
    void fetchOnce();
    const timer = setInterval(() => { void fetchOnce(); }, refreshMs);
    return () => {
      generation.current++;
      clearInterval(timer);
    };
  }, [fetchOnce, refreshMs]);

  const padding = compact ? 'sm' : 'md';
  if (load.state === 'loading') {
    return <Card padding={padding}><Text tone="muted" text="Reading the daemon status..." /></Card>;
  }
  if (load.state === 'error') {
    // A danger Banner is announced as an alert; the message says what failed and what to try.
    return <Banner variant="danger">{load.message}</Banner>;
  }

  const { info } = load;
  const refreshError = load.refreshError !== undefined
    ? <Notice variant="warning" label={`The status could not be refreshed: ${load.refreshError}`} />
    : null;
  if (compact) {
    return (
      <Card padding={padding}>
        <VerticalStack gap="gap-1">
          {compactLines(info)}
          {refreshError}
        </VerticalStack>
      </Card>
    );
  }
  const now = Date.now();
  return (
    <Card padding={padding} header={<Text text={`Daemon v${info.version}`} />}>
      <VerticalStack gap="gap-2">
        <Text tone="muted" size="xs" text={`Up since ${STARTED_AT_FORMAT.format(new Date(info.startedAt))} (${describeAgo(info.startedAt, now)})`} />
        {supervisorLines(info)}
        <HorizontalStack gap="gap-0" align="items-baseline" wrap>
          <Text text={`${info.runs.running} running`} />
          <Text tone="muted" text={`, ${info.runs.supervised} supervised, ${info.runs.followedAgain} followed again after the last start`} />
        </HorizontalStack>
        {schedulerLines(info)}
        {refreshError}
      </VerticalStack>
    </Card>
  );
}
