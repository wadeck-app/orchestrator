import fs from 'node:fs';
import path from 'node:path';
import { getErrorMessage } from './fsUtil.js';

/**
 * Is the auto-update failing? The updater is a detached process with stdio ignored, so the only trace of a failed
 * attempt is a line in <configDir>/logs/<YYYY-MM-DD>.ndjson (appendLog of @wadeck-app/shared-updater, UTC day).
 * A Mac logged the same "update aborted" line 35 times in 20 hours (2026-12-01) and nothing else showed it.
 *
 * The wording below is quoted from the updater (src/updater/entry.ts) and from shared-updater's
 * strategies/without-daemon.js, recovery.js and staged.js; a change there has to change it here
 * (test/update-failures.test.js pins the real "update aborted" line).
 */

const PKG_NAME = '@wadeck-app/orchestrator-cli';
/** The most of one log file read: the tail, so a big log costs the same as a small one. */
export const MAX_TAIL_BYTES = 256 * 1024;
/** Days read, today (UTC) included. */
const DAYS_READ = 2;
const MAX_REASON_LENGTH = 200;
const DEFAULT_FIX = 'orch cli update';

/** Level error lines that end an attempt badly. entry.ts: "update aborted"; without-daemon.js: "abandoned", "broken install", "RESTORE FAILED", ", restoring"; recovery.js: "REPAIR FAILED". */
const ERROR_MARKERS = [' update aborted:', ' abandoned:', ' left a broken install:', ' RESTORE FAILED', ' REPAIR FAILED', ', restoring ', ', putting '];
/** A warn line that is a failed attempt too: without-daemon.js "version fetch failed: <err>" (registry unreachable). */
const FETCH_FAILED = ' version fetch failed:';
/** Lines that end a streak: without-daemon.js "is up to date (v)" and "updated to v"; recovery.js "repaired: v is installed again". */
const SUCCESS_MARKERS = [' is up to date (', ' updated to ', ' repaired: '];

export interface UpdateFailures {
  failing: boolean;
  /** ISO time of the first failure of the streak. */
  since: string | null;
  /** ISO time of the last one. */
  lastAt: string | null;
  attempts: number;
  /** True when the streak reaches the start of what was read: the real count is higher. */
  atLeast: boolean;
  reason: string | null;
  fix: string | null;
  /** Logs that exist and could not be read: never skipped silently. */
  unreadable: Array<{ path: string; cause: string }>;
}

export interface ReadUpdateFailuresOptions {
  configDir: string;
  now: Date;
  /** Test seam: reads the last `max` bytes of a file. Throws ENOENT when the file is absent. */
  readTail?: (file: string, max: number) => TailRead;
}

export interface TailRead {
  text: string;
  /** The file was longer than `max`: the first (partial) line was dropped. */
  truncated: boolean;
}

export function readTailOf(file: string, max: number): TailRead {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - max);
    const buf = Buffer.alloc(size - start);
    let read = 0;
    while (read < buf.length) {
      const n = fs.readSync(fd, buf, read, buf.length - read, start + read);
      if (n === 0) {
        break;
      }
      read += n;
    }
    let text = buf.subarray(0, read).toString('utf8');
    if (start > 0) {
      // The cut falls inside a line (maybe inside a character): drop up to the first line break.
      const nl = text.indexOf('\n');
      text = nl === -1 ? '' : text.slice(nl + 1);
    }
    return { text, truncated: start > 0 };
  } finally {
    fs.closeSync(fd);
  }
}

type Kind = 'failure' | 'success';

interface Entry { kind: Kind; ts: string; msg: string }

function classify(level: unknown, msg: string): Kind | null {
  if (!msg.startsWith(PKG_NAME)) {
    return null;
  }
  const rest = msg.slice(PKG_NAME.length);
  if (level === 'error' && ERROR_MARKERS.some((m) => rest.includes(m))) {
    return 'failure';
  }
  if (level === 'warn' && rest.startsWith(FETCH_FAILED)) {
    return 'failure';
  }
  if (level !== 'error' && SUCCESS_MARKERS.some((m) => rest.includes(m))) {
    return 'success';
  }
  return null;
}

function parseEntries(text: string): Entry[] {
  const entries: Entry[] = [];
  for (const raw of text.split('\n')) {
    if (raw === '') {
      continue;
    }
    let obj: unknown;
    try {
      obj = JSON.parse(raw);
    } catch {
      continue;
    }
    if (typeof obj !== 'object' || obj === null) {
      continue;
    }
    const rec = obj as { ts?: unknown; level?: unknown; msg?: unknown };
    if (typeof rec.msg !== 'string' || typeof rec.ts !== 'string') {
      continue;
    }
    const kind = classify(rec.level, rec.msg);
    if (kind !== null) {
      entries.push({ kind, ts: rec.ts, msg: rec.msg });
    }
  }
  return entries;
}

/** The first sentence of what the updater said, without its package prefix and "update aborted:" lead. */
function reasonOf(msg: string): string {
  let text = msg.slice(PKG_NAME.length).trim().replace(/^update aborted:\s*/, '');
  // A sentence ends at ". " (a dot inside "ENOENT." followed by text), not at a dot inside a version or a path.
  const end = text.search(/\.\s/);
  if (end !== -1) {
    text = text.slice(0, end);
  }
  text = text.replace(/\.$/, '');
  return text.length > MAX_REASON_LENGTH ? `${text.slice(0, MAX_REASON_LENGTH - 3)}...` : text;
}

/** "Repair with: <cmd>" (entry.ts) or "Fix manually: <cmd>" (without-daemon.js, recovery.js), else `orch cli update`. */
function fixOf(msg: string): string {
  const m = /(?:Repair with|Fix manually):\s*(.+?)\s*$/.exec(msg);
  return m ? m[1]! : DEFAULT_FIX;
}

export function readUpdateFailures(opts: ReadUpdateFailuresOptions): UpdateFailures {
  const readTail = opts.readTail ?? readTailOf;
  const unreadable: UpdateFailures['unreadable'] = [];
  const entries: Entry[] = [];
  let truncated = false;
  for (let back = DAYS_READ - 1; back >= 0; back--) {
    const day = new Date(opts.now.getTime() - back * 86_400_000).toISOString().slice(0, 10);
    const file = path.join(opts.configDir, 'logs', `${day}.ndjson`);
    try {
      const tail = readTail(file, MAX_TAIL_BYTES);
      truncated ||= tail.truncated;
      entries.push(...parseEntries(tail.text));
    } catch (e) {
      // No log for that day is normal; anything else is a log that exists and cannot be read.
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        unreadable.push({ path: file, cause: getErrorMessage(e) });
      }
    }
  }
  const none: UpdateFailures = {
    failing: false, since: null, lastAt: null, attempts: 0, atLeast: false, reason: null, fix: null, unreadable,
  };
  let start = entries.length;
  while (start > 0 && entries[start - 1]!.kind === 'failure') {
    start--;
  }
  const streak = entries.slice(start);
  if (streak.length === 0) {
    return none;
  }
  const last = streak[streak.length - 1]!;
  return {
    failing: true,
    since: streak[0]!.ts,
    lastAt: last.ts,
    attempts: streak.length,
    // The streak starts at the first line kept and the tail cut the file: the real count is higher. (A streak older than the two days read is not seen either.)
    atLeast: start === 0 && truncated,
    reason: reasonOf(last.msg),
    fix: fixOf(last.msg),
    unreadable,
  };
}

const pad = (n: number): string => String(n).padStart(2, '0');
const hm = (d: Date): string => `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}Z`;
const ymd = (d: Date): string => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** The lines `orch status` prints (the one place that words them): none when the auto-update is not failing and every log was readable. */
export function describeUpdateFailures(r: UpdateFailures): string[] {
  const lines = r.unreadable.map((u) => `auto-update: cannot read its log ${u.path}: ${u.cause}`);
  if (r.failing && r.since !== null && r.lastAt !== null) {
    const since = new Date(r.since);
    const last = new Date(r.lastAt);
    const lastText = ymd(since) === ymd(last) ? hm(last) : `${ymd(last)} ${hm(last)}`;
    const count = `${r.attempts}${r.atLeast ? '+' : ''} attempt${r.attempts === 1 ? '' : 's'}`;
    lines.push(`auto-update: FAILING since ${ymd(since)} ${hm(since)} (${count}, last ${lastText}): ${r.reason}. Fix: ${r.fix}`);
  }
  return lines;
}
