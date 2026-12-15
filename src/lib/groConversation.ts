import { parseGroWeather, type GroMessage } from '@/lib/groWeather';

export type GroConversationMessage = GroMessage & { interrupted?: boolean };

const KEY_PREFIX = 'odlingsdagboken:gro-conversation:';
const MAX_MESSAGES = 40;
const MAX_CONTENT = 20_000;

const key = (accountId: string) => `${KEY_PREFIX}${accountId}`;

/** Restores the conversation after a reload in the same tab. Pictures are left out: they are too large for session storage. */
export function readGroConversation(accountId: string): GroConversationMessage[] {
  try {
    const raw = sessionStorage.getItem(key(accountId));
    const stored: unknown = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(stored)) return [];
    const messages: GroConversationMessage[] = [];
    for (const item of stored.slice(-MAX_MESSAGES)) {
      if (!item || typeof item !== 'object') continue;
      const { id, role, content, interrupted, weather } = item as Record<string, unknown>;
      if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || content.length > MAX_CONTENT) continue;
      if (!content.trim() && role === 'user') continue;
      const parsedWeather = role === 'assistant' && weather !== undefined ? parseGroWeather(weather) : null;
      messages.push({
        ...(typeof id === 'string' && id.length <= 64 ? { id } : {}),
        role,
        content,
        ...(interrupted === true ? { interrupted: true } : {}),
        ...(parsedWeather ? { weather: parsedWeather } : {}),
      });
    }
    return messages;
  } catch {
    return [];
  }
}

export function storeGroConversation(accountId: string, messages: readonly GroConversationMessage[]) {
  try {
    const kept = messages
      .filter(message => message.content.trim() || message.weather)
      .slice(-MAX_MESSAGES)
      .map(({ id, role, content, interrupted, weather }) => ({ id, role, content: content.slice(0, MAX_CONTENT), ...(interrupted ? { interrupted } : {}), ...(weather ? { weather } : {}) }));
    if (kept.length) sessionStorage.setItem(key(accountId), JSON.stringify(kept));
    else sessionStorage.removeItem(key(accountId));
  } catch {
    // The conversation still works for this visit if the browser blocks storage.
  }
}

/** Called on sign-out so the next person in this tab cannot reopen the conversation. */
export function clearGroConversations() {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const name = sessionStorage.key(index);
      if (name?.startsWith(KEY_PREFIX)) sessionStorage.removeItem(name);
    }
  } catch {
    // Nothing is stored if storage is blocked.
  }
}
