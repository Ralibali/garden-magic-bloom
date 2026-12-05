import { ZONE_DESCRIPTION, ZONE_HEADING, ZONE_PATH } from '@/lib/zoneProfiles';
import { Seo } from '@/hooks/useSeo';
import PublicLayout from '@/components/PublicLayout';
import { ZoneOverviewBody } from '@/components/ZoneGuideBody';

export default function ZonerIndex() {
  return <PublicLayout>
    <Seo title={ZONE_HEADING + ' Sveriges odlingszoner 1–8'} description={ZONE_DESCRIPTION} path={ZONE_PATH} />
    <article className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
      <h1 className="mb-5 font-serif text-4xl sm:text-5xl">{ZONE_HEADING}</h1>
      <ZoneOverviewBody />
    </article>
  </PublicLayout>;
}
