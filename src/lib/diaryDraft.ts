export interface DiaryNoteDraft {
  clientId?: string;
  note: string;
  date: string;
}

function draftKey(accountId: string) {
  return `odlingsdagboken:diary-draft:${accountId}`;
}

export function readDiaryDraft(accountId: string): DiaryNoteDraft | null {
  try {
    const raw = sessionStorage.getItem(draftKey(accountId));
    if (!raw) return null;
    const draft = JSON.parse(raw);
    return typeof draft?.note === 'string' && draft.note.trim() && draft.note.length <= 5000 && typeof draft.date === 'string'
      ? {
        clientId: typeof draft.clientId === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(draft.clientId) ? draft.clientId : crypto.randomUUID(),
        note: draft.note,
        date: draft.date,
      }
      : null;
  } catch {
    return null;
  }
}

export function storeDiaryDraft(accountId: string, draft: DiaryNoteDraft | null) {
  try {
    if (draft?.note.trim()) sessionStorage.setItem(draftKey(accountId), JSON.stringify({ clientId: draft.clientId, note: draft.note, date: draft.date }));
    else sessionStorage.removeItem(draftKey(accountId));
  } catch {
    // The open editor remains usable if the browser has disabled storage.
  }
}

export class DiaryNoteConflict extends Error {
  constructor(message = 'Det finns redan en sparad version med annan text eller annat datum. Ditt utkast finns kvar.') {
    super(message);
  }
}
