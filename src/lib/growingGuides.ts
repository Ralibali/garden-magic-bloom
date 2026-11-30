import persilja from '@/data/growing-guides/persilja.json';
import fikon from '@/data/growing-guides/fikon.json';
import rodbeta from '@/data/growing-guides/rodbeta.json';
import basilika from '@/data/growing-guides/basilika.json';
import gurka from '@/data/growing-guides/gurka.json';
import groddar from '@/data/growing-guides/groddar.json';

export const growingGuides = [persilja, fikon, rodbeta, basilika, gurka, groddar];
export type GrowingGuide = (typeof growingGuides)[number];

export function growingGuideSchema(guide: GrowingGuide) {
  return [
    { '@type': 'Article', headline: guide.title, description: guide.description, inLanguage: 'sv-SE',
      mainEntityOfPage: `https://odlingsdagboken.com/vaxter/${guide.slug}`,
      author: { '@type': 'Organization', name: 'Odlingsdagboken' } },
    { '@type': 'FAQPage', mainEntity: guide.faqs.map(({ question, answer }) => ({
      '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
    })) },
  ];
}
