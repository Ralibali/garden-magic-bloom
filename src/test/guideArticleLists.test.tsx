import React from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import GuideArticle from '@/pages/GuideArticle';
import { renderBlogMarkup } from '@/lib/blogMarkup.mjs';
import { renderBlogContent } from '../../scripts/blog-content.mjs';
import { prepareBlogArticleHtml } from '@/lib/blogGuideLinks.mjs';

// Current published tomato article, read on 2026-12-10. No private content.
const content = readFileSync(resolve('src/test/fixtures/tomato-guide.md'), 'utf8');
const post = {
  id: 'public-tomato-guide', slug: 'odla-tomater-guide', title: 'Odla tomater',
  content, appendixHtml: '', tags: [], glossary_ids: [],
};

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: string[] }) => ({
    data: queryKey[0] === 'blog-post' ? post : [],
    isLoading: false, error: null, isFetching: false, refetch: vi.fn(),
  }),
}));
vi.mock('@/lib/publicBlog', () => ({
  loadPublicBlogPost: vi.fn(), loadPublicBlogPosts: vi.fn(), loadPublicBlogGlossary: vi.fn(), publicBlogPostsKey: ['public-posts'],
}));
vi.mock('@/lib/prerenderBoot', () => ({ readPrerenderBoot: () => null }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/components/PublicLayout', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/components/ContentToc', () => ({ default: () => null }));
vi.mock('@/components/BlogComments', () => ({ default: () => null }));
vi.mock('@/components/ShareButtons', () => ({ default: () => null }));

afterEach(cleanup);

const listStructure = (root: ParentNode) => [...root.querySelectorAll('ul, ol')].map(list => ({
  type: list.tagName,
  start: list.getAttribute('start'),
  items: [...list.children].filter(child => child.tagName === 'LI').map(child => child.textContent),
}));

describe('curated article list rendering', () => {
  it('keeps the actual tomato article lists and six numbered steps in the browser, matching prerender', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/blogg/odla-tomater-guide']}>
        <Routes><Route path="/blogg/:slug" element={<GuideArticle />} /></Routes>
      </MemoryRouter>,
    );
    const body = container.querySelector('#garden-article .prose-custom')!;
    expect(screen.getByText('Sungold').closest('li')?.parentElement?.tagName).toBe('UL');
    expect(body.querySelectorAll('ul')).toHaveLength(13);
    expect(body.querySelectorAll('ol')).toHaveLength(1);
    expect(body.querySelectorAll('ol > li')).toHaveLength(6);
    expect(body.querySelectorAll('li')).toHaveLength(47);
    for (const item of body.querySelectorAll('li')) expect(['UL', 'OL']).toContain(item.parentElement?.tagName);

    const firstResponse = document.createElement('div');
    firstResponse.innerHTML = prepareBlogArticleHtml('/blogg/odla-tomater-guide', renderBlogContent(content));
    expect(listStructure(body)).toEqual(listStructure(firstResponse));
    expect(body.querySelectorAll('[data-guide-links] a')).toHaveLength(5);
    expect(body.querySelector('a[href="/sakalender/tomat"]')).not.toBeNull();
    expect(body.querySelector('a[href="/sista-frost"]')).not.toBeNull();
  });

  it('preserves nested lists and non-default ordered starts without creating orphan items', () => {
    const root = document.createElement('div');
    root.innerHTML = renderBlogMarkup('3. Förbered krukorna\n   - Märk sorten\n   - Kontrollera avrinningen\n4. Så fröna');
    expect(root.querySelector('ol')?.getAttribute('start')).toBe('3');
    expect(root.querySelectorAll('ol > li')).toHaveLength(2);
    expect(root.querySelectorAll('ol > li > ul > li')).toHaveLength(2);
    for (const item of root.querySelectorAll('li')) expect(['UL', 'OL']).toContain(item.parentElement?.tagName);
  });
});
