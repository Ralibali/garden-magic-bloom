import { useSearchParams } from 'react-router-dom';
import { calendarYear, guideSeasonYear } from '../../supabase/functions/_shared/calendarYear';

export function calendarHref(path: string, year: number, defaultYear = guideSeasonYear()) {
  return year === defaultYear ? path : `${path}?ar=${year}`;
}

export function useCalendarYear() {
  const [params, setParams] = useSearchParams();
  const year = calendarYear(params.get('ar'));
  const season = guideSeasonYear();
  const years = [...new Set([season - 1, season, season + 1, year])].sort((a, b) => a - b);
  const setYear = (selected: number) => {
    const next = new URLSearchParams(params);
    if (selected === season) next.delete('ar');
    else next.set('ar', String(selected));
    setParams(next, { preventScrollReset: true });
  };
  return { year, years, setYear };
}
