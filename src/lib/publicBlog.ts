import { publicArticle, publicArticleSummary } from './seasonArticles';
import { BLOG_DESTINATIONS } from '../../supabase/functions/_shared/publicSeoRoutes';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

// Published content must not wait for a visitor's expired login to refresh.
// This client has no saved session and uses the existing anonymous RLS policies.
const publicContent = createClient<Database>(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  { auth: {
    storageKey: 'od-public-content',
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  } },
);

async function withPublicTimeout<T>(read: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try { return await read(controller.signal); }
  finally { clearTimeout(timer); }
}

export async function loadPublicBlogPost(slug: string) {
  const { data, error } = await withPublicTimeout(signal =>
    publicContent.from('blog_posts').select('*')
      .eq('slug', slug).eq('is_published', true).abortSignal(signal).single());
  if (error) throw error;
  return { ...publicArticle(data), author_name: 'Odlingsdagboken' };
}

export const publicBlogPostsKey = ['public-blog-posts'] as const;

const listColumns = 'id, title, slug, excerpt, cover_image_url, category, tags, published_at, updated_at';
type BlogPostRow = Database['public']['Tables']['blog_posts']['Row'];
type PublicBlogListRow = Pick<BlogPostRow, 'id' | 'title' | 'slug' | 'excerpt' | 'cover_image_url' | 'category' | 'tags' | 'published_at' | 'updated_at'>;

export async function loadPublicBlogPosts() {
  const posts: PublicBlogListRow[] = [];
  let offset = 0;
  const pageSize = 250;
  while (true) {
    const { data, count, error } = await withPublicTimeout(signal =>
      publicContent.from('blog_posts').select(listColumns, { count: 'exact' })
        .eq('is_published', true).order('published_at', { ascending: false }).order('id', { ascending: false })
        .range(offset, offset + pageSize - 1).abortSignal(signal));
    if (error) throw error;
    if (data.length === 0 && count != null && offset < count) throw new Error('Artikellistan kunde inte läsas färdigt.');
    posts.push(...data);
    offset += data.length;
    if (data.length === 0 || (count != null && offset >= count)) break;
  }
  return posts.filter(post => !Object.prototype.hasOwnProperty.call(BLOG_DESTINATIONS, post.slug)).map(publicArticleSummary);
}

export async function loadPublicBlogGlossary(ids: string[]) {
  if (ids.length === 0) return [];
  const { data, error } = await withPublicTimeout(signal =>
    publicContent.from('link_glossary').select('keyword, url, rel')
      .eq('is_active', true).in('id', ids).abortSignal(signal));
  if (error) throw error;
  return data;
}
