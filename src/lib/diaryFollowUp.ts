const followUpPrefix = 'diary-follow-up:';

export interface DiaryFollowUp {
  eventId: string;
  title: string;
}

export function readDiaryFollowUp(value: unknown): DiaryFollowUp | null {
  if (!value || typeof value !== 'object' || !('eventId' in value) || !('title' in value)) return null;
  if (typeof value.eventId !== 'string' || !value.eventId || value.eventId.length > 160) return null;
  if (typeof value.title !== 'string' || !value.title.trim()) return null;
  return { eventId: value.eventId, title: value.title.trim() };
}

export function diaryFollowUpSource(eventId: string) {
  return followUpPrefix + eventId;
}

export function reminderDestination(reminder: { source_action_id?: string }) {
  const source = reminder.source_action_id;
  const eventId = typeof source === 'string' && source.startsWith(followUpPrefix) && source.slice(followUpPrefix.length);
  if (eventId) return { actionPath: '/app/timeline', actionLabel: 'Visa i dagboken', diaryEventId: eventId };
  return { actionPath: '/app/reminders', actionLabel: 'Öppna påminnelser' };
}
