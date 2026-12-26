import { subjectImage } from '@/lib/plantImage';
import SubjectImage from '@/components/SubjectImage';
import { guideCropForVaxt, guideSeasonYear, SATIDER_PATH } from '@/lib/sowingGuide';
import type { GrowingGuide } from '@/lib/growingGuides';

export function GrowingGuidePhoto({ guide }: { guide: GrowingGuide }) {
  const photo = subjectImage(guide.slug);
  if (photo) return <SubjectImage image={photo} alt={guide.name} />;
  return guide.image ? <img src={guide.image} alt={guide.name} width={768} height={432} className="mb-6 aspect-video w-full rounded-2xl object-cover" /> : null;
}

export function GrowingGuideBody({ guide }: { guide: GrowingGuide }) {
  const crop = guideCropForVaxt(guide);
  return <>
    <p className="mb-6 text-lg leading-relaxed">{guide.intro}</p>
    <section className="my-8 rounded-2xl border bg-card p-5">
      <h2 className="mb-4 font-serif text-2xl">Snabbfakta om {guide.name.toLocaleLowerCase('sv')}</h2>
      <dl className="grid gap-4 sm:grid-cols-2">{guide.facts.map(({ label, value }) =>
        <div key={label}><dt className="text-sm font-medium text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}</dl>
    </section>
    <div className="prose max-w-none">
      {guide.sections.map(section => <section key={section.heading}>
        <h2>{section.heading}</h2>
        {section.paragraphs.map(p => <p key={p}>{p}</p>)}
      </section>)}
      <h2>Vanliga frågor om {guide.name.toLocaleLowerCase('sv')}</h2>
      {guide.faqs.map(faq => <details key={faq.question} className="mb-2 rounded-xl border px-4 py-3">
        <summary className="cursor-pointer font-medium">{faq.question}</summary><p>{faq.answer}</p>
      </details>)}
      <h2>Källor och vidare läsning</h2>
      <ul>{guide.sources.map(source => <li key={source.url}><a href={source.url}>{source.label}</a></li>)}</ul>
      {crop && <p><a href={`${SATIDER_PATH}/${crop.slug}`}>Se såtider för {guide.name.toLocaleLowerCase('sv')} i din zon</a></p>}
      <p>Planera fler grödor i <a href={SATIDER_PATH}>såkalendern {guideSeasonYear()} för din odlingszon</a>.</p>
    </div>
  </>;
}
