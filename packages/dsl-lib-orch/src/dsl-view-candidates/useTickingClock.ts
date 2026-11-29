import { useEffect, useState } from 'react';
import { devWarnOnce } from './devWarn.js';

/** Options of {@link useTickingClock}. */
export interface UseTickingClockOptions {
	/** Tick only while something on screen depends on the passing time (a deadline to count down to, an overrun to count on). No timer exists while false. */
	active: boolean;
	/** Milliseconds between two renders. Default 1000. A value that is not a positive finite number warns once and falls back to the default. */
	intervalMs?: number;
	/** Added to the machine clock, e.g. to move it onto another source's clock. Default 0; a non-finite value warns once and is ignored. */
	offsetMs?: number;
	/** Replaces the clock and the tick (no timer is started): for tests and stories that need a still picture. A non-finite value warns once and is ignored (the real clock is used). */
	nowMs?: number;
}

const DEFAULT_INTERVAL_MS = 1000;

/**
 * @dsl-view-candidate status: incubating
 *
 * "Now" in epoch millis, re-rendered every `intervalMs` while `active`. Pair it with the pure formatters of `etaText.ts`:
 * `formatRemainingText(deadline - now)`. The timer is created when `active` becomes true (or the interval changes) and
 * cleared when it becomes false or the component unmounts. The value is read at render time: it is as fresh as the
 * last render, not a live clock.
 */
export function useTickingClock({ active, intervalMs = DEFAULT_INTERVAL_MS, offsetMs = 0, nowMs }: UseTickingClockOptions): number {
	const [, setTick] = useState(0);

	const intervalOk = typeof intervalMs === 'number' && Number.isFinite(intervalMs) && intervalMs > 0;
	if (!intervalOk) {
		devWarnOnce(() => `useTickingClock: intervalMs must be a positive finite number, received ${String(intervalMs)}; using ${DEFAULT_INTERVAL_MS} ms.`);
	}
	const offsetOk = typeof offsetMs === 'number' && Number.isFinite(offsetMs);
	if (!offsetOk) {
		devWarnOnce(() => `useTickingClock: offsetMs must be a finite number, received ${String(offsetMs)}; using 0.`);
	}
	const period = intervalOk ? intervalMs : DEFAULT_INTERVAL_MS;

	// A given but unusable nowMs is ignored (one warning): the clock then runs as if none had been given.
	const nowOk = nowMs === undefined || (typeof nowMs === 'number' && Number.isFinite(nowMs));
	if (!nowOk) {
		devWarnOnce(() => `useTickingClock: nowMs must be a finite number, received ${String(nowMs)}; using the real clock.`);
	}
	const fixedNow = nowOk ? nowMs : undefined;

	const ticks = active && fixedNow === undefined;
	useEffect(() => {
		if (!ticks) {
			return;
		}
		const id = setInterval(() => setTick(t => t + 1), period);
		return () => clearInterval(id);
	}, [ticks, period]);

	return fixedNow ?? Date.now() + (offsetOk ? offsetMs : 0);
}
