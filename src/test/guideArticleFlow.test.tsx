import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import GuideArticle from '@/pages/GuideArticle';
import wateringArticle from '../../content/editorial/articles/vattningsvakt-checklista-tradgard.json';
import type { loadPublicBlogPost } from '@/lib/publicBlog';

const { readPost } = vi.hoisted(() => ({ readPost: vi.fn() }));
vi.mock('@/lib/publicBlog', () => ({
  loadPublicBlogPost: readPost,
  publicBlogPostsKey: ['public-blog-posts'],
  loadPublicBlogPosts: () => Promise.resolve([]),
  loadPublicBlogGlossary: () => Promise.resolve([]),
}));
vi.mock('@/components/PublicLayout', () => ({ default: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/components/ContentToc', () => ({ default: () => null }));
vi.mock('@/components/BlogComments', () => ({ default: () => null }));
vi.mock('@/components/ShareButtons', () => ({ default: () => null }));
vi.mock('@/components/InlineSignupCTA', () => ({ default: () => null }));
vi.mock('@/lib/analytics', () => ({ trackEvent: () => {} }));

const article = {
  id: '1', title: 'Testartikel', slug: 'testartikel', content: 'Artikeln finns.', appendixHtml: '',
  author_id: '1', author_name: 'Odlingsdagboken', is_published: true,
  category: null, cover_image_url: null, created_at: '', excerpt: '', glossary_ids: [],
  meta_description: '', meta_title: '', published_at: '', updated_at: '', tags: [],
} satisfies Awaited<ReturnType<typeof loadPublicBlogPost>>;

function open(slug = article.slug) {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/blogg/${slug}`]}>
        <Routes><Route path="/blogg/:slug" element={<GuideArticle />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  delete window.__OD_PRERENDER__;
  readPost.mockReset();
});

describe('reading a published article', () => {
  it('can retry a transient failure without reporting a missing post', async () => {
    readPost.mockRejectedValue(new Error('503'));
    open();
    const retry = await screen.findByRole('button', { name: 'Försök igen' });
    expect(screen.queryByText('Artikeln hittades inte')).toBeNull();
    readPost.mockResolvedValue(article);
    fireEvent.click(retry);
    expect(await screen.findByRole('heading', { name: 'Testartikel' })).toBeInTheDocument();
  });

  it('renders one not-found layout for a genuinely missing post', async () => {
    readPost.mockRejectedValue({ code: 'PGRST116', message: 'No rows' });
    open();
    expect(await screen.findByRole('heading', { name: 'Artikeln hittades inte' })).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('keeps a rendered article readable after a failed refresh', async () => {
    window.__OD_PRERENDER__ = { route: '/blogg/testartikel', article };
    readPost.mockRejectedValue(new Error('503'));
    open();
    expect(screen.getByRole('heading', { name: 'Testartikel' })).toBeInTheDocument();
    expect(await screen.findByText(/Visar den sparade artikeln/)).toBeInTheDocument();
    expect(screen.queryByText('Artikeln hittades inte')).toBeNull();
  });

  it('renders ordinary and linked Markdown pictures, including the accessible label and title', async () => {
    readPost.mockResolvedValue({ ...article, content: '![Röda tomater](/tomater.jpg "Vår skörd")\n\n[![Basilika](/basilika.jpg)](/vaxter/basilika)' });
    open();
    expect(await screen.findByRole('img', { name: 'Röda tomater' })).toHaveAttribute('title', 'Vår skörd');
    expect(screen.getByRole('link', { name: 'Basilika' })).toHaveAttribute('href', '/vaxter/basilika');
  });
  it.each([
    {
      slug: wateringArticle.slug,
      content: wateringArticle.content_html,
      after: 'Gör ett provbesök före resan',
      before: 'Spara en kort logg efter varje besök',
    },
    {
      slug: 'odla-gurka-vaxthus-guide',
      content: '## Gödsling och vattning\n\nVattna vid behov.\n\n## Vanliga problem\n\nKontrollera jorden.',
      after: 'Gödsling och vattning',
      before: 'Vanliga problem',
    },
  ])('shows one sponsored link after the relevant section of $slug', async ({ slug, content, after, before }) => {
    readPost.mockResolvedValue({ ...article, slug, content });
    open(slug);
    const ad = await screen.findByRole('complementary', { name: 'Annons för Din Trädgård' });
    expect(screen.getAllByRole('complementary', { name: 'Annons för Din Trädgård' })).toHaveLength(1);
    expect(ad).toHaveTextContent('Odlingsdagboken kan få provision');
    expect(ad.querySelector('a')).toHaveAttribute('href', 'https://addrevenue.io/t?a=985743&c=3467735');
    expect(ad.querySelector('a')).toHaveAttribute('rel', 'sponsored noopener noreferrer');
    expect(screen.getByRole('heading', { name: after }).compareDocumentPosition(ad)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(ad.nextElementSibling).toBe(screen.getByRole('heading', { name: before }));
  });

  it('leaves an unrelated article ad-free even when it uses the same headings', async () => {
    readPost.mockResolvedValue({ ...article, content: wateringArticle.content_html });
    open();
    expect(await screen.findByRole('heading', { name: 'Gör ett provbesök före resan' })).toBeVisible();
    expect(screen.queryByRole('complementary', { name: 'Annons för Din Trädgård' })).not.toBeInTheDocument();
  });

});
