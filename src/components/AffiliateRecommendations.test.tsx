import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AffiliateRecommendations from './AffiliateRecommendations';
import GroProductSuggestion from './GroProductSuggestion';

const mocks = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), rows: [] as Record<string, unknown>[] }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from } }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));

const existingProduct = {
  id: 'existing-product', name: 'Bevattningstillbehör', description: null,
  price_label: null, image_url: null, affiliate_url: 'https://addrevenue.io/t?a=985743&c=3467735',
  category: 'verktyg', partner: 'Din Trädgård', keywords: ['bevattning'],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows = [existingProduct];
  mocks.from.mockReturnValue({ select: mocks.select });
  mocks.select.mockImplementation((columns: string) => ({
    eq: () => ({ order: () => ({ order: async () => ({
      data: mocks.rows.map(row => Object.fromEntries(columns.split(', ').map(key => [key, row[key]]))),
      error: null,
    }) }) }),
  }));
});

describe('shared affiliate recommendation cache', () => {
  it('retains keywords when Gro mounts after the recommendations have filled the cache', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = render(<QueryClientProvider client={client}><AffiliateRecommendations /></QueryClientProvider>);
    await screen.findByText('Bevattningstillbehör');

    view.rerender(<QueryClientProvider client={client}><AffiliateRecommendations /><GroProductSuggestion text="Planera din bevattning." /></QueryClientProvider>);

    await waitFor(() => expect(screen.getAllByText('Bevattningstillbehör')).toHaveLength(2));
    expect(mocks.from).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('link')).toHaveLength(2);
    for (const link of screen.getAllByRole('link')) expect(link).toHaveAttribute('rel', expect.stringContaining('sponsored'));
  });

  it('hides rejected Adtraction offers and tolerates missing keywords in stored rows', async () => {
    mocks.rows = [
      existingProduct,
      { ...existingProduct, id: 'adtraction', name: 'Ej godkänt erbjudande', affiliate_url: 'https://at.adtraction.com/t/t?as=2068978800&a=123' },
      { ...existingProduct, id: 'old-row', name: 'Äldre rad', keywords: undefined },
    ];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><GroProductSuggestion text="Tips för bevattning." /></QueryClientProvider>);

    await screen.findByText('Bevattningstillbehör');
    expect(screen.queryByText('Ej godkänt erbjudande')).not.toBeInTheDocument();
    expect(screen.queryByText('Äldre rad')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});
