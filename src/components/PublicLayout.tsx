import { ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigationType } from 'react-router-dom';
import { ArrowRight, Menu } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import BrandMark from '@/components/BrandMark';
import StickySignupBar from '@/components/StickySignupBar';
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet';

export const PUBLIC_NAV = [
  { label: 'Hur det fungerar', to: '/hur-det-fungerar', matchPrefix: '/hur-det-fungerar' },
  { label: 'Funktioner', to: '/funktioner', matchPrefix: '/funktioner' },
  { label: 'Odlingskalender', to: '/odlingskalender', matchPrefix: '/odlingskalender' },
  { label: 'Såkalender', to: '/sakalender', matchPrefix: '/sakalender' },
  { label: 'Blogg', to: '/blogg', matchPrefix: '/blogg' },
  { label: 'Priser', to: '/priser', matchPrefix: '/priser' },
];

const footerGroups = [
  { title: 'Din odlingsdagbok', links: [['Så fungerar det', '/hur-det-fungerar'], ['Alla funktioner', '/funktioner'], ['Gratis & Plus', '/priser'], ['Odlingscoachen Gro', '/gro'], ['Installera webbappen', '/install']] },
  { title: 'Odla med kunskap', links: [['Såkalender', '/sakalender'], ['Månad för månad', '/odlingskalender'], ['Hitta din odlingszon', '/odlingszon'], ['Sista frost', '/sista-frost'], ['Växtbibliotek', '/vaxter'], ...(import.meta.env?.VITE_AURORA_BUTIK === 'true' ? [['Odlingsbutiken','/butik']] : []), ['Jordkalkylator', '/verktyg/jordkalkylator-pallkrage'], ['Växtavstånd', '/verktyg/vaxtavstand'], ['Växtföljd', '/verktyg/vaxtfoljd']] },
  { title: 'Lär känna oss', links: [['Odlingsbloggen', '/blogg'], ['Om Odlingsdagboken', '/om-oss'], ['Odlingsakuten', '/odlingsakuten'], ['Villkor', '/terms'], ['Integritet', '/terms#integritet'], ['Radera konto', '/radera-konto']] },
];

function Brand() {
  return <Link to="/" className="juice-brand" aria-label="Odlingsdagboken – startsida"><BrandMark /><span>Odlingsdagboken</span></Link>;
}

export default function PublicLayout({ children, bare = false }: { children: ReactNode; bare?: boolean }) {
  const { pathname, search, hash } = useLocation();
  const navigationType = useNavigationType();
  const { isAuthenticated } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const startHref = isAuthenticated ? '/app' : '/login?mode=register';
  const startLabel = isAuthenticated ? 'Till min odling' : 'Börja odla gratis';
  useEffect(() => setMobileOpen(false), [pathname, search, hash]);
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1200px)');
    const closeOnWide = () => { if (wide.matches) setMobileOpen(false); };
    wide.addEventListener('change', closeOnWide);
    return () => wide.removeEventListener('change', closeOnWide);
  }, []);
  useEffect(() => {
    if (bare || (navigationType === 'POP' && !hash)) return;
    const frame = requestAnimationFrame(() => {
      let anchor: HTMLElement | null = null;
      try { if (hash) anchor = document.getElementById(decodeURIComponent(hash.slice(1))); } catch { /* Ignore invalid fragments. */ }
      if (anchor) anchor.scrollIntoView({ block: 'start' });
      else window.scrollTo({ top: 0, behavior: 'instant' });
      mainRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [bare, pathname, hash, navigationType]);

  if (bare) return <>{children}</>;
  const navigation = (mobile: boolean) => PUBLIC_NAV.map(({ to, label }) => (
    <Link key={to} to={to} aria-current={pathname === to || pathname.startsWith(to + '/') ? 'page' : undefined}
      onClick={mobile ? () => setMobileOpen(false) : undefined}>
      {label}{mobile && <ArrowRight aria-hidden="true" />}
    </Link>
  ));

  return (
    <div className="public-site min-h-screen flex flex-col">
      <a href="#main-content" className="juice-skip-link">Hoppa till innehåll</a>
      <header className="juice-site-header">
        <div className="juice-container juice-header-inner">
          <Brand />
          <nav aria-label="Huvudmeny" className="juice-desktop-nav">{navigation(false)}</nav>
          <div className="juice-header-actions">
            <Link to={isAuthenticated ? '/app' : '/login?mode=login'} className="juice-login">{isAuthenticated ? 'Min odling' : 'Logga in'}<ArrowRight aria-hidden="true" /></Link>
            {!isAuthenticated && <Link to={startHref} className="juice-button juice-header-signup">{startLabel}</Link>}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild><button type="button" className="juice-menu-trigger" aria-label="Öppna meny"><Menu aria-hidden="true" /></button></SheetTrigger>
              <SheetContent side="right" className="juice-mobile-sheet w-[min(90vw,24rem)] overflow-y-auto">
                <SheetTitle className="font-serif text-2xl">Odlingsdagboken</SheetTitle>
                <SheetDescription>Hitta din nästa odlingsidé.</SheetDescription>
                <nav aria-label="Mobilmeny" className="juice-mobile-nav">{navigation(true)}</nav>
                <div className="juice-mobile-actions">
                  <Link to={startHref} className="juice-button" onClick={() => setMobileOpen(false)}>{startLabel}<ArrowRight aria-hidden="true" /></Link>
                  {!isAuthenticated && <Link to="/login?mode=login" className="juice-text-link" onClick={() => setMobileOpen(false)}>Jag har redan ett konto</Link>}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main ref={mainRef} id="main-content" tabIndex={-1} className="flex-1">{children}</main>
      <StickySignupBar />
      <footer data-public-footer className="juice-site-footer">
        <div className="juice-container">
          <div className="juice-footer-grid">
            <div><Brand /><p className="juice-footer-intro">För de första fröna, de stora skördarna och allt du lär dig däremellan. Din odling, samlad på ett ställe.</p><Link to={startHref} className="juice-text-link">{startLabel}<ArrowRight aria-hidden="true" /></Link></div>
            {footerGroups.map(group => (
              <nav key={group.title} aria-label={group.title}><h2>{group.title}</h2><ul>{group.links.map(([label, to]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul></nav>
            ))}
          </div>
          <div className="juice-footer-bottom"><span>© {new Date().getFullYear()} Aurora Media AB · Org.nr 559272-0220</span>
            <button type="button" onClick={() => window.dispatchEvent(new Event('open-cookie-preferences'))} className="min-h-11 underline underline-offset-4">Cookie-inställningar</button>
          </div>
        </div>
      </footer>
    </div>
  );
}
