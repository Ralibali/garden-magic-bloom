import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import { isBlogAffiliateLink } from './blogAffiliateLinks.mjs';

const components = {
  a: ({ href, title, children }) => createElement('a', {
    href,
    title,
    ...(isBlogAffiliateLink(href) ? { rel: 'sponsored noopener noreferrer' } : {}),
  }, children),
};

/**
 * Shared Markdown conversion for prerender and curated browser articles.
 * Keep semantic list containers (including nested lists and ordered starts).
 * Both callers sanitize the result before displaying it.
 */
export function renderBlogMarkup(content) {
  if (typeof content !== 'string' || !content.trim()) return '';
  if (content.trimStart().startsWith('<')) return content;
  // The page template owns the article H1.
  return renderToStaticMarkup(createElement(ReactMarkdown, { components }, content))
    .replace(/<(\/?)h1\b/g, '<$1h2');
}
