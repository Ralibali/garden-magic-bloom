import { getMonthActivities, type CalendarActivity } from '@/lib/calendarMonth';
import { cropSlug, SATIDER_PATH } from '@/lib/guideRoutes';
import { MONTH_NAMES_SV, MONTH_NAMES_TITLE } from '@/lib/seoData';

const STEPS: [CalendarActivity, string][] = [['forodla', 'Förodla inne'], ['direktsa', 'Så ute'], ['planteraUt', 'Plantera ut']];

/** Hela årets sådder för en zon. Samma innehåll i webbläsaren och i den förrenderade sidan. */
export function YearCalendar({ zone }: { zone: number }) {
  return <section aria-labelledby="hela-aret">
    <h2 id="hela-aret" className="mb-2 font-serif text-2xl">Hela året i zon {zone}</h2>
    <p className="mb-5 text-muted-foreground">Veckorna visar när perioden börjar och slutar. Följ jorden och nattprognosen där du odlar.</p>
    <div className="grid gap-4 sm:grid-cols-2">{MONTH_NAMES_SV.map((slug, i) => {
      const month = getMonthActivities(i + 1, zone);
      const steps = STEPS.filter(([key]) => month[key].length);
      return <section key={slug} className="rounded-2xl border border-border/60 bg-card/60 p-5">
        <h3 className="mb-2 font-serif text-xl"><a href={`/odlingskalender/${slug}`} className="hover:underline">{MONTH_NAMES_TITLE[i]}</a></h3>
        {steps.length ? <dl className="space-y-2 text-sm">{steps.map(([key, label]) => <div key={key}>
          <dt className="font-medium">{label}</dt>
          <dd>{month[key].map((crop, n) => <span key={crop.name}>{n > 0 && ', '}<a href={`${SATIDER_PATH}/${cropSlug(crop.name)}`} className="text-primary hover:underline">{crop.name.toLocaleLowerCase('sv')}</a> ({crop.weekLabel})</span>)}</dd>
        </div>)}</dl> : <p className="text-sm text-muted-foreground">Inget att så den här månaden. Gå igenom fröerna och planera bäddarna.</p>}
      </section>;
    })}</div>
  </section>;
}
