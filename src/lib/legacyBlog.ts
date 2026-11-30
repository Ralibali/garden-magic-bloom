import { blogDestination } from '../../supabase/functions/_shared/publicSeoRoutes';
import { sharedPostQuery } from './sharedPostQuery.mjs';

export function legacyBlogTarget(search: string): string | null {
  return sharedPostQuery(search, blogDestination);
}
