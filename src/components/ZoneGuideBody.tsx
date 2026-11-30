import { ZONE_PATH, zoneProfiles as profiles, type ZoneProfile } from '@/lib/zoneProfiles';
import { buildSowingGuide, cropSlug, guideSeasonYear } from '@/lib/sowingGuide';
import { frostZoneRows } from '@/lib/frostGuide';

const zoneMap = 'https://svensktradgard.se/tradgardsrad/zonkartan/digitala-zonkartan/';

export function ZoneOverviewBody() {
  return <>
    <p className="mb-4 max-w-2xl text-lg leading-relaxed">Sök din adress på Svensk Trädgårds zonkarta. Den visar hur väl träd och buskar klarar vintern på platsen. För grönsaker har jordens värme, nattfrosten och tiden till skörd större betydelse.</p>
    <a className="text-primary underline" href={zoneMap}>Sök din adress i Svensk Trädgårds zonkarta</a>
    <h2 className="mb-4 mt-8 font-serif text-2xl">Odla i zon 1–8</h2>
    <ul className="grid gap-3 sm:grid-cols-2">{profiles.map(profile => <li key={profile.zone}>
      <a href={`${ZONE_PATH}/${profile.zone}`} className="block h-full rounded-xl border bg-card p-4 hover:border-primary">
        <strong className="block font-serif text-xl">Zon {profile.zone}</strong>
        <span className="block">{profile.region}</span>
        <span className="mt-2 block text-sm text-muted-foreground">{profile.places.join(' · ')}</span>
      </a>
    </li>)}</ul>
  </>;
}

export function ZoneGuideBody({ profile, year = guideSeasonYear() }: { profile: ZoneProfile; year?: number }) {
  const frost = frostZoneRows(year).find(row => row.zone === profile.zone)!;
  return <div className="prose max-w-none">
    <p className="text-lg">{profile.description}</p>
    <h2>Platser i zon {profile.zone}</h2>
    <p>{profile.places.join(' och ')} är exempel på lägen i zonen. Kontrollera din egen adress på <a href={zoneMap}>zonkartan</a>.</p>
    <h2>När brukar sista frosten komma?</h2>
    <p>För zon {profile.zone} räknar såkalendern med frost ungefär vecka {frost.lastFrostWeek}, omkring {frost.lastFrostDates} {year}. Det är ett planeringsvärde. Följ nattprognosen där plantorna ska stå innan du planterar ut dem. <a href="/sista-frost">Läs mer om sista vårfrosten.</a></p>
    <h2>Vad kan jag odla i zon {profile.zone}?</h2>
    <p>{profile.advice}</p>
    <h2>Såtider för zon {profile.zone}</h2>
    <div className="overflow-x-auto"><table><caption className="text-left">Förslag ur såkalendern {year}</caption><thead><tr><th>Gröda</th><th>Förodla</th><th>Så ute</th><th>Plantera ut</th></tr></thead><tbody>
      {profile.crops.map(name => {
        const slug = cropSlug(name);
        const row = buildSowingGuide(slug, year)?.rows.find(r => r.zone === profile.zone);
        if (!row) return null;
        return <tr key={slug}><th scope="row"><a href={`/sakalender/${slug}`}>{name}</a></th>
          {(['forodla', 'direktsa', 'planteraUt'] as const).map(step => <td key={step}>{row.steps[step]?.dates || '–'}</td>)}</tr>;
      })}
    </tbody></table></div>
    <p><a href={`/sakalender?zon=${profile.zone}`}>Planera min sådd i zon {profile.zone}</a></p>
    <h2>Växtguider</h2>
    <p><a href="/vaxter/persilja">Persilja</a> · <a href="/vaxter/rodbeta">Rödbeta</a> · <a href="/vaxter/gurka">Gurka</a></p>
    <h2>Källor för zonen</h2>
    <ul>{profile.sources.map(source => <li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul>
  </div>;
}
