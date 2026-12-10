import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { affiliateProductIssue } from '@/lib/affiliateEligibility';

export type AffiliateProduct = Pick<Tables<'affiliate_products'>,
  'id' | 'name' | 'description' | 'price_label' | 'image_url' | 'affiliate_url' | 'category' | 'partner' | 'keywords'>;

export const affiliateProductsKey = ['affiliate-products-active', 'v2'] as const;

/** Every placement shares the same shape, including Gro's keyword list. */
export function useAffiliateProducts() {
  return useQuery({
    queryKey: affiliateProductsKey,
    queryFn: async (): Promise<AffiliateProduct[]> => {
      const { data, error } = await supabase
        .from('affiliate_products')
        .select('id, name, description, price_label, image_url, affiliate_url, category, partner, keywords')
        .eq('active', true)
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true });
      if (error) throw error;
      return (data || [])
        .filter(product => !affiliateProductIssue(product))
        .map(product => ({
          ...product,
          keywords: Array.isArray(product.keywords)
            ? product.keywords.filter(keyword => typeof keyword === 'string' && keyword.trim())
            : [],
        }));
    },
    staleTime: 5 * 60 * 1000,
  });
}
