import { pathToFileURL } from 'node:url';
import { DIN_TRADGARD_PRODUCT_CANDIDATES } from '../src/lib/dinTradgardProducts.mjs';

const sqlText = value => `'${String(value).replaceAll("'", "''")}'`;

/** Output only: this script has no database client, credentials or write operation. */
export function inactiveDinTradgardSeedSql() {
  const rows = DIN_TRADGARD_PRODUCT_CANDIDATES.map(product =>
    `  (${sqlText(product.id)}::uuid, ${sqlText(product.name)}, ${sqlText(product.description)}, ${sqlText(product.affiliate_url)}, ${sqlText(product.partner)}, ${sqlText(product.category)}, ARRAY[${product.keywords.map(sqlText).join(', ')}]::text[], ${product.sort_order})`
  ).join(',\n');
  return `-- Prepared 2026-12-10. Not executed automatically or by this script.
-- All eight rows stay inactive; no existing product is updated or removed.
-- Verify Addrevenue advertiser 985743 / Odlingsdagboken channel 3467735 before activation.
BEGIN;
INSERT INTO public.affiliate_products
  (id, name, description, affiliate_url, partner, category, keywords, sort_order, active, price_label, image_url)
SELECT candidate.*, false, NULL, NULL
FROM (VALUES
${rows}
) AS candidate(id, name, description, affiliate_url, partner, category, keywords, sort_order)
WHERE NOT EXISTS (
  SELECT 1 FROM public.affiliate_products existing WHERE existing.affiliate_url = candidate.affiliate_url
)
ON CONFLICT (id) DO NOTHING;
COMMIT;
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(inactiveDinTradgardSeedSql());
}
