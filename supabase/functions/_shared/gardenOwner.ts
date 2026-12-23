import type Stripe from "https://esm.sh/stripe@18.5.0";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { GARDEN_YEARLY_PRICE } from "./accountDeletion.ts";

type Binding = { customer_id: string; user_id: string };

/** Callers load a binding by the exact subscription ID before reconciliation. */
export function gardenOwner(sub: Stripe.Subscription, binding: Binding | null) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const { user_id, app } = sub.metadata;
  if (!customerId || (app && app !== "odlingsdagboken")) return null;
  if (binding) {
    if (customerId !== binding.customer_id || (user_id && user_id !== binding.user_id)) return null;
    return binding.user_id;
  }
  return app === "odlingsdagboken" && user_id ? user_id : null;
}

// A portal can reveal the whole Stripe customer, not only the selected subscription.
// Refuse mixed or ambiguous accounts instead of opening them with an email match.
export async function dedicatedCustomer(
  stripe: Stripe, admin: SupabaseClient, customerId: string, userId: string, email: string,
) {
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted || customer.id !== customerId || customer.email?.toLowerCase() !== email.toLowerCase()) return false;
  if ((customer.metadata?.app && customer.metadata.app !== "odlingsdagboken") ||
      (customer.metadata?.user_id && customer.metadata.user_id !== userId)) return false;

  const links = await admin.from("garden_billing_subscriptions")
    .select("subscription_id,user_id", { count: "exact" }).eq("customer_id", customerId);
  if (links.error || !links.data || links.count !== links.data.length) return false;
  if (links.data.some(link => link.user_id !== userId)) return false;
  const linked = new Set(links.data.map(link => link.subscription_id));
  const owned = new Set<string>();
  let current = false;
  for await (const sub of stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 })) {
    const binding = linked.has(sub.id) ? { customer_id: customerId, user_id: userId } : null;
    const owner = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    if (owner !== customerId || gardenOwner(sub, binding) !== userId || sub.items.has_more || !sub.items.data.length ||
        sub.items.data.some((item: Stripe.SubscriptionItem) => item.price.id !== GARDEN_YEARLY_PRICE)) return false;
    if (sub.status !== "canceled" && sub.status !== "incomplete_expired") current = true;
    owned.add(sub.id);
  }
  if (links.data.some(link => !owned.has(link.subscription_id))) return false;
  if (!owned.size && !(customer.metadata?.app === "odlingsdagboken" && customer.metadata.user_id === userId)) return false;

  for await (const invoice of stripe.invoices.list({ customer: customerId, limit: 100 })) {
    const ref = invoice.parent?.subscription_details?.subscription;
    const id = typeof ref === "string" ? ref : ref?.id;
    if (!id || !owned.has(id) || invoice.lines.has_more || !invoice.lines.data.length ||
        invoice.lines.data.some((line: Stripe.InvoiceLineItem) => line.pricing?.price_details?.price !== GARDEN_YEARLY_PRICE)) return false;
  }
  return { current };
}
