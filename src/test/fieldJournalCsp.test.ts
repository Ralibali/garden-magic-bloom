import { describe, expect, it, vi } from 'vitest';

describe('anteckningarnas schema', () => {
  it('kör ingen dynamisk kod, som säkerhetsregeln på sajten stoppar', async () => {
    const original = globalThis.Function;
    const probe = vi.fn();
    vi.stubGlobal('Function', new Proxy(original, { construct(target, args) { probe(); return Reflect.construct(target, args); } }));
    try {
      const { fieldEntrySchema } = await import('@/lib/fieldJournal');
      fieldEntrySchema.safeParse({});
      expect(probe).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
