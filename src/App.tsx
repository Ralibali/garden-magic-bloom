import ProtectedRoute from '@/components/ProtectedRoute';
import GardenInvite from '@/pages/GardenInvite';
import { gardenExpansionEnabled } from '@/lib/gardenFeatures';
import ConnectAccount from '@/pages/ConnectAccount';
import { isNativeApp } from './lib/native';
import NativeShell from './components/NativeShell';
import NativeStart from './components/NativeStart';
import AiConsentGate from './components/AiConsentGate';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useParams, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { firstPaint } from "@/lib/firstPaint";
import React, { Suspense } from "react";
import { HelmetProvider } from "react-helmet-async";
import CookieConsent from "./components/CookieConsent";
import { attemptRecovery, isChunkLoadError } from "./lib/recovery";
import { TrackingProvider } from "./components/TrackingProvider";

// Eager: landing + login + SEO shells that must survive JS takeover.
// Lazy chunks for /funktioner and /hur-det-fungerar were the split-deploy
// failure: prerender HTML published, then createRoot loaded an older index
// whose dynamic import 404'd or whose router never registered the paths.
import GrowthHome from "./pages/GrowthHome";
import Login from "./pages/Login";
import Funktioner from "./pages/Funktioner";
import HurDetFungerar from "./pages/HurDetFungerar";

// Lazy: everything behind auth
const ShopPublic = React.lazy(() => import("./butik/Store"));
const AppLayout = React.lazy(() => import("./components/AppLayout"));
const FieldJournal = React.lazy(() => import('./pages/FieldJournal'));
const DeleteAccountInfo = React.lazy(() => import('./pages/DeleteAccountInfo'));
const Dashboard = React.lazy(() => import("./pages/Dashboard"));
const Beds = React.lazy(() => import("./pages/Beds"));
const GardenCarePass = React.lazy(() => import('./pages/GardenCarePass'));
const Sowings = React.lazy(() => import("./pages/Sowings"));
const Harvests = React.lazy(() => import("./pages/Harvests"));
const Statistics = React.lazy(() => import("./pages/Statistics"));
const Reminders = React.lazy(() => import("./pages/Reminders"));
const SettingsPage = React.lazy(() => import("./pages/Settings"));
const Premium = React.lazy(() => import("./pages/Premium"));
const NotFound = React.lazy(() => import("./pages/NotFound"));
const Admin = React.lazy(() => import("./pages/Admin"));
const ConfirmEmail = React.lazy(() => import("./pages/ConfirmEmail"));
const Terms = React.lazy(() => import("./pages/Terms"));
const Guides = React.lazy(() => import("./pages/Guides"));
const GuideArticle = React.lazy(() => import("./pages/GuideArticle"));
const SowingCalendar = React.lazy(() => import("./pages/SowingCalendar"));
const SeedExchange = React.lazy(() => import('./pages/SeedExchange'));
const CropRotation = React.lazy(() => import("./pages/CropRotation"));
const SeedInventory = React.lazy(() => import("./pages/SeedInventory"));
const Cultivations = React.lazy(() => import("./pages/Cultivations"));
const Timeline = React.lazy(() => import("./pages/Timeline"));
const CompanionPlanting = React.lazy(() => import("./pages/CompanionPlanting"));
const PestLog = React.lazy(() => import("./pages/PestLog"));
const PhotoDiary = React.lazy(() => import("./pages/PhotoDiary"));
const PlantLibrary = React.lazy(() => import("./pages/PlantLibrary"));
const PlantProfilePage = React.lazy(() => import("./pages/PlantProfilePage"));
const MyPlants = React.lazy(() => import("./pages/MyPlants"));
const GardeningCoach = React.lazy(() => import("./pages/GardeningCoach"));
const Install = React.lazy(() => import("./pages/Install"));
const ResetPassword = React.lazy(() => import("./pages/ResetPassword"));
const OmOss = React.lazy(() => import("./pages/OmOss"));
const Priser = React.lazy(() => import("./pages/Priser"));
const GroLanding = React.lazy(() => import("./pages/Gro"));
const Sakalender = React.lazy(() => import("./pages/Sakalender"));
const Odlingsplan = React.lazy(() => import("./pages/Odlingsplan"));
const Odlingsakuten = React.lazy(() => import("./pages/Odlingsakuten"));
const PublicPlantDoctor = React.lazy(() => import("./pages/PublicPlantDoctor"));
const VaxterIndex = React.lazy(() => import("./pages/VaxterIndex"));
const VaxtDetail = React.lazy(() => import("./pages/VaxtDetail"));
const OdlingskalenderIndex = React.lazy(() => import("./pages/OdlingskalenderIndex"));
const OdlingskalenderManad = React.lazy(() => import("./pages/OdlingskalenderManad"));
const ZonerIndex = React.lazy(() => import("./pages/ZonerIndex"));
const ZonDetail = React.lazy(() => import("./pages/ZonDetail"));
const SoilCalculator = React.lazy(() => import("./pages/SoilCalculator"));
const RotationChecker = React.lazy(() => import("./pages/RotationChecker"));
const PlantSpacing = React.lazy(() => import("./pages/PlantSpacing"));
const SatiderCrop = React.lazy(() => import("./pages/SatiderCrop"));
const SistaFrost = React.lazy(() => import("./pages/SistaFrost"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const LoadingFallback = () => (
  <div role="status" className="min-h-screen flex items-center justify-center bg-background">
    <div className="flex flex-col items-center gap-4">
      <div className="relative">
        <span className="text-4xl animate-[pulse_1.5s_ease-in-out_infinite]">🌱</span>
        <div className="absolute -inset-3 rounded-full bg-primary/10 animate-[ping_2s_ease-in-out_infinite] opacity-30" />
      </div>
      <div className="flex flex-col items-center gap-1.5">
        <span className="text-sm font-medium text-foreground">Laddar Odlingsdagboken…</span>
        <div className="flex gap-1">
          <div className="w-1.5 h-1.5 rounded-full bg-primary animate-[bounce_1s_ease-in-out_infinite]" />
          <div className="w-1.5 h-1.5 rounded-full bg-primary animate-[bounce_1s_ease-in-out_0.15s_infinite]" />
          <div className="w-1.5 h-1.5 rounded-full bg-primary animate-[bounce_1s_ease-in-out_0.3s_infinite]" />
        </div>
      </div>
    </div>
  </div>
);

/** Visar den förrenderade texten tills sidans kod är klar, så att besökaren slipper en laddskärm. */
const FirstPaintFallback = () => {
  const html = firstPaint();
  return html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <LoadingFallback />;
};

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error?: Error }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack);
    if (isChunkLoadError(error)) {
      void attemptRecovery(error);
    }
  }
  handleHardReload = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('v', String(Date.now()));
      window.location.replace(url.toString());
    } catch {
      window.location.reload();
    }
  };
  render() {
    if (this.state.hasError) {
      const chunk = isChunkLoadError(this.state.error);
      return (
        <div className="min-h-screen flex items-center justify-center bg-background p-6">
          <div className="max-w-md text-center space-y-4">
            <span className="text-4xl">{chunk ? '🔄' : '⚠️'}</span>
            <h1 className="text-xl font-bold text-foreground">
              {chunk ? 'En ny version är tillgänglig' : 'Något gick fel'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {chunk
                ? 'Ladda om appen för att hämta den senaste versionen.'
                : 'Sidan kunde inte visas just nu. Ladda om appen för att försöka igen.'}
            </p>
            <button
              onClick={this.handleHardReload}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90"
            >
              Ladda om appen
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Redirect /guider/:slug → /blogg/:slug (consolidate duplicate content)
function GuiderRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/blogg/${slug}`} replace />;
}

function LegacyPath({ to, zone = false }: { to: string; zone?: boolean }) {
  const { slug } = useParams();
  const { search, hash } = useLocation();
  const segment = zone ? slug?.replace(/^zon-/, '') : slug;
  return <Navigate replace to={to + (segment ? '/' + encodeURIComponent(segment) : '') + search + hash} />;
}

function CacheClearer() {
  const { user } = useAuth();
  const prevUserId = React.useRef<string | null>(user?.id ?? null);

  React.useEffect(() => {
    if (user?.id !== prevUserId.current) {
      queryClient.clear();
      prevUserId.current = user?.id ?? null;
    }
  }, [user?.id]);

  return null;
}

const AppRoutes = () => (
  <BrowserRouter>
    {!isNativeApp() && <TrackingProvider />}
    <NativeShell>
    <ErrorBoundary>
      <Suspense fallback={<FirstPaintFallback />}>
        <Routes>
          <Route path="/butik" element={<ShopPublic />} />
          <Route path="/butik/angra" element={<ShopPublic />} />
          <Route path="/butik/integritet" element={<ShopPublic />} />
          <Route path="/butik/villkor" element={<ShopPublic />} />
          <Route path="/" element={isNativeApp() ? <NativeStart loadingScreen={<LoadingFallback />} /> : <GrowthHome />} />
          <Route path="/faltdagbok" element={<FieldJournal />} />
          <Route path="/radera-konto" element={<DeleteAccountInfo />} />
          <Route path="/login" element={<Login />} />
          <Route path="/auth/garden-invite" element={<GardenInvite />} />
          <Route path="/auth/garden-care" element={<GardenCarePass />} />
          <Route path="/auth/connect" element={<ConnectAccount />} />
          <Route path="/auth/confirm" element={<ConfirmEmail />} />
          <Route path="/villkor" element={<Navigate to="/terms" replace />} />
          <Route path="/integritet" element={<Navigate to="/terms#integritet" replace />} />
          <Route path="/pris" element={<Navigate to="/priser" replace />} />
          <Route path="/terms" element={<Terms />} />
          {/* SEO: /guider konsoliderad till /blogg (301 i vercel.json, client-side fallback här) */}
          <Route path="/guider" element={<Navigate to="/blogg" replace />} />
          <Route path="/guider/:slug" element={<GuiderRedirect />} />
          <Route path="/blogg" element={<Guides />} />
          <Route path="/blogg/tagg/:tag" element={<Guides />} />
          <Route path="/blogg/:slug" element={<GuideArticle />} />
          {/* Public marketing/SEO pages */}
          <Route path="/funktioner" element={<Funktioner />} />
          <Route path="/hur-det-fungerar" element={<HurDetFungerar />} />
          <Route path="/om-oss" element={<OmOss />} />
          <Route path="/priser" element={<Priser />} />
          <Route path="/gro" element={<GroLanding />} />
          <Route path="/sakalender" element={<Sakalender />} />
          <Route path="/odlingsplan" element={<Odlingsplan />} />
          <Route path="/odlingsakuten" element={<Odlingsakuten />} />
          <Route path="/vaxtdoktorn" element={<PublicPlantDoctor />} />
          {/* Programmatic SEO routes */}
          <Route path="/vaxtguider" element={<Navigate to="/vaxter" replace />} />
          <Route path="/vaxter" element={<VaxterIndex />} />
          <Route path="/vaxter/:slug" element={<VaxtDetail />} />
          <Route path="/odlingskalender" element={<OdlingskalenderIndex />} />
          <Route path="/odlingskalender/:slug" element={<OdlingskalenderManad />} />
          <Route path="/manad" element={<Navigate to="/odlingskalender" replace />} />
          <Route path="/odlingsdagboken/odlingskalender" element={<LegacyPath to="/odlingskalender" />} />
          <Route path="/manad/:slug" element={<LegacyPath to="/odlingskalender" />} />
          <Route path="/odlingszon" element={<ZonerIndex />} />
          <Route path="/odlingszon/:slug" element={<ZonDetail />} />
          <Route path="/zoner" element={<LegacyPath to="/odlingszon" />} />
          <Route path="/zoner/:slug" element={<LegacyPath to="/odlingszon" zone />} />
          <Route path="/satider" element={<LegacyPath to="/sakalender" />} />
          <Route path="/satider/:slug" element={<LegacyPath to="/sakalender" />} />
          <Route path="/verktyg/jordkalkylator-pallkrage" element={<SoilCalculator />} />
          <Route path="/verktyg/vaxtfoljd" element={<RotationChecker />} />
          <Route path="/verktyg/vaxtavstand" element={<PlantSpacing />} />
          <Route path="/sakalender/:slug" element={<SatiderCrop />} />
          <Route path="/sista-frost" element={<SistaFrost />} />
          <Route path="/app" element={<ProtectedRoute fallback={<LoadingFallback />}><AppLayout /></ProtectedRoute>}>
            <Route index element={<Dashboard />} />
            <Route path="beds" element={<Beds />} />
            <Route path="sowings" element={<Sowings />} />
            <Route path="harvests" element={<Harvests />} />
            <Route path="statistics" element={<Statistics />} />
            <Route path="reminders" element={<Reminders />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="premium" element={<Premium />} />
            <Route path="admin" element={<Admin />} />
            <Route path="calendar" element={<SowingCalendar />} />
            <Route path="seed-exchange" element={gardenExpansionEnabled ? <SeedExchange /> : <Navigate to="/app/seeds" replace />} />
            <Route path="rotation" element={<CropRotation />} />
            <Route path="seeds" element={<SeedInventory />} />
            <Route path="odlingar" element={<Cultivations />} />
            <Route path="timeline" element={<Timeline />} />
            <Route path="companion" element={<CompanionPlanting />} />
            <Route path="pests" element={<PestLog />} />
            <Route path="photos" element={<PhotoDiary />} />
            <Route path="plants" element={<PlantLibrary />} />
            <Route path="plants/:id" element={<PlantProfilePage />} />
            <Route path="my-plants" element={<MyPlants />} />
            <Route path="gro" element={<AiConsentGate><GardeningCoach /></AiConsentGate>} />
          </Route>
          <Route path="/install" element={<Install />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
    </NativeShell>
  </BrowserRouter>
);

const App = () => (
  <HelmetProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <AuthProvider>
          <CacheClearer />
          <AppRoutes />
          {!isNativeApp() && <CookieConsent />}
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  </HelmetProvider>
);

export default App;
