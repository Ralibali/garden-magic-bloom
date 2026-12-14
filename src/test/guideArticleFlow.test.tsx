import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import GuideArticle from '@/pages/GuideArticle';
import wateringArticle from '../../content/editorial/articles/vattningsvakt-checklista-tradgard.json';
import type { loadPublicBlogPost } from '@/lib/publicBlog';
import { renderBlogContent } from '../../scripts/blog-content.mjs';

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

  it.each(['testartikel', 'odla-tomater-guide'])('keeps link sponsorship consistent with prerender for %s', async slug => {
    const links = [
      { label: 'Köp frön →', href: '/blogg/froinventering-infor-nasta-sasong', sponsored: false },
      { label: 'Partnerguiden', href: 'https://www.rhs.org.uk/partners', sponsored: false },
      { label: 'Läs om Awin', href: 'https://www.awin.com/gb/publishers', sponsored: false },
      { label: 'Falsk nätverksadress', href: 'https://at.adtraction.com.example.org/t/t?a=123&as=456', sponsored: false },
      { label: 'Din Trädgård', href: 'https://addrevenue.io/t?a=985743&c=3467735', sponsored: true },
      { label: 'Läs erbjudandet', href: 'https://www.awin1.com/cread.php?awinmid=1234&awinaffid=9999', sponsored: true },
    ];
    const content = links.map(({ label, href }) => `[${label}](${href})`).join('\n\n');
    readPost.mockResolvedValue({ ...article, slug, content });
    open(slug);
    await screen.findByRole('heading', { name: article.title });
    const firstResponse = document.createElement('div');
    firstResponse.innerHTML = renderBlogContent(content);
    for (const { label, href, sponsored } of links) {
      const browserLink = screen.getByRole('link', { name: label }) as HTMLAnchorElement;
      const firstLink = [...firstResponse.querySelectorAll('a')].find(link => link.textContent === label)!;
      expect(browserLink).toHaveAttribute('href', href);
      expect(firstLink).toHaveAttribute('href', href);
      expect(browserLink.relList.contains('sponsored')).toBe(sponsored);
      expect(firstLink.relList.contains('sponsored')).toBe(sponsored);
    }
  });

  it('preserves explicit editorial link relations and HTML tables while removing unsafe content', async () => {
    const content = '<h2>Material</h2><table><tbody><tr><th>Antal</th><td>3</td></tr></tbody></table>'
      + '<p><a href="https://merchant.example/tool" rel="sponsored nofollow ugc">Verktyg</a></p>'
      + '<p><a href="/blogg/kop-froer" rel="noopener">Köp frön →</a></p>'
      + '<img src="/seed.jpg" alt="Fröer" onerror="alert(1)"><script>alert(1)</script>'
      + '<a href="javascript:alert(1)">Osäker länk</a>';
    readPost.mockResolvedValue({ ...article, content });
    const { container } = open();
    await screen.findByRole('heading', { name: article.title });
    const firstResponse = document.createElement('div');
    firstResponse.innerHTML = renderBlogContent(content);
    for (const body of [container.querySelector('#garden-article .prose-custom')!, firstResponse]) {
      expect(body.querySelector('a[href="https://merchant.example/tool"]')).toHaveAttribute('rel', 'sponsored nofollow ugc');
      expect(body.querySelector('a[href="/blogg/kop-froer"]')).toHaveAttribute('rel', 'noopener');
      expect(body.querySelector('table td')).toHaveTextContent('3');
      expect(body.querySelector('img')).toHaveAttribute('alt', 'Fröer');
      expect(body.querySelector('script, [onerror], [href^="javascript:"]')).toBeNull();
    }
  });

  it('does not turn unsafe Markdown destinations into usable links in either rendering', async () => {
    const content = '[Fel protokoll](javascript:alert%281%29)\n\n[Bilddata](data:text/html,unsafe)';
    readPost.mockResolvedValue({ ...article, content });
    const { container } = open();
    await screen.findByRole('heading', { name: article.title });
    const firstResponse = document.createElement('div');
    firstResponse.innerHTML = renderBlogContent(content);
    for (const body of [container.querySelector('#garden-article .prose-custom')!, firstResponse]) {
      expect(body).toHaveTextContent('Fel protokoll');
      expect(body.querySelector('[href^="javascript:"], [href^="data:"], [rel~="sponsored"]')).toBeNull();
    }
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
