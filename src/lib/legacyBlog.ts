import { blogDestination } from '../../supabase/functions/_shared/publicSeoRoutes';

export function legacyBlogTarget(search: string): string | null {
  const params = new URLSearchParams(search);
  const post = params.get('post');
  if (!post || !/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(post) || post.length > 180) return null;
  params.delete('post');
  const rest = params.toString();
  return blogDestination(post) + (rest ? '?' + rest : '');
}
