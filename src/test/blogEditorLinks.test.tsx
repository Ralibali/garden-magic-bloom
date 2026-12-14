import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import BlogEditor from '@/components/admin/BlogEditor';

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: [], isLoading: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));

describe('article editor link preview', () => {
  it('previews ordinary purchase labels as normal links and tracking URLs as sponsored', () => {
    render(<BlogEditor />);
    fireEvent.click(screen.getByRole('button', { name: 'Ny artikel' }));
    fireEvent.change(screen.getByPlaceholderText(/^Skriv din artikel här/), { target: { value:
      '[Köp frön →](/blogg/froinventering-infor-nasta-sasong)\n\n'
      + '[Läs partnerguiden](https://www.rhs.org.uk/partners)\n\n'
      + '[Din Trädgård](https://addrevenue.io/t?a=985743&c=3467735)',
    } });
    fireEvent.click(screen.getByRole('button', { name: /Förhandsvisa/ }));
    const seeds = screen.getByRole('link', { name: 'Köp frön →' }) as HTMLAnchorElement;
    const source = screen.getByRole('link', { name: 'Läs partnerguiden' }) as HTMLAnchorElement;
    const ad = screen.getByRole('link', { name: 'Din Trädgård' }) as HTMLAnchorElement;
    expect(seeds).toHaveAttribute('href', '/blogg/froinventering-infor-nasta-sasong');
    expect(seeds.relList.contains('sponsored')).toBe(false);
    expect(source.relList.contains('sponsored')).toBe(false);
    expect(ad).toHaveAttribute('href', 'https://addrevenue.io/t?a=985743&c=3467735');
    expect(ad.relList.contains('sponsored')).toBe(true);
  });
});
