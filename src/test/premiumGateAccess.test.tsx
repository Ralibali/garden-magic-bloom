import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PremiumGate } from '@/components/PremiumGate';

const mocks = vi.hoisted(() => ({ premium: false }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { subscription_status: mocks.premium ? 'premium' : 'free' } }) }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));

beforeEach(() => { mocks.premium = false; });
afterEach(cleanup);

describe('premium preview access', () => {
  it('keeps the preview inert while the visible upgrade action still works', () => {
    render(<MemoryRouter><Routes>
      <Route path="/" element={<PremiumGate><button>Skyddad handling</button></PremiumGate>} />
      <Route path="/app/premium" element={<h1>Plus-sidan</h1>} />
    </Routes></MemoryRouter>);
    expect(screen.getByText('Skyddad handling').closest('[inert]')).toHaveAttribute('aria-hidden', 'true');
    const upgrade = screen.getByRole('button', { name: 'Prova Premium gratis' });
    expect(upgrade.closest('[inert]')).toBeNull();
    fireEvent.click(upgrade);
    expect(screen.getByRole('heading', { name: 'Plus-sidan' })).toBeInTheDocument();
  });

  it.each(['premium', 'soft'])('keeps permitted %s actions interactive', mode => {
    mocks.premium = mode === 'premium';
    const action = vi.fn();
    render(<MemoryRouter><PremiumGate soft={mode === 'soft'}><button onClick={action}>Tillåten handling</button></PremiumGate></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Tillåten handling' });
    expect(button.closest('[inert]')).toBeNull();
    fireEvent.click(button);
    expect(action).toHaveBeenCalledOnce();
  });
});
