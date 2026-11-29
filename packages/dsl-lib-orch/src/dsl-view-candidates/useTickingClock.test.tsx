import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetDevWarnings } from './devWarn.js';
import { useTickingClock } from './useTickingClock.js';

const T0 = new Date('2026-01-01T00:00:00Z').getTime();

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(T0);
	resetDevWarnings();
});

afterEach(() => {
	// Restores its spies itself, so it does not depend on the runner config: a console spy would otherwise keep counting in the next test.
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe('useTickingClock', () => {
	it('returns the current time and advances it once per second by default', () => {
		const { result } = renderHook(() => useTickingClock({ active: true }));
		expect(result.current).toBe(T0);
		act(() => {
			vi.advanceTimersByTime(999);
		});
		expect(result.current).toBe(T0);
		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(result.current).toBe(T0 + 1000);
		act(() => {
			vi.advanceTimersByTime(3000);
		});
		expect(result.current).toBe(T0 + 4000);
	});

	it('honours the interval', () => {
		const { result } = renderHook(() => useTickingClock({ active: true, intervalMs: 5000 }));
		act(() => {
			vi.advanceTimersByTime(4999);
		});
		expect(result.current).toBe(T0);
		act(() => {
			vi.advanceTimersByTime(1);
		});
		expect(result.current).toBe(T0 + 5000);
	});

	it('adds the offset to the clock', () => {
		const { result } = renderHook(() => useTickingClock({ active: true, offsetMs: -2500 }));
		expect(result.current).toBe(T0 - 2500);
		act(() => {
			vi.advanceTimersByTime(1000);
		});
		expect(result.current).toBe(T0 - 1500);
	});

	it('starts no timer while inactive, and re-renders nothing', () => {
		let renders = 0;
		const { result } = renderHook(() => {
			renders++;
			return useTickingClock({ active: false });
		});
		expect(vi.getTimerCount()).toBe(0);
		const before = renders;
		act(() => {
			vi.advanceTimersByTime(10_000);
		});
		expect(renders).toBe(before);
		expect(result.current).toBe(T0);
	});

	it('starts when it becomes active and stops when it becomes inactive', () => {
		const { rerender, result } = renderHook(({ active }) => useTickingClock({ active }), { initialProps: { active: false } });
		expect(vi.getTimerCount()).toBe(0);
		rerender({ active: true });
		expect(vi.getTimerCount()).toBe(1);
		act(() => {
			vi.advanceTimersByTime(2000);
		});
		expect(result.current).toBe(T0 + 2000);
		rerender({ active: false });
		expect(vi.getTimerCount()).toBe(0);
	});

	it('clears its timer on unmount', () => {
		const { unmount } = renderHook(() => useTickingClock({ active: true }));
		expect(vi.getTimerCount()).toBe(1);
		unmount();
		expect(vi.getTimerCount()).toBe(0);
	});

	it('replaces the timer, not adds one, when the interval changes', () => {
		const { rerender } = renderHook(({ intervalMs }) => useTickingClock({ active: true, intervalMs }), { initialProps: { intervalMs: 1000 } });
		rerender({ intervalMs: 250 });
		expect(vi.getTimerCount()).toBe(1);
	});

	it('a fixed nowMs replaces the clock and the tick, so tests and snapshots stay still', () => {
		const { result } = renderHook(() => useTickingClock({ active: true, nowMs: 42 }));
		expect(vi.getTimerCount()).toBe(0);
		expect(result.current).toBe(42);
	});

	it.each([0, -1, NaN, Infinity, 'fast'])('falls back to one second for the interval %s, with one warning', bad => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { result, rerender } = renderHook(() => useTickingClock({ active: true, intervalMs: bad as number }));
		rerender();
		act(() => {
			vi.advanceTimersByTime(1000);
		});
		expect(result.current).toBe(T0 + 1000);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('useTickingClock');
	});

	it.each([NaN, Infinity, -Infinity, 'soon'])('ignores a nowMs of %s with one warning and keeps the real clock ticking', bad => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { result, rerender } = renderHook(() => useTickingClock({ active: true, nowMs: bad as number }));
		rerender();
		expect(result.current).toBe(T0);
		expect(vi.getTimerCount()).toBe(1);
		act(() => {
			vi.advanceTimersByTime(1000);
		});
		expect(result.current).toBe(T0 + 1000);
		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0]![0])).toContain('nowMs');
	});

	it('ignores a non-finite offset with one warning', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const { result } = renderHook(() => useTickingClock({ active: false, offsetMs: NaN }));
		expect(result.current).toBe(T0);
		expect(warn).toHaveBeenCalledTimes(1);
	});
});
