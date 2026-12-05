import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type PublishedSeoSlugs = {
  plants: { slug: string; name: string | null }[];
};

/**
 * Vilka växt- och zonsidor som är publicerade, så att programmatiska sidor
 * bara länkar till sidor som finns. Delas i cachen mellan sidor.
 */
export function usePublishedSeoSlugs() {
  return useQuery({
    queryKey: ['published-seo-slugs'],
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<PublishedSeoSlugs> => {
      const plants = await supabase.from('seo_plants').select('slug, name').eq('published', true);
      if (plants.error) throw plants.error;
      return { plants: plants.data ?? [] };
    },
  });
}
