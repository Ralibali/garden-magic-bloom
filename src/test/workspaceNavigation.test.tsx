import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/AppSidebar';
import { MobileNav } from '@/components/MobileNav';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'account-a', email: 'a@example.com' }, logout: vi.fn() }) }));
vi.mock('@/hooks/useGardenProfile', () => ({ useGardenProfile: () => ({ categories: [], isVisible: () => true }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn().mockResolvedValue({ data: false }) } }));

afterEach(cleanup);
describe('workspace navigation', () => {
  it('reveals the current tool when opening a deep link', () => {
    render(<MemoryRouter initialEntries={['/app/sowings']}><SidebarProvider><AppSidebar /></SidebarProvider></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Sålogg' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Fler verktyg' })).toHaveAttribute('aria-expanded', 'true');
  });
  it('keeps settings and named navigation in the collapsed sidebar', () => {
    render(<MemoryRouter><SidebarProvider defaultOpen={false}><AppSidebar /></SidebarProvider></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Inställningar' })).toHaveAttribute('href', '/app/settings');
    expect(screen.getByRole('link', { name: 'Min dagbok' })).toHaveAttribute('href', '/app/timeline');
    expect(screen.getByRole('button', { name: 'Logga ut' })).toBeVisible();
  });
  it('identifies the active mobile tool and restores focus when the menu closes', async () => {
    render(<MemoryRouter initialEntries={['/app/settings']}><MobileNav /></MemoryRouter>);
    const more = screen.getByRole('button', { name: 'Mer' });
    expect(more).toHaveAttribute('aria-current', 'page');
    fireEvent.click(more);
    expect(screen.getByRole('link', { name: 'Inställningar' })).toHaveAttribute('aria-current', 'page');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(more).toHaveFocus());
  });
});
