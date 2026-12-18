export const HOME_META = {
  title: 'Odlingsdagboken – digital odlingsdagbok & såkalender',
  description: 'Din digitala odlingsdagbok, från första fröet till nästa säsong. Planera sådd, spara foton och logga skördar. För svenska odlingszoner 1–8. Börja gratis.',
  heading: 'Din odling, från första fröet till nästa säsong.',
};

export const HOME_FAQS = [
  { q: 'Är Odlingsdagboken gratis?', a: 'Ja. Gratisversionen innehåller upp till tre bäddar, tio sådder, obegränsad skördelogg och egna påminnelser. Du behöver inget betalkort. Plus kostar 99 kr per år och ger bland annat fler odlingar, Gro och säsongsjämförelser.' },
  { q: 'Kan jag prova något utan att skapa konto?', a: 'Ja. Såkalendern, såtiderna, odlingszonerna och våra odlingsguider är öppna för alla. Skapa ett konto när du vill spara dina egna sådder, foton och skördar.' },
  { q: 'Passar det även en liten balkong eller min första pallkrage?', a: 'Ja. En balkonglåda eller en pallkrage kan vara en egen odlingsplats i dagboken. Ge den ett namn så att du kan välja den när du loggar en sådd.', link: { href: '/blogg/pallkrage-storlek-guide', label: 'Se mått och höjd för hela och halva pallkragar' } },
  { q: 'Hur fungerar såkalendern?', a: 'Kalendern visar tider för förodling, direktsådd och utplantering efter gröda och svensk odlingszon 1–8. Tiderna är vägledning. Anpassa alltid efter årets väder, din växtplats och fröpåsens anvisningar.' },
  {
    q: 'Hur planerar jag sådden i en pallkrage och följer upp skörden?',
    a: 'Prova såkalenderns mall för en pallkrage på 120 × 80 cm utan konto. Välj din zon och se när du kan så rädisor direkt i jorden. Med ett gratis konto kan du spara sådatum och odlingsplats, till exempel ”Pallkrage 1”. Välj samma sådd i skördeloggen när du drar upp de första rädisorna. Då kan du hålla isär skördarna även om du sått i flera omgångar.',
    link: { href: '/sakalender?mall=pallkrage-120x80&via=startsidan', label: 'Prova såkalendern för pallkrage' },
  },
  { q: 'Vad är Gro?', a: 'Gro är en AI-coach som hjälper dig att resonera om din odling, till exempel såtider, växtföljd och växtproblem. Svaren kan innehålla fel och behöver bedömas utifrån hur dina egna växter faktiskt mår.' },
  { q: 'Kan jag använda dagboken i mobilen?', a: 'Ja. Odlingsdagboken fungerar i mobilens webbläsare, på surfplatta och på dator. Du kan också lägga till webbappen på hemskärmen för att snabbt öppna din odling.' },
];

export const HOME_SCHEMA = [
  { '@type': 'SoftwareApplication', name: 'Odlingsdagboken', applicationCategory: 'LifestyleApplication',
    operatingSystem: 'Web', description: 'Digital odlingsdagbok, såkalender och skördelogg för svenska hemmaodlare.',
    url: 'https://odlingsdagboken.com', inLanguage: 'sv-SE', offers: [
      { '@type': 'Offer', price: '0', priceCurrency: 'SEK', description: 'Gratis grundversion' },
      { '@type': 'Offer', price: '99', priceCurrency: 'SEK', description: 'Odlingsdagboken Plus per år' },
    ] },
  { '@type': 'FAQPage', mainEntity: HOME_FAQS.map(({ q, a }) => ({
    '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a },
  })) },
];
