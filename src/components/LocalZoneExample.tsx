import { LOCAL_ZONE_EXAMPLE } from '@/lib/sowingGuide';

export default function LocalZoneExample() {
  return (
    <section aria-labelledby="local-zone-heading" className="my-5 text-sm leading-relaxed">
      <h2 id="local-zone-heading" className="mb-1 font-serif text-xl">{LOCAL_ZONE_EXAMPLE.title}</h2>
      <p>{LOCAL_ZONE_EXAMPLE.text}</p>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-primary underline [&>a]:py-1.5">
        <a href={LOCAL_ZONE_EXAMPLE.mapUrl}>Sök din adress på zonkartan</a>
        <a href={LOCAL_ZONE_EXAMPLE.gardenUrl}>Blåsut hos Svensk Trädgård</a>
      </p>
    </section>
  );
}
