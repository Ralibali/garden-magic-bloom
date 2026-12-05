/** Från november är nästa odlingssäsong förvald. */
export function guideSeasonYear(date = new Date()): number {
  return date.getFullYear() + (date.getMonth() >= 10 ? 1 : 0);
}

export function calendarYear(value: string | null, date = new Date()): number {
  return value && /^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= 2100
    ? Number(value)
    : guideSeasonYear(date);
}
