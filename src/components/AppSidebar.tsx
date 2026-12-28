import { subscriptionLabel } from '@/lib/subscriptionStatus';
import { isNativeApp } from '@/lib/native';
import { useEffect, useRef, useState } from 'react';
import { Home, Sprout, LayoutGrid, Carrot, BarChart3, Settings, LogOut, Crown, Shield, CalendarDays, RefreshCw, Package, Clock, Heart, Bug, Camera, Flower2, BookOpen, Footprints, Sparkles, Bell, ArrowUpRight, ChevronDown, MoreHorizontal } from 'lucide-react';
import { NavLink } from '@/components/NavLink';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BrandMark from '@/components/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useGardenProfile } from '@/hooks/useGardenProfile';
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarFooter, useSidebar,
} from '@/components/ui/sidebar';
import { toast } from 'sonner';

const coreGroups = [
  { label: 'Din odlingsdagbok', items: [
    { title: 'Hem', url: '/app', icon: Home },
    { title: 'Mina odlingar', url: '/app/odlingar', icon: Sprout },
    { title: 'Veckorundan', url: '/app/veckan', icon: Footprints },
    { title: 'Min dagbok', url: '/app/timeline', icon: BookOpen },
    { title: 'Påminnelser', url: '/app/reminders', icon: Bell },
    { title: 'Odlingskalender', url: '/app/calendar', icon: CalendarDays },
    { title: 'Fråga Gro', url: '/app/gro', icon: Sparkles },
  ] },
];

const advancedItems = [
  { title: 'Mina platser', url: '/app/beds', icon: LayoutGrid },
  { title: 'Sålogg', url: '/app/sowings', icon: Sprout },
  { title: 'Skördelogg', url: '/app/harvests', icon: Carrot },
  { title: 'Mina växter', url: '/app/my-plants', icon: Flower2 },
  { title: 'Fotodagbok', url: '/app/photos', icon: Camera },
  { title: 'Växtföljd', url: '/app/rotation', icon: RefreshCw },
  { title: 'Samplantering', url: '/app/companion', icon: Heart },
  { title: 'Fröförråd', url: '/app/seeds', icon: Package },
  { title: 'Växtbibliotek', url: '/app/plants', icon: BookOpen },
  { title: 'Skadedjur', url: '/app/pests', icon: Bug },
  { title: 'Statistik', url: '/app/statistics', icon: BarChart3 },
  { title: 'Admin', url: '/app/admin', icon: Shield, adminOnly: true },
];

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [isAdmin, setIsAdmin] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const { isVisible } = useGardenProfile();
  const isPremium = user?.subscription_status === 'premium';
  const displayName = (user as any)?.name || user?.email?.split('@')[0] || 'Odlare';
  const initial = displayName.charAt(0).toUpperCase();

  useEffect(() => {
    let current = true;
    setIsAdmin(false);
    if (user?.id) {
      void Promise.resolve(supabase.rpc('has_role', { _user_id: user.id, _role: 'admin' }))
        .then(({ data }) => { if (current) setIsAdmin(Boolean(data)); })
        .catch(() => { if (current) setIsAdmin(false); });
    }
    return () => { current = false; };
  }, [user?.id]);

  useEffect(() => {
    if (advancedItems.some(item => pathname === item.url || pathname.startsWith(item.url + '/'))) setShowAdvanced(true);
  }, [pathname]);

  const handleLogout = async () => {
    try { await logout(); navigate('/login?mode=login'); }
    catch { toast.error('Utloggningen kunde inte slutföras. Kontrollera anslutningen och försök igen.'); }
  };

  const scrollRef = useRef<HTMLDivElement>(null);
  const storageKey = user?.id ? `sidebar-scroll:${user.id}` : null;

  // Restore scroll position on mount / user change
  useEffect(() => {
    if (!storageKey) return;
    const el = scrollRef.current;
    if (!el) return;
    const saved = Number(sessionStorage.getItem(storageKey) ?? localStorage.getItem(storageKey));
    if (Number.isFinite(saved) && saved > 0) {
      requestAnimationFrame(() => { el.scrollTop = saved; });
    }
  }, [storageKey]);

  // Save scroll position (throttled via rAF)
  useEffect(() => {
    if (!storageKey) return;
    const el = scrollRef.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const top = el.scrollTop;
        try {
          sessionStorage.setItem(storageKey, String(top));
          localStorage.setItem(storageKey, String(top));
        } catch { /* ignore quota */ }
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [storageKey]);


  const renderItems = (items: typeof coreGroups[number]['items']) => items
    .filter(item => isVisible(item.url))
    .map(item => (
      <SidebarMenuItem key={item.title}>
        <SidebarMenuButton asChild tooltip={collapsed ? item.title : undefined}>
          <NavLink
            aria-label={item.title}
            to={item.url}
            end={item.url === '/app'}
            className="garden-side-link group flex items-center gap-3 px-3 py-2.5 rounded-xl"
            activeClassName="is-current"
          >
            <item.icon className="h-[17px] w-[17px] shrink-0 transition-transform duration-200 group-hover:scale-105" />
            {!collapsed && <span className="text-sm truncate">{item.title}</span>}
          </NavLink>
        </SidebarMenuButton>
      </SidebarMenuItem>
    ));

  const visibleAdvanced = advancedItems
    .filter(item => !(item as any).adminOnly || (isAdmin && !isNativeApp()))
    .filter(item => isVisible(item.url));

  return (
    <Sidebar collapsible="icon" className="garden-side-nav hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
      <SidebarContent ref={scrollRef} className="overflow-x-hidden overflow-y-auto pt-4">
        <Link to="/app" aria-label="Odlingsdagboken – översikt" className={'garden-side-brand' + (collapsed ? ' is-collapsed' : '')}>
          <BrandMark className="h-7 w-7 shrink-0" />
          {!collapsed && <div className="min-w-0"><p className="font-serif text-lg">Odlingsdagboken</p><p className="mt-1 text-xs text-muted-foreground">Din plats att växa</p></div>}
        </Link>

        {coreGroups.map(group => {
          const items = group.items.filter(item => isVisible(item.url));
          if (!items.length) return null;
          return (
            <SidebarGroup key={group.label} className="py-1">
              {!collapsed && <SidebarGroupLabel className="text-[10px] text-muted-foreground uppercase tracking-[0.12em] px-5 mb-1 font-semibold">{group.label}</SidebarGroupLabel>}
              <SidebarGroupContent><SidebarMenu className="gap-0.5">{renderItems(items)}</SidebarMenu></SidebarGroupContent>
            </SidebarGroup>
          );
        })}

        <div className="px-2 mt-1">
          <button
            type="button"
            onClick={() => setShowAdvanced(current => !current)}
            className={`w-full flex items-center rounded-xl px-3 py-2.5 text-sidebar-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors ${collapsed ? 'justify-center' : 'gap-3'}`}
            aria-expanded={showAdvanced}
            aria-label="Fler verktyg"
            aria-controls="garden-advanced-tools"
            title="Fler verktyg"
          >
            <MoreHorizontal className="h-[17px] w-[17px] shrink-0" />
            {!collapsed && <><span className="text-sm flex-1 text-left">Fler verktyg</span><ChevronDown className={`h-4 w-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} /></>}
          </button>
        </div>

        {showAdvanced && visibleAdvanced.length > 0 && (
          <SidebarGroup id="garden-advanced-tools" className="py-1">
            {!collapsed && <SidebarGroupLabel className="text-[10px] text-muted-foreground uppercase tracking-[0.12em] px-5 mb-1 font-semibold">Fördjupa</SidebarGroupLabel>}
            <SidebarGroupContent><SidebarMenu className="gap-0.5">{renderItems(visibleAdvanced as typeof coreGroups[number]['items'])}</SidebarMenu></SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="space-y-2 border-t border-sidebar-border p-3">
        {!isNativeApp() && !isPremium && (
          <Link to="/app/premium" aria-label="Odlingsdagboken Plus" className="garden-account-link">
            <Crown aria-hidden="true" />
            {!collapsed && <>Odlingsdagboken Plus<ArrowUpRight className="ml-auto" aria-hidden="true" /></>}
          </Link>
        )}
        <div className={'garden-sidebar-account' + (collapsed ? ' is-collapsed' : '')}>
          {!collapsed && <><span className="garden-account-avatar">{initial}</span><div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{displayName}</p><p className="truncate text-xs text-muted-foreground">{subscriptionLabel(user)}</p>
          </div></>}
          <Link to="/app/settings" className="garden-account-icon" aria-label="Inställningar" title="Inställningar"><Settings aria-hidden="true" /></Link>
          <button type="button" className="garden-account-icon" onClick={handleLogout} aria-label="Logga ut" title="Logga ut"><LogOut aria-hidden="true" /></button>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
