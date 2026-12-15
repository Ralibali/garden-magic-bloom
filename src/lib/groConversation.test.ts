import { beforeEach, describe, expect, it } from 'vitest';
import { clearGroConversations, readGroConversation, storeGroConversation } from './groConversation';

beforeEach(() => sessionStorage.clear());

describe('saved Gro conversation', () => {
  it('keeps text and the unfinished mark, but leaves pictures and empty answers out', () => {
    storeGroConversation('a', [
      { id: 'q1', role: 'user', content: 'Vad ser du?', images: ['data:image/jpeg;base64,abc'] },
      { id: 'r1', role: 'assistant', content: 'Bladlöss', interrupted: true },
      { id: 'r2', role: 'assistant', content: '' },
    ]);
    expect(readGroConversation('a')).toEqual([
      { id: 'q1', role: 'user', content: 'Vad ser du?' },
      { id: 'r1', role: 'assistant', content: 'Bladlöss', interrupted: true },
    ]);
    expect(readGroConversation('b')).toEqual([]);
  });

  it('ignores damaged or foreign data', () => {
    sessionStorage.setItem('odlingsdagboken:gro-conversation:a', JSON.stringify([{ role: 'system', content: 'x' }, { role: 'user', content: 5 }, 'text', { role: 'assistant', content: 'Ok', weather: { bad: true } }]));
    expect(readGroConversation('a')).toEqual([{ role: 'assistant', content: 'Ok' }]);
    sessionStorage.setItem('odlingsdagboken:gro-conversation:a', '{not json');
    expect(readGroConversation('a')).toEqual([]);
  });

  it('removes every saved conversation on sign-out and nothing else', () => {
    storeGroConversation('a', [{ role: 'user', content: 'Hej' }]);
    storeGroConversation('b', [{ role: 'user', content: 'Hallå' }]);
    sessionStorage.setItem('_sid', 'keep');
    clearGroConversations();
    expect(readGroConversation('a')).toEqual([]);
    expect(readGroConversation('b')).toEqual([]);
    expect(sessionStorage.getItem('_sid')).toBe('keep');
  });
});
