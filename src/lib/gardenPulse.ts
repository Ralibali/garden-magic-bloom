import { reminderDestination } from '@/lib/diaryFollowUp';
/**
 * Garden Pulse — groups existing gardenToday actions into
 * IDAG / DEN HÄR VECKAN / SAKER SOM ÄR SENA.
 *
 * No new tables. Reads sowings, beds, reminders, my_plants, weather.
 * Week-ahead reminders are included even when gardenToday ignores future dates.
 */

import { getGardenContext, type GardenContext } from '@/lib/gardenContext';
import {
  addDaysToDateKey,
  buildGardenActions,
  GardenAction,
  GardenActionState,
  GardenReminder,
  localDateKey,
  visibleGardenActions,
  type GardenActionKind,
  type PulseWhy,
} from '@/lib/gardenToday';

export type PulseBucket = 'late' | 'today' | 'week';

export interface PulseItem {
  id: string;
  title: string;
  description: string;
  bucket: PulseBucket;
  kind: GardenActionKind;
  actionPath: string;
  actionLabel: string;
  groPrompt: string;
  reminderType: GardenAction['reminderType'];
  sourceReminderId?: string;
  diaryEventId?: string;
  sourceSowingId?: string;
  sourceBedId?: string;
  why: PulseWhy;
}

export interface GardenPulseInput {
  reminders?: GardenReminder[];
  sowings?: any[];
  overduePlants?: any[];
  beds?: any[];
  weather?: any;
  rainData?: { dryDays: number; totalPrecipitation: number } | null;
  climateZone: number;
  actionState?: Record<string, GardenActionState>;
  today?: string;
}

export interface GardenPulseResult {
  late: PulseItem[];
  today: PulseItem[];
  week: PulseItem[];
  empty: boolean;
  context: GardenContext;
}

function daysUntil(dateString: string, today: string) {
  const [ty, tm, td] = dateString.split('-').map(Number);
  const [oy, om, od] = today.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(oy, om - 1, od)) / 86400000);
}

function actionToItem(action: GardenAction, bucket: PulseBucket): PulseItem {
  return {
    id: action.id,
    title: action.title,
    description: action.description,
    bucket,
    kind: action.kind,
    actionPath: action.actionPath,
    actionLabel: action.actionLabel,
    groPrompt: action.groPrompt,
    reminderType: action.reminderType,
    sourceReminderId: action.sourceReminderId,
    diaryEventId: action.diaryEventId,
    sourceSowingId: action.sourceSowingId,
    sourceBedId: action.sourceBedId,
    why: action.why || 'inference',
  };
}

function upcomingWeekActions(reminders: GardenReminder[], today: string): GardenAction[] {
  const weekEnd = addDaysToDateKey(today, 6);
  return reminders
    .filter((reminder) => !reminder.done && reminder.date > today && reminder.date <= weekEnd)
    .map((reminder) => {
      const inDays = daysUntil(reminder.date, today);
      return {
        id: `reminder-${reminder.id}`,
        title: reminder.title,
        description: inDays === 1 ? 'Planerad till imorgon.' : `Planerad om ${inDays} dagar.`,
        priority: 'soon' as const,
        kind: 'reminder' as const,
        ...reminderDestination(reminder),
        groPrompt: `Hjälp mig förbereda uppgiften "${reminder.title}" som är planerad ${reminder.date}.`,
        reminderType: reminder.type,
        sourceReminderId: reminder.id,
        sourceSowingId: reminder.sowing_id,
        sourceBedId: reminder.bed_id,
        why: 'user_data' as const,
      };
    });
}

export function groupPulseBuckets(
  actions: GardenAction[],
): Pick<GardenPulseResult, 'late' | 'today' | 'week'> {
  const late: PulseItem[] = [];
  const todayItems: PulseItem[] = [];
  const week: PulseItem[] = [];
  const seen = new Set<string>();

  for (const action of actions) {
    if (seen.has(action.id)) continue;
    seen.add(action.id);
    if (action.priority === 'urgent' && (action.kind === 'reminder' || (action.kind === 'watering' && action.why !== 'weather'))) {
      late.push(actionToItem(action, 'late'));
    } else if (action.priority === 'today' || action.priority === 'urgent') {
      todayItems.push(actionToItem(action, 'today'));
    } else {
      week.push(actionToItem(action, 'week'));
    }
  }

  return { late, today: todayItems, week };
}

function isWeatherKind(kind: GardenActionKind) {
  return kind === 'weather' || kind === 'frost';
}

function openMeteoDrivesGardenToday(input: GardenPulseInput) {
  return Boolean(input.weather) || Boolean(input.rainData);
}

export function buildGardenPulse(input: GardenPulseInput): GardenPulseResult {
  const today = input.today || localDateKey();
  const reminders = input.reminders || [];
  const generated = buildGardenActions({
    reminders,
    sowings: input.sowings,
    overduePlants: input.overduePlants,
    beds: input.beds,
    weather: input.weather,
    rainData: input.rainData,
    climateZone: input.climateZone,
    today,
  });
  const honest = generated.filter((action) => {
    if (action.kind === 'start') return false;
    if (isWeatherKind(action.kind) && !openMeteoDrivesGardenToday(input)) return false;
    return true;
  });
  const visible = visibleGardenActions(honest, input.actionState, today);
  const alreadyCovered = new Set(
    visible.map((action) => action.sourceReminderId).filter(Boolean) as string[],
  );
  const upcoming = upcomingWeekActions(reminders, today).filter((action) => {
    if (!action.sourceReminderId) return true;
    if (alreadyCovered.has(action.sourceReminderId)) return false;
    return true;
  });
  const buckets = groupPulseBuckets(visibleGardenActions([...visible, ...upcoming], input.actionState, today));
  const empty = buckets.late.length + buckets.today.length + buckets.week.length === 0;
  const context = getGardenContext({
    scope: 'TODAY',
    today,
    climateZone: input.climateZone,
    beds: input.beds,
    sowings: input.sowings,
    reminders,
  });
  return { ...buckets, empty, context };
}

/** A sowing reference does not make a task a harvest. */
export function getPulseLogTarget(item: Pick<PulseItem, 'kind' | 'sourceSowingId' | 'sourceBedId' | 'actionPath' | 'diaryEventId'>, sowings: { id: string; variety: string; bed_id?: string | null }[]) {
  if (item.diaryEventId) return { path: '/app/timeline', state: { openEditor: true } };
  if (item.kind !== 'harvest') return { path: item.actionPath, state: undefined };
  const sowing = sowings.find(candidate => candidate.id === item.sourceSowingId);
  return {
    path: '/app/harvests',
    state: sowing ? { prefill: { sowing_id: sowing.id, bed_id: sowing.bed_id || item.sourceBedId, variety: sowing.variety } } : undefined,
  };
}
