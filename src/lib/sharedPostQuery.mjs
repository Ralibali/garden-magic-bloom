/** Standalone so the static HTML can resolve an old share link before React starts. */
export function sharedPostQuery(search, destinationForSlug) {
  const params = new URLSearchParams(search);
  const post = params.get('post');
  if (!post || post.length > 180 || !/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u.test(post)) return null;
  params.delete('post');
  const rest = params.toString();
  return destinationForSlug(post) + (rest ? '?' + rest : '');
}
