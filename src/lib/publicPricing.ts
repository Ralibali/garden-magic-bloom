/** Shared by the visible pricing page and its build-time HTML. */
export const PRICING_META = {
  route: '/priser',
  title: 'Priser – Odlingsdagboken Plus 99 kr/år',
  description: 'Börja gratis med tre bäddar och tio sådder. Plus kostar 99 kronor per år och ger obegränsad odlingshistorik, mer Gro och full statistik.',
  heading: 'Gratis eller Plus?',
};

export const pricingFaq = [
  { q: 'Är Odlingsdagboken gratis?', a: 'Ja. Gratisversionen innehåller upp till tre bäddar och tio sådder, obegränsad skördelogg, dashboard, påminnelser, väder och växtbibliotek.' },
  { q: 'Vad kostar Plus?', a: 'Plus kostar 99 kronor per år, vilket motsvarar ungefär åtta kronor per månad.' },
  { q: 'Vad får jag i Plus?', a: 'Plus låser upp obegränsade bäddar och sådder, fler frågor till Gro, statistik, säsongsjämförelser, växtföljd och skördens uppskattade värde.' },
  { q: 'Får jag prova innan jag betalar?', a: 'Ja. Nya konton får 14 dagars Plus utan betalkort. Den som sedan beställer Plus för första gången får 14 avgiftsfria dagar räknat från beställningen. Vid återköp betalar du direkt.' },
  { q: 'Kan jag avsluta?', a: 'Ja. Ett aktivt abonnemang kan hanteras via Stripe-kundportalen inne i appen.' },
];

export const PRICING_SCHEMA = [
  {
    '@type': 'Product',
    name: 'Odlingsdagboken Plus',
    description: 'Plus-version med obegränsade bäddar och sådder, fler frågor till Gro och full statistik.',
    brand: { '@type': 'Brand', name: 'Odlingsdagboken' },
    offers: { '@type': 'Offer', price: '99', priceCurrency: 'SEK', availability: 'https://schema.org/InStock', url: 'https://odlingsdagboken.com/priser' },
  },
  {
    '@type': 'FAQPage',
    mainEntity: pricingFaq.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  },
];

export const freeFeatures = [
  'Upp till tre bäddar',
  'Upp till tio sådder och obegränsad skördelogg',
  'Personlig dashboard och egna påminnelser',
  'Väderdata och råd för din klimatzon',
  'Växtbibliotek och grundläggande planering',
];

export const plusFeatures = [
  'Obegränsade bäddar och sådder',
  'Fler personliga frågor till AI-coachen Gro',
  'Statistik, trender och säsongsjämförelser',
  'Skördens uppskattade butiksvärde',
  'Växtföljd och historik mellan säsonger',
  'Alla Plus-funktioner under provperioden',
];
