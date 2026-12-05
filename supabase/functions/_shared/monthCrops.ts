type Crop = { name: string; startWeek: number; endWeek: number };
const activities = ['forodla', 'direktsa', 'planteraUt', 'skorda'] as const;
type Activity = typeof activities[number];
type Groups<T> = Record<Activity, T[]>;

/** Samma gröda kan förekomma flera av månadens ISO-veckor. */
export function monthCrops<T extends Crop>(weeks: Groups<T>[]) {
  function gather(activity: Activity) {
    const unique = new Map<string, T>();
    for (const week of weeks) {
      for (const crop of week[activity]) unique.set(crop.name, crop);
    }
    return [...unique.values()]
      .sort((a, b) => a.startWeek - b.startWeek || a.name.localeCompare(b.name, 'sv'))
      .map(crop => ({ ...crop, weekLabel: crop.startWeek === crop.endWeek
        ? `v.${crop.startWeek}` : `v.${crop.startWeek}–${crop.endWeek}` }));
  }
  return { forodla: gather('forodla'), direktsa: gather('direktsa'), planteraUt: gather('planteraUt'), skorda: gather('skorda') };
}
