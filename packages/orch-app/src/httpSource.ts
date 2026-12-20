import type { Fetcher, SourceType } from '@wadeck-app/dsl-renderer';

// The `$type: http` source of this host, the same entry the app-core shell reads (url without a method, params, poll,
// strictParams), so a page written for the module also runs in this standalone app. Not supported here: `cache` (accepted,
// ignored: every load requests) and `pollWhen` (not part of the type).
const POLL = /^(\d+)(s|m)$/;

export function pollMs(poll: unknown): number | undefined {
  if (poll === undefined) {
    return undefined;
  }
  const m = typeof poll === 'string' ? POLL.exec(poll) : null;
  if (m === null) {
    throw new Error(`http source: poll "${String(poll)}" is not like "5s" or "1m"`);
  }
  return Number(m[1]) * (m[2] === 'm' ? 60_000 : 1000);
}

/**
 * Fills `{name}` (path or query) and `{name?}` (query value only: the whole `key=value` pair goes when the value is empty) from
 * `params`; a param no placeholder uses is appended as `?name=value`, an empty one is skipped. Throws, naming it, when a
 * required `{name}` has no value.
 */
export function buildUrl(url: string, params: Readonly<Record<string, string>>): string {
  const used = new Set<string>();
  let out = url.replace(/([?&])([^=&{}]+)=\{(\w+)\?\}/g, (_all, sep: string, key: string, name: string) => {
    used.add(name);
    const value = params[name];
    return value === undefined || value === '' ? sep : `${sep}${key}=${encodeURIComponent(value)}`;
  });
  out = out.replace(/\{(\w+)\}/g, (_all, name: string) => {
    used.add(name);
    const value = params[name];
    if (value === undefined || value === '') {
      throw new Error(`http source: {${name}} has no value in "${url}" (params: ${Object.keys(params).join(', ') || 'none'})`);
    }
    return encodeURIComponent(value);
  });
  // `?&` and a dangling separator left by dropped optional pairs.
  out = out.replace(/\?&/, '?').replace(/&&/g, '&').replace(/[?&]$/, '');
  const extra = Object.entries(params).filter(([name, value]) => !used.has(name) && value !== '');
  if (extra.length === 0) {
    return out;
  }
  const query = extra.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join('&');
  return `${out}${out.includes('?') ? '&' : '?'}${query}`;
}

export function createHttpSourceType(fetcher: Fetcher): SourceType {
  return {
    specKeys: ['url', 'poll', 'cache', 'strictParams'],
    validate(name, spec) {
      const problems = [];
      if (typeof spec['url'] !== 'string' || spec['url'] === '') {
        problems.push({ message: `${name}: \`url\` is required (a path such as /api/jobs/{id})` });
      } else if (/^[A-Z]+\s/.test(spec['url'])) {
        problems.push({ message: `${name}: \`url\` has no method (a source only reads): write the path alone` });
      }
      try {
        pollMs(spec['poll']);
      } catch (e) {
        problems.push({ message: `${name}: ${(e as Error).message}` });
      }
      return problems;
    },
    typeOf: () => ({ typeExpr: 'unknown' }),
    subscribe(spec, params, emit) {
      const url = String(spec['url']);
      const every = pollMs(spec['poll']);
      let live = true;
      let timer: ReturnType<typeof setInterval> | undefined;
      const load = (): void => {
        let target: string;
        try {
          target = buildUrl(url, params);
        } catch (e) {
          // A required value is missing: with strictParams that is an error on the page, without it the source is not requested.
          if (spec['strictParams'] === true) {
            emit.error(e);
          } else {
            console.warn(`[httpSource] ${(e as Error).message}; the source is not requested.`);
          }
          return;
        }
        emit.loading();
        fetcher(target).then(
          data => { if (live) { emit.data(data); } },
          (error: unknown) => { if (live) { emit.error(error); } },
        );
      };
      load();
      if (every !== undefined) {
        // Paused while the tab is hidden, one reload when it is back.
        timer = setInterval(() => { if (document.visibilityState !== 'hidden') { load(); } }, every);
        document.addEventListener('visibilitychange', onVisible);
      }
      function onVisible(): void {
        if (document.visibilityState === 'visible') {
          load();
        }
      }
      return () => {
        live = false;
        if (timer !== undefined) {
          clearInterval(timer);
        }
        document.removeEventListener('visibilitychange', onVisible);
      };
    },
  };
}
