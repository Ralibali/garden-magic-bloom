import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('webbens typsnitt', () => {
  it('byter inte typsnitt efter första visningen och hämtar bara det som används', () => {
    expect(readFileSync('public/fonts/juice-fonts.css', 'utf8')).not.toContain('font-display: swap');
    expect(readFileSync('index.html', 'utf8')).not.toContain('site-fonts.css');
  });
});
