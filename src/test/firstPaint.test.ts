import { afterEach, describe, expect, it, vi } from 'vitest';
import { afterFirstPaint, firstPaint, keepFirstPaint } from '@/lib/firstPaint';

describe('första visningen', () => {
  afterEach(() => { window.history.replaceState(null, '', '/'); });

  it('behåller den förrenderade texten på landningssidan men inte efter ett sidbyte', () => {
    window.history.replaceState(null, '', '/sakalender/tomat');
    const root = document.createElement('div');
    root.innerHTML = '<main id="main-content"><h1>När ska man så tomater?</h1></main>';
    keepFirstPaint(root);
    expect(firstPaint()).toContain('När ska man så tomater?');
    window.history.replaceState(null, '', '/login');
    expect(firstPaint()).toBe('');
  });

  it('visar laddskärmen när sidan saknar förrenderad text', () => {
    keepFirstPaint(document.createElement('div'));
    expect(firstPaint()).toBe('');
  });

  it('väntar på första visningen, startar en gång och startar direkt när färdig text saknas', () => {
    vi.useFakeTimers();
    let notify = () => {};
    class Observer {
      static supportedEntryTypes = ['paint'];
      constructor(callback: (list: { getEntriesByName: () => unknown[] }) => void) { notify = () => callback({ getEntriesByName: () => [{}] }); }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('PerformanceObserver', Observer);
    try {
      const root = document.createElement('div');
      const direct = vi.fn();
      afterFirstPaint(root, direct);
      expect(direct).toHaveBeenCalledTimes(1);

      root.innerHTML = '<main id="main-content"></main>';
      const start = vi.fn();
      afterFirstPaint(root, start);
      vi.advanceTimersByTime(1000);
      expect(start).not.toHaveBeenCalled();
      notify();
      vi.advanceTimersByTime(2000);
      expect(start).toHaveBeenCalledTimes(1);

      const fallback = vi.fn();
      afterFirstPaint(root, fallback);
      vi.advanceTimersByTime(1500);
      expect(fallback).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
