import { afterEach, describe, expect, it } from 'vitest';
import { firstPaint, keepFirstPaint } from '@/lib/firstPaint';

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
});
