import { freeFeatures, plusFeatures, pricingFaq, PRICING_META, PRICING_SCHEMA } from '@/lib/publicPricing';
import { Seo } from '@/hooks/useSeo';
import PublicLayout from '@/components/PublicLayout';
import { useAuth } from '@/hooks/useAuth';
import { Check, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function Priser() {
  const { isAuthenticated } = useAuth();
  const signup = '/login?mode=register';

  return (
    <PublicLayout>
      <Seo
        title={PRICING_META.title}
        description={PRICING_META.description}
        path={PRICING_META.route}
        jsonLd={PRICING_SCHEMA}
      />

      <section className="od-prices juice-container" aria-labelledby="plans-heading">
        <header className="od-prices-intro">
          <h1 id="plans-heading">{PRICING_META.heading}</h1>
          <p>Prova Plus i 14 dagar när du skapar konto. Inget betalkort behövs och inget abonnemang startar automatiskt.</p>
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
            <p className="od-plan-summary">Vid din första beställning av Plus börjar 14 dagar utan avgift, även om du redan har provat appen. Sedan betalar du 99 kr per år tills du avslutar. Vid återköp betalar du direkt.</p>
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
          {pricingFaq.map(({ q, a }) => (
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
