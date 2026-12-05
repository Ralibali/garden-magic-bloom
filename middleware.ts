import { next } from '@vercel/edge';
import { legacyBlogTarget } from './src/lib/legacyBlog';

export const config = { matcher: ['/blogg', '/blogg/tagg/:tag'] };

export default function middleware(request: Request) {
  const url = new URL(request.url);
  if (!url.searchParams.has('post')) return next();

  const article = legacyBlogTarget(url.search);
  if (article) return Response.redirect(new URL(article, url.origin), 301);

  url.searchParams.delete('post');
  return Response.redirect(url, 301);
}
