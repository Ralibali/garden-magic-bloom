import { GARDEN_YEARLY_PRICE } from './accountDeletion.ts';

type Item = { price: { id: string }; current_period_end?: number };
type GardenSubscription = {
  status: string;
  metadata?: Record<string, string>;
  trial_end?: number | null;
  current_period_end?: number;
  items: { data: Item[] };
};

export function gardenEntitlement(sub: GardenSubscription) {
  if (sub.metadata?.app && sub.metadata.app !== 'odlingsdagboken') return null;
  const items = sub.items.data.filter(item => item.price.id === GARDEN_YEARLY_PRICE);
  if (!items.length) return null;
  const active = sub.status === 'active' || sub.status === 'trialing';
  const periodEnd = Math.max(...items.map(item => item.current_period_end || sub.current_period_end || 0));
  const end = sub.status === 'trialing' ? sub.trial_end || periodEnd : periodEnd;
  if (active && !end) throw new Error('Missing subscription period');
  return { until: active ? new Date(end * 1000).toISOString() : null };
}
