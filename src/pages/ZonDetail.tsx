import { ZONE_PATH, zoneProfiles } from '@/lib/zoneProfiles';
import { Link, useParams } from 'react-router-dom';
import { Seo } from '@/hooks/useSeo';
import PublicLayout from '@/components/PublicLayout';
import PublicNotFound from '@/components/PublicNotFound';
import { ZoneGuideBody } from '@/components/ZoneGuideBody';

export default function ZonDetail() {
  const { slug } = useParams();
  const profile = zoneProfiles.find(row => String(row.zone) === slug);
  if (!profile) return <PublicNotFound path={`${ZONE_PATH}/${slug}`} title="Zonguiden hittades inte" description="Välj en odlingszon från 1 till 8." backTo={ZONE_PATH} backLabel="Alla odlingszoner" />;
  const heading = `Odla i zon ${profile.zone} – ${profile.region}`;
  return <PublicLayout>
    <Seo title={heading} path={`${ZONE_PATH}/${profile.zone}`} description={profile.description} />
    <article className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
      <Link className="text-primary underline" to={ZONE_PATH}>Alla odlingszoner</Link>
      <h1 className="mb-6 mt-4 font-serif text-4xl sm:text-5xl">{heading}</h1>
      <ZoneGuideBody profile={profile} />
    </article>
  </PublicLayout>;
}
