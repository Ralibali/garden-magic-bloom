import { freeFeatures, plusFeatures } from '@/lib/publicPricing';
import { Seo } from '@/hooks/useSeo';
import PublicLayout from '@/components/PublicLayout';
import { useAuth } from '@/hooks/useAuth';
import { Check, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';

const faq = [
  { q: 'Är Odlingsdagboken gratis?', a: 'Ja. Gratisversionen innehåller upp till tre bäddar och tio sådder, obegränsad skördelogg, dashboard, påminnelser, väder och växtbibliotek.' },
  { q: 'Vad kostar Plus?', a: 'Plus kostar 99 kronor per år, vilket motsvarar ungefär åtta kronor per månad.' },
  { q: 'Vad får jag i Plus?', a: 'Plus låser upp obegränsade bäddar och sådder, fler frågor till Gro, statistik, säsongsjämförelser, växtföljd och skördens uppskattade värde.' },
  { q: 'Får jag prova innan jag betalar?', a: 'Ja. Nya konton får 14 dagars Plus utan att ange betalkort vid registreringen.' },
  { q: 'Kan jag avsluta?', a: 'Ja. Ett aktivt abonnemang kan hanteras via Stripe-kundportalen inne i appen.' },
];

export default function Priser() {
  const { isAuthenticated } = useAuth();
  const signup = '/login?mode=register';

  return (
    <PublicLayout>
      <Seo
        title="Priser – Odlingsdagboken Plus 99 kr/år"
        description="Börja gratis med tre bäddar och tio sådder. Plus kostar 99 kronor per år och ger obegränsad odlingshistorik, mer Gro och full statistik."
        path="/priser"
        jsonLd={[
          {
            '@type': 'Product',
            name: 'Odlingsdagboken Plus',
            description: 'Plus-version med obegränsade bäddar och sådder, fler frågor till Gro och full statistik.',
            brand: { '@type': 'Brand', name: 'Odlingsdagboken' },
            offers: { '@type': 'Offer', price: '99', priceCurrency: 'SEK', availability: 'https://schema.org/InStock', url: 'https://odlingsdagboken.com/priser' },
          },
          {
            '@type': 'FAQPage',
            mainEntity: faq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
          },
        ]}
      />

      <section className="od-prices juice-container" aria-labelledby="plans-heading">
        <header className="od-prices-intro">
          <h1 id="plans-heading">Gratis eller Plus?</h1>
          <p>Prova Plus i 14 dagar när du skapar konto. Inget betalkort behövs.</p>
        </header>

        <div className="od-plans">
          <article className="od-plan">
            <h2>Gratis</h2>
            <p className="od-plan-price">0 kr <span>/ år</span></p>
            <p className="od-plan-summary">Tre bäddar, tio sådder och obegränsad skördelogg.</p>
            <Link to={isAuthenticated ? '/app' : signup} className="juice-button juice-button-secondary">
              {isAuthenticated ? 'Till min odling' : 'Börja gratis'}
            </Link>
          </article>
          <article className="od-plan od-plan-plus">
            <h2>Plus</h2>
            <p className="od-plan-price">99 kr <span>/ år</span></p>
            <p className="od-plan-summary">Obegränsat med bäddar och sådder. Jämför dina säsonger.</p>
            <Link to={isAuthenticated ? '/app/premium' : signup} className="juice-button">
              {isAuthenticated ? 'Till Plus' : 'Prova Plus'}
            </Link>
          </article>
        </div>

        <section aria-labelledby="included-heading" className="od-prices-included">
          <h2 id="included-heading">Vad ingår?</h2>
          <div className="od-plans">
            {[{ title: 'I Gratis', features: freeFeatures }, { title: 'Med Plus får du även', features: plusFeatures }].map(({ title, features }) => (
              <div key={title}>
                <h3>{title}</h3>
                <ul>
                  {features.map(feature => <li key={feature}><Check size={17} aria-hidden="true" />{feature}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
        <section aria-labelledby="price-faq-heading" className="od-prices-faq">
          <h2 id="price-faq-heading">Vanliga frågor om priser</h2>
          {faq.map(({ q, a }) => (
            <details key={q}>
              <summary>{q}<ChevronDown size={18} aria-hidden="true" /></summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </section>
    </PublicLayout>
  );
}
