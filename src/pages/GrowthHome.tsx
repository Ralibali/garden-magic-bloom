import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CalendarDays, Camera, Check, Leaf, Sprout } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Seo } from '@/hooks/useSeo';
import PublicLayout from '@/components/PublicLayout';
import ProductJourneyPreview, { ProductJourneyTimeline } from '@/components/ProductJourneyPreview';
import { freeFeatures, plusFeatures } from '@/lib/publicPricing';
import { trackEvent } from '@/lib/analytics';
import { FROST_PATH, guideSeasonYear, POPULAR_CROP_NAMES, queryName, SATIDER_PATH, satiderHref, verbFor } from '@/lib/guideRoutes';
import { HOME_FAQS, HOME_META, HOME_SCHEMA } from '@/lib/homeContent';

const features = [
  { icon: CalendarDays, title: 'Så vid rätt tid', copy: 'Hitta såtider för din zon, planera säsongen och samla dina egna påminnelser.', to: '/sakalender', link: 'Öppna gratis såkalender' },
  { icon: BookOpen, title: 'Minns det som växer', copy: 'Samla anteckningar, bilder och små upptäckter. Låt årets erfarenheter följa med till nästa.', to: '/funktioner', link: 'Upptäck dagboken' },
  { icon: Sprout, title: 'Lär av varje skörd', copy: 'Logga vad du skördar och från vilken bädd. Se vad som fungerar hemma hos just dig.', to: '/hur-det-fungerar', link: 'Så fungerar det' },
];

const benefits = [
  { icon: Leaf, title: 'Börja där du är', text: 'Balkong, pallkrage, växthus eller friland.' },
  { icon: CalendarDays, title: 'Hitta din rytm', text: 'Såkalender och egna påminnelser i samma app.' },
  { icon: Camera, title: 'Spara ögonblicken', text: 'Anteckningar och foton samlade över säsongerna.' },
  { icon: Sprout, title: 'Låt det få växa', text: 'Börja gratis. Välj Plus när du behöver mer.' },
];

function trackCta(label: string) {
  try { trackEvent('cta_click', { label, page: 'home' }); } catch { /* Navigation works without analytics. */ }
}

function FeatureList({ items }: { items: string[] }) {
  return <ul>{items.map(item => <li key={item}><Check aria-hidden="true" />{item}</li>)}</ul>;
}

export default function GrowthHome() {
  const { isAuthenticated } = useAuth();
  const startHref = isAuthenticated ? '/app' : '/login?mode=register';
  const startLabel = isAuthenticated ? 'Till min odling' : 'Börja odla gratis';

  return (
    <PublicLayout>
      <Seo title={HOME_META.title} description={HOME_META.description} path="/" jsonLd={HOME_SCHEMA} />
      <div className="juice-home">
        <section className="juice-hero" aria-labelledby="hero-heading">
          <div className="juice-container od-hero-grid">
            <div>
            <h1 id="hero-heading" className="juice-hero-title">Din odling, från första<br className="hidden sm:block" /> fröet till nästa säsong.</h1>
            <p className="juice-hero-copy">Odlingsdagboken är en digital odlingsdagbok för svenska hobbyodlare. Planera sådden efter din odlingszon och spara foton och skördar från varje bädd.</p>
            <div className="juice-hero-actions">
              <Link to={startHref} className="juice-button" onClick={() => trackCta('hero_primary')}>{startLabel}<ArrowRight aria-hidden="true" /></Link>
              <Link to="/sakalender?via=startsidan" className="juice-text-link" onClick={() => trackCta('hero_calendar')}>Prova såkalendern <ArrowRight aria-hidden="true" /></Link>
            </div>
            <p className="juice-hero-note">Gratis att börja · Inget betalkort · För svenska odlingszoner</p>
            </div>
            <ProductJourneyPreview />
          </div>
          <div className="juice-hero-art"><img src="/images/juice/garden-community.webp" alt="Tre odlare tar hand om tomater, grönsaker och blommor i en pallkrage." width="1600" height="640" {...{ fetchpriority: 'high' }} decoding="async" /></div>
        </section>
        <ProductJourneyTimeline />
        <section className="juice-benefits juice-container" aria-labelledby="benefits-heading">
          <h2 id="benefits-heading" className="juice-eyebrow">Din odling. På ditt sätt.</h2>
          <div className="juice-benefit-grid">{benefits.map(({ icon: Icon, title, text }) => (
            <article key={title} className="juice-benefit-card"><Icon aria-hidden="true" /><h3>{title}</h3><p>{text}</p></article>
          ))}</div>
        </section>
        <section className="juice-features juice-container" aria-labelledby="features-heading">
          <div className="juice-section-intro"><p className="juice-eyebrow">Från frö till erfarenhet</p><h2 id="features-heading">Allt du behöver för att<br />odla och minnas.</h2></div>
          <div className="juice-feature-grid">{features.map(({ icon: Icon, title, copy, to, link }) => (
            <article key={title} className="juice-feature-card"><Icon aria-hidden="true" /><h3>{title}</h3><p>{copy}</p><Link to={to} className="juice-text-link">{link}<ArrowRight aria-hidden="true" /></Link></article>
          ))}</div>
        </section>
        <section className="juice-try" aria-labelledby="try-heading">
          <div className="juice-container juice-section-intro">
            <p className="juice-eyebrow">En bra säsong börjar med ett frö</p><h2 id="try-heading">Vad vill du odla {guideSeasonYear()}?</h2>
            <p>Välj din zon och dina grödor. Såkalendern hjälper dig att hitta tider för sådd, förodling och utplantering. Du kan prova direkt, utan konto.</p>
            <Link to="/sakalender?via=startsidan" className="juice-button" onClick={() => trackCta('calendar_try')}>Skapa min såkalender<ArrowRight aria-hidden="true" /></Link>
          </div>
          <div className="juice-season-art"><img src="/images/juice/garden-season.webp" alt="Illustrerade odlare sår och vattnar i tre odlingsbäddar." width="1600" height="657" loading="lazy" decoding="async" /></div>
        </section>
        <section className="juice-guides juice-container" aria-labelledby="satider-heading">
          <div className="juice-section-row"><div><p className="juice-eyebrow">Odlingskunskap att börja med</p><h2 id="satider-heading">När ska man så?</h2><p>Såtider för din odlingszon, från tomat till morot.</p></div><Link to={SATIDER_PATH} className="juice-text-link">Alla såtider<ArrowRight aria-hidden="true" /></Link></div>
          <ul className="juice-guide-list">
            {POPULAR_CROP_NAMES.map(crop => <li key={crop}><Link to={satiderHref(crop)}>När ska man {verbFor(crop)} {queryName(crop)}?<ArrowRight aria-hidden="true" /></Link></li>)}
            <li><Link to={FROST_PATH}>När är sista frosten där du bor?<ArrowRight aria-hidden="true" /></Link></li>
          </ul>
          <div className="juice-guide-more"><Link to="/odlingskalender">Månad för månad</Link><Link to="/odlingszon">Hitta din odlingszon</Link><Link to="/blogg">Läs odlingsbloggen</Link></div>
        </section>
        <section id="pris" className="juice-pricing juice-container" aria-labelledby="pricing-heading">
          <div className="juice-section-intro"><p className="juice-eyebrow">Plats för både den lilla och stora odlingen</p><h2 id="pricing-heading">Börja gratis. Väx i din takt.</h2><p>En bra början ingår. Plus finns när du vill ha mer utrymme, hjälp av Gro och fler sätt att lära av din odling.</p></div>
          <div className="juice-price-grid">
            <article className="juice-price-card"><h3>Gratis</h3><p>För ditt första frö och mycket mer.</p><p className="juice-price">0 kr</p><FeatureList items={freeFeatures} /><Link to={startHref} className="juice-button juice-button-secondary" onClick={() => trackCta('pricing_free')}>{startLabel}<ArrowRight aria-hidden="true" /></Link></article>
            <article className="juice-price-card juice-price-plus"><h3>Odlingsdagboken Plus</h3><p>Mer plats för allt du vill odla.</p><p className="juice-price">99 kr <span>/ år</span></p><FeatureList items={plusFeatures} /><Link to={isAuthenticated ? '/app/premium' : '/login?mode=register'} className="juice-button" onClick={() => trackCta('pricing_plus')}>Upptäck Plus<ArrowRight aria-hidden="true" /></Link></article>
          </div>
          <p className="juice-pricing-note"><Link to="/priser">Jämför vad som ingår i Gratis och Plus</Link></p>
        </section>
        <section className="juice-faq juice-container" aria-labelledby="faq-heading">
          <div className="juice-section-intro"><p className="juice-eyebrow">Bra att veta innan du börjar</p><h2 id="faq-heading">Vanliga frågor</h2></div>
          <div className="juice-faq-list">{HOME_FAQS.map(({ q, a, link }) => (
            <details key={q}>
              <summary>{q}<span aria-hidden="true">+</span></summary>
              <p>{a}{link && <> <Link className="underline" to={link.href}>{link.label}</Link>.</>}</p>
            </details>
          ))}</div>
        </section>
        <section className="juice-final juice-container" aria-labelledby="signup-heading">
          <div><p className="juice-eyebrow">Lite mer koll. Mycket mer odlingsglädje.</p><h2 id="signup-heading">Nästa kapitel börjar<br />i din egen odling.</h2><p>Samla det du vill komma ihåg. En sådd, en bild och en liten upptäckt i taget.</p></div>
          <div className="juice-final-action"><Link to={startHref} className="juice-button" onClick={() => trackCta('final_primary')}>{startLabel}<ArrowRight aria-hidden="true" /></Link><span>Gratisversion utan betalkort</span></div>
        </section>
      </div>
    </PublicLayout>
  );
}
